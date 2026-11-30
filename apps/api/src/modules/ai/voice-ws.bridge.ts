import { IncomingMessage } from 'http';
import WebSocket, { WebSocketServer } from 'ws';
import * as jwt from 'jsonwebtoken';
import { SttRouterService } from './stt-router';
import { sharedResilience } from './provider-resilience';
import { PrismaService } from '../../common/prisma.service';
import { getAccessSecret } from '../../common/auth.guard';

export function buildWavHeader(pcmByteLength: number, sampleRate = 16000, channels = 1, bitsPerSample = 16): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmByteLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmByteLength, 40);
  return header;
}

const MAX_BUFFER_BYTES = 2 * 1024 * 1024;
const MAX_CHUNK_BYTES = 65536;
const REST_FAILOVER_MS = 900;

async function authenticateVoiceSocket(url: URL, prisma: PrismaService): Promise<boolean> {
  const kind = url.searchParams.get('kind') || 'guest';
  const token = url.searchParams.get('token') || '';
  if (!token) return false;
  try {
    if (kind === 'guest') {
      const session = await prisma.guestSession.findUnique({
        where: { sessionToken: token },
        include: { qrCode: true, outlet: true },
      });
      return !!session && session.expiresAt >= new Date() && session.qrCode.isActive && session.outlet.isActive;
    }
    const payload = jwt.verify(token, getAccessSecret()) as { sub?: string; tenantId?: string };
    if (!payload.sub || !payload.tenantId) return false;
    const membership = await prisma.membership.findFirst({
      where: { userId: payload.sub, tenantId: payload.tenantId, isActive: true, user: { isActive: true } },
    });
    return !!membership;
  } catch {
    return false;
  }
}

function trace(stage: string, data: Record<string, unknown>) {
  const line = JSON.stringify({ scope: 'voice-ws', stage, ...data });
  console.log(line);
}

export function attachVoiceWebSocketBridge(httpServer: any, sttRouter: SttRouterService, prisma: PrismaService) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/voice' });

  wss.on('connection', async (clientWs: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url || '/ws/voice', 'http://localhost');
    const rawLang = url.searchParams.get('language') || 'auto';
    const lang = rawLang === 'unknown' ? 'auto' : rawLang;
    const mode = url.searchParams.get('mode') || (lang === 'en-IN' ? 'transcribe' : 'codemix');
    const requestId = url.searchParams.get('requestId') || `voice-${Date.now().toString(36)}`;

    const authorized = await authenticateVoiceSocket(url, prisma);
    if (!authorized) {
      trace('auth_failed', { requestId });
      clientWs.close(4401, 'unauthorized');
      return;
    }

    let sarvamWs: WebSocket | null = null;
    let sarvamReady = false;
    let pcmChunks: Buffer[] = [];
    let pcmBytes = 0;
    let utteranceStartMs = 0;
    let chunkCount = 0;
    let pendingUtteranceId: string | undefined;
    let lastPartial = '';
    let finalEmittedForUtterance = false;
    let restFallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const clearFallbackTimer = () => {
      if (restFallbackTimer) clearTimeout(restFallbackTimer);
      restFallbackTimer = null;
    };

    const appendPcm = (buf: Buffer) => {
      pcmChunks.push(buf);
      pcmBytes += buf.length;
      while (pcmBytes > MAX_BUFFER_BYTES && pcmChunks.length > 1) {
        pcmBytes -= pcmChunks.shift()!.length;
      }
    };

    const emitFinal = (transcript: string, provider: string, languageCode: string, latencyMs: number, extra: Record<string, unknown> = {}) => {
      const clean = transcript.trim();
      if (!clean || finalEmittedForUtterance) return;
      finalEmittedForUtterance = true;
      clearFallbackTimer();
      trace('final_transcript', {
        requestId,
        provider,
        languageCode,
        latencyMs,
        chars: clean.length,
        transcript: process.env.NODE_ENV === 'production' ? undefined : clean.slice(0, 160),
      });
      sendToClient({
        type: 'final_transcript',
        transcript: clean,
        languageCode,
        provider,
        latencyMs,
        utteranceId: pendingUtteranceId,
        ...extra,
      });
      pcmChunks = [];
      pcmBytes = 0;
      utteranceStartMs = 0;
      lastPartial = '';
    };

    const runRestFallback = async (reason: string) => {
      const capturedPcm = Buffer.concat(pcmChunks);
      if (capturedPcm.length <= 3200) return;
      const wav = Buffer.concat([buildWavHeader(capturedPcm.length), capturedPcm]);
      try {
        const res = await sttRouter.transcribeWav(wav, { mode: mode as 'codemix' | 'transcribe', languageCode: lang });
        emitFinal(res.transcript, res.provider, res.languageCode, res.latencyMs, {
          failoverUsed: true,
          failoverReason: res.failoverReason || reason,
        });
      } catch (err) {
        sendToClient({ type: 'stt_error', message: err instanceof Error ? err.message : 'Transcription failed' });
      }
    };

    const connectSarvam = () => {
      if (!process.env.SARVAM_API_KEY) {
        sendToClient({ type: 'status', status: 'sarvam_unconfigured_using_fallback' });
        return;
      }
      try {
        sarvamWs = sttRouter.openSarvamRealtimeSocket({ languageCode: lang, mode });
        sarvamWs.on('open', () => {
          sarvamReady = true;
          trace('provider_open', { requestId, provider: 'sarvam-saaras-v4-ws' });
          sendToClient({ type: 'ws_connected', provider: 'sarvam-saaras-v4-ws' });
        });

        sarvamWs.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as {
              event?: string;
              type?: string;
              text?: string;
              transcript?: string;
              language_code?: string;
              data?: { transcript?: string; language_code?: string; signal_type?: string; is_final?: boolean };
            };
            const latencyMs = utteranceStartMs ? Date.now() - utteranceStartMs : 0;
            const detectedLang = msg.language_code ?? msg.data?.language_code ?? (lang === 'auto' ? 'en-IN' : lang);

            // Modern & legacy VAD speech start
            if (msg.event === 'vad.speech_start' || msg.event === 'speech_start' || (msg.type === 'events' && msg.data?.signal_type === 'START_SPEECH')) {
              sendToClient({ type: 'vad_speech_start', provider: 'sarvam-saaras-v4-ws' });
              return;
            }

            // Modern & legacy VAD speech end
            if (msg.event === 'vad.speech_end' || msg.event === 'speech_end' || (msg.type === 'events' && msg.data?.signal_type === 'END_SPEECH')) {
              sendToClient({ type: 'vad_speech_end', provider: 'sarvam-saaras-v4-ws' });
              if (lastPartial) {
                sharedResilience.getOrCreate('sarvam-saaras-v4-ws', 'STT').recordSuccess(latencyMs);
                emitFinal(lastPartial, 'sarvam-saaras-v4-ws', detectedLang, latencyMs);
              }
              return;
            }

            // Modern transcript final
            if (msg.event === 'transcript.final') {
              const transcript = (msg.text ?? msg.transcript ?? '').trim();
              if (transcript) {
                lastPartial = transcript;
                sharedResilience.getOrCreate('sarvam-saaras-v4-ws', 'STT').recordSuccess(latencyMs);
                emitFinal(transcript, 'sarvam-saaras-v4-ws', detectedLang, latencyMs);
              }
              return;
            }

            // Modern transcript partial
            if (msg.event === 'transcript.partial') {
              const transcript = (msg.text ?? msg.transcript ?? '').trim();
              if (transcript) {
                lastPartial = transcript;
                sendToClient({ type: 'partial_transcript', transcript, languageCode: detectedLang, provider: 'sarvam-saaras-v4-ws' });
              }
              return;
            }

            // Legacy format fallback
            if (msg.type === 'data' || msg.data?.transcript || msg.transcript || msg.text) {
              const transcript = (msg.data?.transcript ?? msg.transcript ?? msg.text ?? '').trim();
              if (!transcript) return;
              lastPartial = transcript;
              const isFinal = msg.data?.is_final === true || msg.data?.signal_type === 'END_SPEECH';
              if (isFinal) {
                sharedResilience.getOrCreate('sarvam-saaras-v4-ws', 'STT').recordSuccess(latencyMs);
                emitFinal(transcript, 'sarvam-saaras-v4-ws', detectedLang, latencyMs);
              } else {
                sendToClient({ type: 'partial_transcript', transcript, languageCode: detectedLang, provider: 'sarvam-saaras-v4-ws' });
              }
            }
          } catch {}
        });

        sarvamWs.on('error', (err) => {
          sarvamReady = false;
          sharedResilience.getOrCreate('sarvam-saaras-v4-ws', 'STT').recordFailure(err.message);
          sendToClient({ type: 'ws_error', message: err.message });
        });

        sarvamWs.on('close', () => {
          sarvamReady = false;
          sendToClient({ type: 'ws_closed' });
        });
      } catch (err) {
        sarvamReady = false;
        sendToClient({ type: 'ws_error', message: err instanceof Error ? err.message : 'WS connect failed' });
      }
    };

    connectSarvam();

    clientWs.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type: string; audioBase64?: string; utteranceId?: string };

        if (msg.type === 'audio_chunk' && msg.audioBase64) {
          const buf = Buffer.from(msg.audioBase64, 'base64');
          if (buf.length > MAX_CHUNK_BYTES) {
            sendToClient({ type: 'chunk_rejected', reason: 'Chunk exceeds 64KB limit', size: buf.length });
            return;
          }
          if (!utteranceStartMs) {
            utteranceStartMs = Date.now();
            finalEmittedForUtterance = false;
            lastPartial = '';
          }
          appendPcm(buf);
          chunkCount += 1;

          if (sarvamWs && sarvamReady && sarvamWs.readyState === WebSocket.OPEN) {
            sarvamWs.send(
              JSON.stringify({
                event: 'audio_input',
                audio: msg.audioBase64,
              }),
            );
          }
        } else if (msg.type === 'flush_utterance') {
          pendingUtteranceId = msg.utteranceId;
          clearFallbackTimer();
          restFallbackTimer = setTimeout(() => {
            if (!finalEmittedForUtterance) {
              if (lastPartial) {
                const latencyMs = utteranceStartMs ? Date.now() - utteranceStartMs : 0;
                trace('ws_partial_promoted', { requestId, transcript: lastPartial });
                emitFinal(lastPartial, 'sarvam-saaras-v4-ws', lang === 'auto' ? 'en-IN' : lang, latencyMs);
              } else {
                trace('rest_failover', { requestId, reason: 'sarvam_timeout', bytes: pcmBytes });
                void runRestFallback('sarvam_timeout');
              }
            }
          }, REST_FAILOVER_MS);
        } else if (msg.type === 'ping') {
          sendToClient({ type: 'pong', chunkCount });
        }
      } catch {}
    });

    clientWs.on('close', () => {
      clearFallbackTimer();
      pcmChunks = [];
      pcmBytes = 0;
      try {
        sarvamWs?.close();
      } catch {}
    });
  });

  return wss;
}
