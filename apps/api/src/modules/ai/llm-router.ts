import { Injectable } from '@nestjs/common';
import { retryWithBackoffAndJitter, sharedResilience } from './provider-resilience';

export interface LlmRouterResult {
  content: string;
  provider: string;
  model: string;
  latencyMs: number;
  failoverUsed: boolean;
  attemptedProviders: string[];
}

@Injectable()
export class LlmRouterService {
  private getOrder(): string[] {
    const raw = process.env.LLM_FALLBACK_ORDER || 'sarvam,gemini,groq';
    return raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  }

  async completeJson(
    systemPrompt: string,
    userPrompt: string,
    options?: { forceFailProviders?: string[]; timeoutMs?: number },
  ): Promise<LlmRouterResult | null> {
    const order = this.getOrder();
    const attempted: string[] = [];
    const timeoutMs = options?.timeoutMs ?? 8000;

    for (let i = 0; i < order.length; i++) {
      const provider = order[i];
      if (options?.forceFailProviders?.includes(provider)) {
        attempted.push(`${provider}(forced_fail)`);
        if (i + 1 < order.length) {
          sharedResilience.logFailover('LLM', provider, order[i + 1], 'Simulated provider failure');
        }
        continue;
      }

      const breaker = sharedResilience.getOrCreate(provider, 'LLM');
      if (!breaker.canExecute()) {
        attempted.push(`${provider}(circuit_open)`);
        continue;
      }

      const t0 = Date.now();
      try {
        let content = '';
        let model = '';

        if (provider === 'sarvam' && process.env.SARVAM_API_KEY) {
          model = process.env.SARVAM_LLM_MODEL || 'sarvam-105b-conversations';
          content = await retryWithBackoffAndJitter(() => this.callOpenAiCompat('https://api.sarvam.ai/v1/chat/completions', process.env.SARVAM_API_KEY!, model, systemPrompt, userPrompt, timeoutMs));
        } else if (provider === 'gemini' && process.env.GEMINI_API_KEY) {
          model = process.env.GEMINI_LLM_MODEL || 'gemini-2.5-flash';
          content = await retryWithBackoffAndJitter(() => this.callGemini(process.env.GEMINI_API_KEY!, model, systemPrompt, userPrompt, timeoutMs));
        } else if (provider === 'groq' && process.env.GROQ_API_KEY) {
          model = process.env.GROQ_LLM_MODEL || 'openai/gpt-oss-120b';
          content = await retryWithBackoffAndJitter(() => this.callOpenAiCompat('https://api.groq.com/openai/v1/chat/completions', process.env.GROQ_API_KEY!, model, systemPrompt, userPrompt, timeoutMs));
        } else {
          continue;
        }

        const latencyMs = Date.now() - t0;
        breaker.recordSuccess(latencyMs);
        return {
          content,
          provider,
          model,
          latencyMs,
          failoverUsed: attempted.length > 0,
          attemptedProviders: [...attempted, provider],
        };
      } catch (err) {
        const reason = err instanceof Error ? err.message : `${provider} error`;
        breaker.recordFailure(reason, Date.now() - t0);
        attempted.push(`${provider}(error)`);
        if (i + 1 < order.length) {
          sharedResilience.logFailover('LLM', provider, order[i + 1], reason);
        }
      }
    }

    return null; // Caller falls back to deterministic rule engine
  }

  private async callOpenAiCompat(
    url: string,
    apiKey: string,
    model: string,
    systemPrompt: string,
    userPrompt: string,
    timeoutMs: number,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.2,
          max_tokens: 350,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`HTTP_${res.status}: ${txt.slice(0, 180)}`);
      }
      const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return json.choices?.[0]?.message?.content?.trim() || '';
    } finally {
      clearTimeout(timer);
    }
  }

  private async callGemini(
    apiKey: string,
    model: string,
    systemPrompt: string,
    userPrompt: string,
    timeoutMs: number,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemPrompt}\n\nUser: ${userPrompt}` }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 350 },
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`HTTP_${res.status}: ${txt.slice(0, 180)}`);
      }
      const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> };
      const parts = json.candidates?.[0]?.content?.parts || [];
      return parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('\n').trim() || '';
    } finally {
      clearTimeout(timer);
    }
  }
}
