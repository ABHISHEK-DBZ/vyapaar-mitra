# VyapaarMitra — Conversational Voice Architecture & State Machine

## 1. Architectural Overview
Both **Mitra AI** (Customer) and **Vyapaar AI** (Merchant) share a deterministic **17-State Continuous Voice Engine** (`useContinuousVoiceSession`) paired with provider-independent backend interfaces (`SpeechRecognitionProvider`, `LanguageDetectionProvider`, `TranslationProvider`, `SpeechSynthesisProvider`).

```text
Mic Stream (echoCancellation + noiseSuppression + autoGainControl)
   │
   ├─► AudioContext AnalyserNode (Real-time RMS amplitude + Barge-in detection)
   │
   └─► Streaming SpeechRecognition / Cloud ASR Adapter
          │
          ▼  (1.4s configurable silence endpointing — preserves 30-60s utterances)
   Complete Transcript Buffer
          │
          ▼
   Backend LanguageDetectionProvider + Multi-Intent Tool Orchestrator
          │
          ▼
   Structured Response + SpeechSynthesis (TTS)
          │
          └─► Automatic Transition: SPEAKING → RESUMING_LISTENING → LISTENING
```

## 2. Deterministic Voice Session State Machine
- `IDLE` → User taps mic → `PERMISSION_REQUIRED` / `REQUESTING_PERMISSION` → `CONNECTING` → `LISTENING`
- `LISTENING` → Speech detected → `SPEECH_DETECTED` → `TRANSCRIBING` → `WAITING_FOR_TURN_END` (waits 1.4s silence after final/interim speech so long multi-clause sentences are never cut off early)
- `WAITING_FOR_TURN_END` → `UNDERSTANDING` → `EXECUTING_TOOL` → `GENERATING_RESPONSE` → `SPEAKING`
- `SPEAKING` → TTS ends → `RESUMING_LISTENING` → `LISTENING` (continuous loop without re-tapping mic)
- **Barge-In:** If user speaks during `SPEAKING` (mic RMS > threshold), TTS is cancelled immediately and state transitions to `LISTENING` / `SPEECH_DETECTED`.
- **Inactivity:** After configurable inactivity (default 60s in `LISTENING` with no speech), transitions to `PAUSED` with clear resume control.
- **Controls:** Pause, Resume, Mute/Unmute, End Session (`ENDED`), Text Fallback.

## 3. Language Capability Registry (`LANGUAGE_CAPABILITY_MATRIX`)
| Language | BCP-47 | Script | Auto-LID | Browser ASR/TTS | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| English (India) | `en-IN` | Latin | Verified | Supported (browser-dependent) | `VOICE_READY_BROWSER_DEPENDENT` |
| Hindi | `hi-IN` | Devanagari / Hinglish | Verified | Supported (browser-dependent) | `VOICE_READY_BROWSER_DEPENDENT` |
| Marathi | `mr-IN` | Devanagari / Romanized | Verified | Supported (browser-dependent) | `VOICE_READY_BROWSER_DEPENDENT` |
| Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi | `gu-IN`, `bn-IN`, `ta-IN`, `te-IN`, `kn-IN`, `ml-IN`, `pa-IN` | Native | Planned | Requires Cloud ASR/TTS adapter | `PLANNED` |
