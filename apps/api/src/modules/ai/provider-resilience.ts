export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface ProviderHealthSnapshot {
  provider: string;
  layer: 'STT' | 'LLM' | 'TTS';
  circuitState: CircuitState;
  totalCalls: number;
  failures: number;
  avgLatencyMs: number;
  lastError?: string;
  lastSwitchAt?: string;
}

export interface FailoverEvent {
  timestamp: string;
  layer: 'STT' | 'LLM' | 'TTS';
  fromProvider: string;
  toProvider: string;
  reason: string;
}

export class ProviderCircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private totalCalls = 0;
  private totalFailures = 0;
  private totalLatencyMs = 0;
  private openedAt = 0;
  private lastError?: string;

  constructor(
    public readonly provider: string,
    public readonly layer: 'STT' | 'LLM' | 'TTS',
    private readonly failureThreshold = 3,
    private readonly cooldownMs = 30000,
  ) {}

  canExecute(): boolean {
    if (this.state === 'CLOSED') return true;
    if (this.state === 'OPEN') {
      if (Date.now() - this.openedAt >= this.cooldownMs) {
        this.state = 'HALF_OPEN';
        return true;
      }
      return false;
    }
    return true; // HALF_OPEN allows probe
  }

  recordSuccess(latencyMs: number) {
    this.totalCalls += 1;
    this.totalLatencyMs += latencyMs;
    this.consecutiveFailures = 0;
    this.state = 'CLOSED';
  }

  recordFailure(reason: string, latencyMs = 0) {
    this.totalCalls += 1;
    this.totalFailures += 1;
    this.totalLatencyMs += latencyMs;
    this.consecutiveFailures += 1;
    this.lastError = reason;
    if (this.consecutiveFailures >= this.failureThreshold || this.state === 'HALF_OPEN') {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
  }

  forceState(state: CircuitState, reason?: string) {
    this.state = state;
    if (state === 'OPEN') this.openedAt = Date.now();
    if (reason) this.lastError = reason;
  }

  snapshot(): ProviderHealthSnapshot {
    return {
      provider: this.provider,
      layer: this.layer,
      circuitState: this.state,
      totalCalls: this.totalCalls,
      failures: this.totalFailures,
      avgLatencyMs: this.totalCalls > 0 ? Math.round(this.totalLatencyMs / this.totalCalls) : 0,
      lastError: this.lastError,
    };
  }
}

export class ProviderResilienceRegistry {
  readonly breakers = new Map<string, ProviderCircuitBreaker>();
  readonly failoverHistory: FailoverEvent[] = [];

  getOrCreate(provider: string, layer: 'STT' | 'LLM' | 'TTS'): ProviderCircuitBreaker {
    const key = `${layer}:${provider}`;
    let b = this.breakers.get(key);
    if (!b) {
      b = new ProviderCircuitBreaker(provider, layer);
      this.breakers.set(key, b);
    }
    return b;
  }

  logFailover(layer: 'STT' | 'LLM' | 'TTS', fromProvider: string, toProvider: string, reason: string) {
    this.failoverHistory.unshift({
      timestamp: new Date().toISOString(),
      layer,
      fromProvider,
      toProvider,
      reason,
    });
    if (this.failoverHistory.length > 50) this.failoverHistory.pop();
  }

  getStatus() {
    return {
      providers: [...this.breakers.values()].map((b) => b.snapshot()),
      recentFailovers: this.failoverHistory.slice(0, 20),
    };
  }
}

export const sharedResilience = new ProviderResilienceRegistry();

export async function retryWithBackoffAndJitter<T>(
  fn: () => Promise<T>,
  attempts = 2,
  baseDelayMs = 200,
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not retry 4xx invalid-input errors
      if (/HTTP_400|HTTP_401|HTTP_403|INVALID_INPUT/.test(msg)) throw err;
      if (i < attempts - 1) {
        const jitter = Math.floor(Math.random() * 100);
        await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, i) + jitter));
      }
    }
  }
  throw lastErr;
}
