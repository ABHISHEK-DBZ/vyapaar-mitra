# VyapaarMitra — Multi-Provider AI Failover Architecture

## 1. Separate Routers by Modality
VyapaarMitra implements three independent failover routers—never treating an LLM as a substitute for STT or TTS:

| Layer | Primary Provider | Fallback 1 | Fallback 2 | Final Safety Net |
| :--- | :--- | :--- | :--- | :--- |
| **STT** (`SttRouterService`) | Sarvam `saaras:v4` (Realtime WS + REST, `language_code=unknown`) | Groq `whisper-large-v3-turbo` (receives same buffered PCM/WAV) | Browser `SpeechRecognition` | Text input always available |
| **LLM** (`LlmRouterService`) | Sarvam `sarvam-105b-conversations` | Google `gemma-4-31b-it` (Gemini API) | Groq `openai/gpt-oss-120b` | Deterministic tool engine |
| **TTS** (`TtsRouterService`) | Sarvam `bulbul:v4-flash` | Browser `SpeechSynthesis` (same language) | Text-only reply | Never silently switches language |

## 2. Resilience & Governance Controls
- **Circuit Breaker:** Opens after 3 consecutive transient failures (`30s` cooldown -> `HALF_OPEN` probe -> `CLOSED` on recovery).
- **Retry Policy:** Exponential backoff + jitter (`200ms` base); `400/401/403` invalid-input errors fail fast without retrying.
- **Zero Duplicate Side Effects:** Business writes (orders, payments, inventory) execute in backend NestJS services with PostgreSQL transactions and `Idempotency-Key` protection, never inside raw LLM calls.
- **Admin Visibility:** `GET /api/v1/ai/providers/status` exposes circuit states, call counts, avg latency, and recent failover events.
