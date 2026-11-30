import { Injectable } from '@nestjs/common';
import { retryWithBackoffAndJitter, sharedResilience } from './provider-resilience';

export interface TtsResult {
  audioBase64: string | null;
  mimeType: string;
  languageCode: string;
  provider: string;
  latencyMs: number;
  failoverUsed: boolean;
  fallbackReason?: string;
}

const SUPPORTED_SARVAM_LANGS = new Set(['hi-IN', 'mr-IN', 'en-IN', 'gu-IN', 'bn-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'pa-IN']);

@Injectable()
export class TtsRouterService {
  async synthesize(
    text: string,
    languageCode: string,
    options?: { forceFailPrimary?: boolean },
  ): Promise<TtsResult> {
    const cleanText = text.slice(0, 480);
    const sarvamBreaker = sharedResilience.getOrCreate('sarvam-bulbul-v4-flash', 'TTS');

    if (
      !options?.forceFailPrimary &&
      process.env.SARVAM_API_KEY &&
      SUPPORTED_SARVAM_LANGS.has(languageCode) &&
      sarvamBreaker.canExecute()
    ) {
      const t0 = Date.now();
      try {
        const json = await retryWithBackoffAndJitter(async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          try {
            const res = await fetch('https://api.sarvam.ai/text-to-speech', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'api-subscription-key': process.env.SARVAM_API_KEY!,
              },
              body: JSON.stringify({
                text: cleanText,
                target_language_code: languageCode,
                model: process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash',
              }),
              signal: controller.signal,
            });
            if (!res.ok) {
              const txt = await res.text();
              throw new Error(`HTTP_${res.status}: ${txt.slice(0, 180)}`);
            }
            return res.json() as Promise<{ audios?: string[] }>;
          } finally {
            clearTimeout(timer);
          }
        });

        const latencyMs = Date.now() - t0;
        sarvamBreaker.recordSuccess(latencyMs);
        const audioBase64 = json.audios?.[0] || null;
        if (audioBase64) {
          return {
            audioBase64,
            mimeType: 'audio/wav',
            languageCode,
            provider: 'sarvam-bulbul-v4-flash',
            latencyMs,
            failoverUsed: false,
          };
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Sarvam TTS failed';
        sarvamBreaker.recordFailure(reason, Date.now() - t0);
        sharedResilience.logFailover('TTS', 'sarvam-bulbul-v4-flash', 'browser-speech-fallback', reason);
        return {
          audioBase64: null,
          mimeType: 'text/plain',
          languageCode,
          provider: 'browser-speech-fallback',
          latencyMs: Date.now() - t0,
          failoverUsed: true,
          fallbackReason: reason,
        };
      }
    }

    return {
      audioBase64: null,
      mimeType: 'text/plain',
      languageCode,
      provider: 'browser-speech-fallback',
      latencyMs: 0,
      failoverUsed: true,
      fallbackReason: options?.forceFailPrimary ? 'Simulated primary failure' : 'Sarvam TTS skipped or unsupported language',
    };
  }
}
