import { Injectable } from '@nestjs/common';
import WebSocket from 'ws';
import { retryWithBackoffAndJitter, sharedResilience } from './provider-resilience';

export interface SttResult {
  transcript: string;
  languageCode: string;
  confidence?: number;
  provider: string;
  latencyMs: number;
  failoverUsed: boolean;
  failoverReason?: string;
}

@Injectable()
export class SttRouterService {
  /**
   * Transcribes 16kHz mono PCM16 WAV audio using Sarvam Saaras v4 (Primary)
   * with automatic failover to Groq Whisper Large v3 Turbo.
   */
  async transcribeWav(
    wavBuffer: Buffer,
    options?: { mode?: 'transcribe' | 'codemix'; languageCode?: string; forceFailPrimary?: boolean },
  ): Promise<SttResult> {
    const mode = options?.mode ?? 'codemix';
    const langCode = options?.languageCode ?? 'unknown';

    const sarvamBreaker = sharedResilience.getOrCreate('sarvam-saaras-v4', 'STT');
    const groqBreaker = sharedResilience.getOrCreate('groq-whisper-large-v3-turbo', 'STT');

    // 1. Primary: Sarvam Saaras v4 REST
    if (!options?.forceFailPrimary && process.env.SARVAM_API_KEY && sarvamBreaker.canExecute()) {
      const t0 = Date.now();
      try {
        const res = await retryWithBackoffAndJitter(async () => {
          const form = new FormData();
          form.append('file', new Blob([new Uint8Array(wavBuffer)], { type: 'audio/wav' }), 'utterance.wav');
          form.append('model', process.env.SARVAM_STT_MODEL || 'saaras:v4');
          form.append('language_code', langCode);
          form.append('mode', mode);

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 12000);
          try {
            const r = await fetch('https://api.sarvam.ai/speech-to-text', {
              method: 'POST',
              headers: { 'api-subscription-key': process.env.SARVAM_API_KEY! },
              body: form,
              signal: controller.signal,
            });
            if (!r.ok) {
              const txt = await r.text();
              throw new Error(`HTTP_${r.status}: ${txt.slice(0, 200)}`);
            }
            return r.json() as Promise<{ transcript?: string; language_code?: string; language_probability?: number }>;
          } finally {
            clearTimeout(timer);
          }
        });

        const latencyMs = Date.now() - t0;
        sarvamBreaker.recordSuccess(latencyMs);
        return {
          transcript: res.transcript || '',
          languageCode: res.language_code || 'en-IN',
          confidence: res.language_probability,
          provider: 'sarvam-saaras-v4',
          latencyMs,
          failoverUsed: false,
        };
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Sarvam STT failed';
        sarvamBreaker.recordFailure(reason, Date.now() - t0);
        sharedResilience.logFailover('STT', 'sarvam-saaras-v4', 'groq-whisper-large-v3-turbo', reason);
      }
    }

    // 2. Fallback: Groq Whisper Large v3 Turbo
    if (process.env.GROQ_API_KEY && groqBreaker.canExecute()) {
      const t0 = Date.now();
      try {
        const res = await retryWithBackoffAndJitter(async () => {
          const form = new FormData();
          form.append('file', new Blob([new Uint8Array(wavBuffer)], { type: 'audio/wav' }), 'utterance.wav');
          form.append('model', process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo');
          form.append('response_format', 'verbose_json');

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 12000);
          try {
            const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
              method: 'POST',
              headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
              body: form,
              signal: controller.signal,
            });
            if (!r.ok) {
              const txt = await r.text();
              throw new Error(`HTTP_${r.status}: ${txt.slice(0, 200)}`);
            }
            return r.json() as Promise<{ text?: string; language?: string }>;
          } finally {
            clearTimeout(timer);
          }
        });

        const latencyMs = Date.now() - t0;
        groqBreaker.recordSuccess(latencyMs);
        const mappedLang =
          res.language === 'hindi' || res.language === 'hi'
            ? 'hi-IN'
            : res.language === 'marathi' || res.language === 'mr'
              ? 'mr-IN'
              : 'en-IN';
        return {
          transcript: res.text || '',
          languageCode: mappedLang,
          provider: 'groq-whisper-large-v3-turbo',
          latencyMs,
          failoverUsed: true,
          failoverReason: options?.forceFailPrimary ? 'Simulated primary failure' : 'Sarvam STT unavailable/failed',
        };
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Groq STT failed';
        groqBreaker.recordFailure(reason, Date.now() - t0);
        throw new Error(`ALL_STT_FAILED: ${reason}`);
      }
    }

    throw new Error('NO_STT_PROVIDER_CONFIGURED');
  }

  /**
   * Streams raw 16kHz mono PCM16 chunks over Sarvam Saaras v4 Realtime WebSocket
   * and returns the final transcript + latency for A/B testing or WS bridging.
   */
  openSarvamRealtimeSocket(options?: { languageCode?: string; mode?: string }) {
    const model = process.env.SARVAM_STT_MODEL || 'saaras:v4';
    let lang = options?.languageCode || 'auto';
    if (lang === 'unknown') lang = 'auto';
    const mode = options?.mode || (lang === 'en-IN' ? 'transcribe' : 'codemix');
    const url = `wss://api.sarvam.ai/speech-to-text-realtime/ws?language_code=${encodeURIComponent(lang)}&model=${encodeURIComponent(model)}&mode=${encodeURIComponent(mode)}&sample_rate=16000&vad_signals=true&high_vad_sensitivity=false`;

    return new WebSocket(url, {
      headers: {
        'Api-Subscription-Key': process.env.SARVAM_API_KEY || '',
      },
    });
  }
}
