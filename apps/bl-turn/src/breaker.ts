// BrickLink 할당량(429 Quota Exceeded) 회로 차단 — 잠긴 페이지를 기다리면 시간만(= 브라우저 시간 = 돈) 버린다.
// 429를 보면 잠그고, 성공할 때까지 30s → 60s → … 최대 15분으로 넓혀 가며 다시 접촉한다. 상태는 저장소에 둬서 DO가 다시 떠도 이어진다
import type { Store } from './cache';

export class QuotaError extends Error {
  constructor() { super('BrickLink quota exceeded (429)'); }
}

export class Breaker {
  private until = 0;
  private backoff: number;
  constructor(private store: Store, private baseMs: number, private maxMs: number, private now: () => number = Date.now) {
    this.backoff = baseMs;
    try {
      const s = JSON.parse(store.getState('breaker') ?? 'null') as { until?: number; backoff?: number } | null;
      if (s) { this.until = Number(s.until) || 0; this.backoff = Number(s.backoff) || baseMs; }
    } catch { /* 처음부터 */ }
  }
  private save() { this.store.setState('breaker', JSON.stringify({ until: this.until, backoff: this.backoff })); }
  locked() { return this.now() < this.until; }
  remainingMs() { return Math.max(0, this.until - this.now()); }
  /** 429를 봤다 — 지금부터 backoff만큼 잠그고 다음 대기를 두 배로 */
  trip() { this.until = Math.max(this.until, this.now() + this.backoff); this.backoff = Math.min(this.backoff * 2, this.maxMs); this.save(); }
  /** 잠기지 않고 성공했다 — 대기를 처음 값으로 */
  ok() { if (this.backoff !== this.baseMs) { this.backoff = this.baseMs; this.save(); } }
}
