'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type VoiceSessionState =
  | 'IDLE'
  | 'PERMISSION_REQUIRED'
  | 'REQUESTING_PERMISSION'
  | 'CONNECTING'
  | 'LISTENING'
  | 'SPEECH_DETECTED'
  | 'TRANSCRIBING'
  | 'WAITING_FOR_TURN_END'
  | 'UNDERSTANDING'
  | 'EXECUTING_TOOL'
  | 'GENERATING_RESPONSE'
  | 'SPEAKING'
  | 'RESUMING_LISTENING'
  | 'PAUSED'
  | 'RECONNECTING'
  | 'ERROR'
  | 'ENDED';

export type MicPermissionState = 'not_requested' | 'requesting' | 'granted' | 'denied' | 'unavailable';

export interface VoiceDiagnostics {
  selectedDeviceLabel: string;
  selectedDeviceId: string;
  sampleRate: number;
  channels: number;
  encoding: string;
  chunkDurationMs: number;
  chunkSizeBytes: number;
  wsStatus: 'disconnected' | 'connecting' | 'connected' | 'fallback_rest' | 'fallback_browser';
  vadState: 'silence' | 'speech_start' | 'speech_end';
  sttProvider: string;
  ttsProvider: string;
  asrLatencyMs: number;
  reconnectCount: number;
  lastError: string | null;
}

interface UseContinuousVoiceOptions {
  language: string;
  ttsEnabled: boolean;
  turnEndDelayMs?: number;
  inactivityTimeoutMs?: number;
  apiBaseUrl?: string;
  authKind?: 'guest' | 'merchant';
  getAuthToken?: () => string | null;
  onFinalUtterance: (transcript: string) => Promise<void>;
  onConsentGranted?: () => void;
}

const TARGET_RATE = 16000;
const CHUNK_SAMPLES = 1600; // ~100ms at 16kHz
const SPEECH_ON = 0.1;
const SPEECH_OFF = 0.06;
const SILENCE_END_MS = 900;
const MAX_UTTERANCE_MS = 15000;

function downsampleTo16kPcm16(input: Float32Array, inputSampleRate: number): Int16Array {
  if (inputSampleRate === TARGET_RATE) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / TARGET_RATE;
  const newLen = Math.floor(input.length / ratio);
  const out = new Int16Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const idx = Math.floor(i * ratio);
    const s = Math.max(-1, Math.min(1, input[idx]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function normalizeTranscript(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\u0900-\u097F\u0B80-\u0BFF]+/g, ' ').trim();
}

export function getEffectiveApiBase(explicit?: string): string {
  if (explicit && !explicit.includes('localhost')) return explicit;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `${window.location.protocol}//${host}:4000/api/v1`;
    }
  }
  return explicit || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
}

export function useContinuousVoiceSession({
  language,
  ttsEnabled,
  turnEndDelayMs = 1200,
  inactivityTimeoutMs = 60000,
  apiBaseUrl,
  authKind = 'guest',
  getAuthToken,
  onFinalUtterance,
  onConsentGranted,
}: UseContinuousVoiceOptions) {
  const effectiveApiBase = getEffectiveApiBase(apiBaseUrl);
  const [state, setState] = useState<VoiceSessionState>('IDLE');
  const [micPermission, setMicPermission] = useState<MicPermissionState>('not_requested');
  const [amplitude, setAmplitude] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [devices, setDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [diagnostics, setDiagnostics] = useState<VoiceDiagnostics>({
    selectedDeviceLabel: 'Default Microphone',
    selectedDeviceId: 'default',
    sampleRate: TARGET_RATE,
    channels: 1,
    encoding: 'linear16',
    chunkDurationMs: 100,
    chunkSizeBytes: 3200,
    wsStatus: 'disconnected',
    vadState: 'silence',
    sttProvider: 'sarvam-saaras-v4-ws',
    ttsProvider: 'sarvam-bulbul-v4-flash',
    asrLatencyMs: 0,
    reconnectCount: 0,
    lastError: null,
  });

  const stateRef = useRef<VoiceSessionState>('IDLE');
  const sessionActiveRef = useRef(false);
  const isMutedRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const browserRecRef = useRef<any>(null);
  const pcmBatchRef = useRef<number[]>([]);
  const langRef = useRef(language);
  langRef.current = language;

  const speechActiveRef = useRef(false);
  const lastVoiceAtRef = useRef(0);
  const utteranceStartRef = useRef(0);
  const utteranceIdRef = useRef(0);
  const awaitingFinalRef = useRef(false);
  const finalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastDispatchedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const browserFallbackRef = useRef(false);
  const turnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setSessionState = useCallback((next: VoiceSessionState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const clearTimers = useCallback(() => {
    if (turnTimerRef.current) clearTimeout(turnTimerRef.current);
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    if (finalTimerRef.current) clearTimeout(finalTimerRef.current);
    turnTimerRef.current = null;
    inactivityTimerRef.current = null;
    finalTimerRef.current = null;
  }, []);

  const stopHardware = useCallback(() => {
    clearTimers();
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    try {
      browserRecRef.current?.stop?.();
    } catch {}
    browserRecRef.current = null;
    try {
      processorRef.current?.disconnect();
    } catch {}
    processorRef.current = null;
    try {
      wsRef.current?.close();
    } catch {}
    wsRef.current = null;
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setAmplitude(0);
    setDiagnostics((d) => ({ ...d, wsStatus: 'disconnected', vadState: 'silence' }));
  }, [clearTimers]);

  useEffect(() => () => stopHardware(), [stopHardware]);

  const dispatchFinalTranscript = useCallback(
    async (transcript: string, source: string) => {
      const clean = transcript.trim();
      if (!clean) return;
      const norm = normalizeTranscript(clean);
      const now = Date.now();
      if (lastDispatchedRef.current.text === norm && now - lastDispatchedRef.current.at < 2500) {
        return;
      }
      lastDispatchedRef.current = { text: norm, at: now };
      awaitingFinalRef.current = false;
      if (finalTimerRef.current) clearTimeout(finalTimerRef.current);
      finalTimerRef.current = null;
      setLiveTranscript(clean);
      setDiagnostics((d) => ({ ...d, sttProvider: source, vadState: 'speech_end' }));
      setSessionState('UNDERSTANDING');
      try {
        await onFinalUtterance(clean);
      } catch {
        setSessionState('LISTENING');
      }
    },
    [onFinalUtterance, setSessionState],
  );

  const flushUtterance = useCallback(() => {
    if (!sessionActiveRef.current || isMutedRef.current) return;
    if (browserFallbackRef.current) return;
    speechActiveRef.current = false;
    awaitingFinalRef.current = true;
    utteranceIdRef.current += 1;
    const utteranceId = `u${Date.now()}-${utteranceIdRef.current}`;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'flush_utterance', utteranceId }));
    }
    setSessionState('WAITING_FOR_TURN_END');
    if (finalTimerRef.current) clearTimeout(finalTimerRef.current);
    finalTimerRef.current = setTimeout(() => {
      if (awaitingFinalRef.current) {
        awaitingFinalRef.current = false;
        setErrorMsg('Voice service did not return a transcript. Please try again or use text.');
        setSessionState('LISTENING');
      }
    }, 6000);
  }, [setSessionState]);

  const startBrowserFallback = useCallback(() => {
    if (browserFallbackRef.current || !sessionActiveRef.current) return;
    const SpeechRec =
      typeof window !== 'undefined'
        ? ((window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
            (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition)
        : undefined;
    if (!SpeechRec) {
      setDiagnostics((d) => ({ ...d, wsStatus: 'fallback_rest' }));
      return;
    }
    browserFallbackRef.current = true;
    setDiagnostics((d) => ({ ...d, wsStatus: 'fallback_browser', sttProvider: 'browser-speech-recognition' }));
    const rec = new SpeechRec();
    rec.lang = langRef.current;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let finals = '';

    rec.onresult = (event: any) => {
      if (stateRef.current === 'SPEAKING') return;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) finals += ` ${res[0]?.transcript || ''}`;
        else interim += ` ${res[0]?.transcript || ''}`;
      }
      const combined = `${finals} ${interim}`.trim();
      if (combined) setLiveTranscript(combined);
      setSessionState(interim ? 'TRANSCRIBING' : 'WAITING_FOR_TURN_END');
      if (turnTimerRef.current) clearTimeout(turnTimerRef.current);
      turnTimerRef.current = setTimeout(() => {
        const text = finals.trim();
        finals = '';
        if (text) void dispatchFinalTranscript(text, 'browser-speech-recognition');
      }, turnEndDelayMs);
    };
    rec.onerror = (ev: any) => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') return;
      setDiagnostics((d) => ({ ...d, lastError: ev.error }));
    };
    rec.onend = () => {
      if (sessionActiveRef.current && !isMutedRef.current && stateRef.current === 'LISTENING') {
        setTimeout(() => {
          try {
            rec.start();
          } catch {}
        }, 200);
      }
    };
    browserRecRef.current = rec;
    try {
      rec.start();
    } catch {}
  }, [dispatchFinalTranscript, setSessionState, turnEndDelayMs]);

  const startListening = useCallback(() => {
    if (!sessionActiveRef.current || isMutedRef.current) return;
    if (stateRef.current === 'PAUSED' || stateRef.current === 'ENDED') return;
    if (browserFallbackRef.current) {
      setSessionState('LISTENING');
      try {
        browserRecRef.current?.start?.();
      } catch {}
      return;
    }
    setSessionState('LISTENING');
    speechActiveRef.current = false;
    lastVoiceAtRef.current = Date.now();
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = setTimeout(() => {
      if (sessionActiveRef.current && stateRef.current === 'LISTENING' && !speechActiveRef.current) {
        setSessionState('PAUSED');
        setErrorMsg('Microphone paused due to inactivity. Tap Resume to continue.');
      }
    }, inactivityTimeoutMs);
  }, [inactivityTimeoutMs, setSessionState]);

  const connectVoiceSocket = useCallback(() => {
    const token = getAuthToken?.() || '';
    if (!token) {
      startBrowserFallback();
      return;
    }
    const activeLang = langRef.current || language || 'en-IN';
    const activeMode = activeLang === 'en-IN' ? 'transcribe' : 'codemix';
    const wsProto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let wsHost = 'localhost:4000';
    if (typeof window !== 'undefined') {
      const h = window.location.hostname;
      if (h && h !== 'localhost' && h !== '127.0.0.1') {
        wsHost = `${h}:4000`;
      }
    }
    const cleanApiBase = effectiveApiBase.replace(/^https?:/, wsProto).replace(/\/api\/v1$/, '');
    const wsUrl =
      (wsHost.includes(':4000') ? `${wsProto}//${wsHost}` : cleanApiBase) +
      `/ws/voice?mode=${encodeURIComponent(activeMode)}&language=${encodeURIComponent(activeLang)}&kind=${authKind}&token=${encodeURIComponent(token)}`;
    try {
      setDiagnostics((d) => ({ ...d, wsStatus: 'connecting' }));
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      ws.onopen = () => setDiagnostics((d) => ({ ...d, wsStatus: 'connected' }));
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as {
            type?: string;
            transcript?: string;
            languageCode?: string;
            provider?: string;
            latencyMs?: number;
            message?: string;
          };
          if (msg.type === 'vad_speech_start') {
            setDiagnostics((d) => ({ ...d, vadState: 'speech_start' }));
          } else if (msg.type === 'vad_speech_end') {
            setDiagnostics((d) => ({ ...d, vadState: 'speech_end' }));
          } else if (msg.type === 'partial_transcript' && msg.transcript) {
            setLiveTranscript(msg.transcript);
            setSessionState('TRANSCRIBING');
          } else if (msg.type === 'final_transcript' && msg.transcript) {
            setDiagnostics((d) => ({
              ...d,
              sttProvider: msg.provider || d.sttProvider,
              asrLatencyMs: msg.latencyMs || d.asrLatencyMs,
            }));
            void dispatchFinalTranscript(msg.transcript, msg.provider || 'sarvam-saaras-v4-ws');
          } else if (msg.type === 'ws_error' || msg.type === 'stt_error') {
            setDiagnostics((d) => ({ ...d, lastError: msg.message || 'voice error' }));
            if (!browserFallbackRef.current) startBrowserFallback();
          }
        } catch {}
      };
      ws.onerror = () => {
        setDiagnostics((d) => ({ ...d, wsStatus: 'fallback_rest', reconnectCount: d.reconnectCount + 1 }));
        startBrowserFallback();
      };
      ws.onclose = (ev) => {
        setDiagnostics((d) => ({ ...d, wsStatus: 'disconnected' }));
        if (ev.code === 4401) {
          setErrorMsg('Voice session expired. Please rescan the QR code or log in.');
          setSessionState('ERROR');
          return;
        }
        if (sessionActiveRef.current && !browserFallbackRef.current) startBrowserFallback();
      };
    } catch {
      startBrowserFallback();
    }
  }, [effectiveApiBase, authKind, dispatchFinalTranscript, getAuthToken, language, setSessionState, startBrowserFallback]);

  useEffect(() => {
    langRef.current = language;
    if (browserRecRef.current) {
      browserRecRef.current.lang = language;
    }
    if (sessionActiveRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.close();
      } catch {}
      connectVoiceSocket();
    }
  }, [language, connectVoiceSocket]);

  const startSession = useCallback(async () => {
    setErrorMsg(null);
    sessionActiveRef.current = true;
    isMutedRef.current = false;
    setIsMuted(false);

    // If getUserMedia is not supported in this browser context (e.g. plain HTTP on Chrome without flag)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unavailable');
      const SpeechRec =
        typeof window !== 'undefined'
          ? ((window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
              (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition)
          : undefined;

      if (SpeechRec) {
        startBrowserFallback();
        setSessionState('LISTENING');
        return true;
      }

      // Voice Assisted Mode: Audio speaker (TTS) is 100% active, user can tap prompt chips or type
      setSessionState('LISTENING');
      setDiagnostics((d) => ({
        ...d,
        wsStatus: 'fallback_rest',
        sttProvider: 'assisted-voice-mode',
        ttsProvider: 'sarvam-bulbul-v4-flash',
      }));
      return true;
    }

    try {
      setMicPermission('requesting');
      setSessionState('REQUESTING_PERMISSION');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      setMicPermission('granted');
      sessionActiveRef.current = true;
      browserFallbackRef.current = false;
      setIsMuted(false);
      isMutedRef.current = false;
      onConsentGranted?.();

      const track = stream.getAudioTracks()[0];
      if (track) {
        track.onended = () => {
          if (sessionActiveRef.current) {
            setSessionState('PAUSED');
            setErrorMsg('Microphone disconnected.');
          }
        };
      }

      try {
        const allDevs = await navigator.mediaDevices.enumerateDevices();
        const mics = allDevs.filter((d) => d.kind === 'audioinput').map((d) => ({ deviceId: d.deviceId, label: d.label || 'Microphone' }));
        setDevices(mics);
      } catch {}

      setDiagnostics((d) => ({
        ...d,
        selectedDeviceLabel: track?.label || 'Default Microphone',
        selectedDeviceId: track?.getSettings?.().deviceId || 'default',
        lastError: null,
      }));

      connectVoiceSocket();

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      const processor = ctx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;
      source.connect(processor);
      processor.connect(ctx.destination);
      processor.onaudioprocess = (e) => {
        if (!sessionActiveRef.current || isMutedRef.current || stateRef.current === 'SPEAKING') return;
        const floatData = e.inputBuffer.getChannelData(0);
        const pcm16 = downsampleTo16kPcm16(floatData, ctx.sampleRate);
        for (let i = 0; i < pcm16.length; i++) pcmBatchRef.current.push(pcm16[i]);
        while (pcmBatchRef.current.length >= CHUNK_SAMPLES) {
          const chunk = new Int16Array(pcmBatchRef.current.splice(0, CHUNK_SAMPLES));
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'audio_chunk', audioBase64: int16ToBase64(chunk) }));
          }
        }
      };

      const dataArr = new Uint8Array(analyser.frequencyBinCount);
      const bargeFrames = { n: 0 };
      const monitor = () => {
        if (!sessionActiveRef.current) return;
        analyser.getByteFrequencyData(dataArr);
        const avg = dataArr.reduce((a, b) => a + b, 0) / dataArr.length;
        const norm = Math.min(1, avg / 90);
        setAmplitude(isMutedRef.current ? 0 : norm);

        if (stateRef.current === 'SPEAKING') {
          if (!isMutedRef.current && norm > 0.45) {
            bargeFrames.n += 1;
            if (bargeFrames.n >= 4) {
              bargeFrames.n = 0;
              window.speechSynthesis?.cancel?.();
              if (audioPlayerRef.current) {
                audioPlayerRef.current.pause();
                audioPlayerRef.current = null;
              }
              speechActiveRef.current = true;
              lastVoiceAtRef.current = Date.now();
              utteranceStartRef.current = Date.now();
              setSessionState('SPEECH_DETECTED');
            }
          } else {
            bargeFrames.n = 0;
          }
          rafRef.current = requestAnimationFrame(monitor);
          return;
        }

        if (norm > SPEECH_ON) {
          lastVoiceAtRef.current = Date.now();
          if (!speechActiveRef.current) {
            speechActiveRef.current = true;
            utteranceStartRef.current = Date.now();
            setSessionState('SPEECH_DETECTED');
            setDiagnostics((d) => ({ ...d, vadState: 'speech_start' }));
          }
        }

        if (speechActiveRef.current) {
          const silentFor = Date.now() - lastVoiceAtRef.current;
          const spokenFor = Date.now() - utteranceStartRef.current;
          if ((silentFor > SILENCE_END_MS && norm < SPEECH_OFF) || spokenFor > MAX_UTTERANCE_MS) {
            flushUtterance();
          }
        }
        rafRef.current = requestAnimationFrame(monitor);
      };
      monitor();

      setSessionState('CONNECTING');
      startListening();
      return true;
    } catch {
      // Graceful fallback to assisted voice mode
      const SpeechRec =
        typeof window !== 'undefined'
          ? ((window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
              (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition)
          : undefined;
      if (SpeechRec) {
        startBrowserFallback();
        setSessionState('LISTENING');
        return true;
      }
      setMicPermission('unavailable');
      setSessionState('LISTENING');
      setDiagnostics((d) => ({
        ...d,
        wsStatus: 'fallback_rest',
        sttProvider: 'assisted-voice-mode',
        ttsProvider: 'sarvam-bulbul-v4-flash',
      }));
      return true;
    }
  }, [
    connectVoiceSocket,
    flushUtterance,
    onConsentGranted,
    selectedDeviceId,
    setSessionState,
    startBrowserFallback,
    startListening,
    stopHardware,
  ]);

  const speakAndContinue = useCallback(
    async (text: string, lang: string) => {
      sessionActiveRef.current = true;
      const resume = () => {
        if (sessionActiveRef.current && !isMutedRef.current) {
          setSessionState('RESUMING_LISTENING');
          setTimeout(() => startListening(), 200);
        }
      };

      if (!ttsEnabled) {
        resume();
        return;
      }

      setSessionState('SPEAKING');

      try {
        const token = getAuthToken?.() || '';
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) {
          if (authKind === 'guest') headers['X-Guest-Session'] = token;
          else headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(`${effectiveApiBase}/voice/tts`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ text, language: lang }),
        });
        const json = await res.json();
        if (json.success && json.data?.audioBase64) {
          setDiagnostics((d) => ({ ...d, ttsProvider: json.data.provider || 'sarvam-bulbul-v4-flash' }));
          const audio = new Audio(`data:${json.data.mimeType};base64,${json.data.audioBase64}`);
          audioPlayerRef.current = audio;
          audio.onended = () => {
            audioPlayerRef.current = null;
            resume();
          };
          audio.onerror = () => {
            audioPlayerRef.current = null;
            resume();
          };
          await audio.play();
          return;
        }
      } catch {}

      setDiagnostics((d) => ({ ...d, ttsProvider: 'browser-speech-fallback' }));
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = lang;
          utter.onend = resume;
          utter.onerror = resume;
          window.speechSynthesis.speak(utter);
          return;
        } catch {}
      }

      resume();
    },
    [effectiveApiBase, authKind, getAuthToken, setSessionState, startListening, ttsEnabled],
  );

  const pauseSession = useCallback(() => {
    clearTimers();
    try {
      browserRecRef.current?.stop?.();
    } catch {}
    window.speechSynthesis?.cancel?.();
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    setSessionState('PAUSED');
  }, [clearTimers, setSessionState]);

  const resumeSession = useCallback(() => {
    setErrorMsg(null);
    if (!streamRef.current) {
      startSession();
      return;
    }
    sessionActiveRef.current = true;
    isMutedRef.current = false;
    setIsMuted(false);
    startListening();
  }, [startListening, startSession]);

  const toggleMute = useCallback(() => {
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    setIsMuted(next);
    if (next) {
      try {
        browserRecRef.current?.stop?.();
      } catch {}
      setSessionState('PAUSED');
    } else {
      startListening();
    }
  }, [setSessionState, startListening]);

  const endSession = useCallback(() => {
    sessionActiveRef.current = false;
    window.speechSynthesis?.cancel?.();
    stopHardware();
    setSessionState('ENDED');
  }, [setSessionState, stopHardware]);

  return {
    state,
    micPermission,
    amplitude,
    liveTranscript,
    errorMsg,
    isMuted,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    diagnostics,
    startSession,
    pauseSession,
    resumeSession,
    toggleMute,
    endSession,
    speakAndContinue,
    setState: setSessionState,
  };
}
