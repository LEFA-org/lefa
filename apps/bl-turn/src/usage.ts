// 브라우저 시간 셈 — 요금은 "세션이 열려 있던 시간"이다 (조회 하나가 아니라). 그래서 두 가지를 센다:
//  - busyMs: 조회가 탭을 실제로 쓴 시간(조회마다 재서 로그·x-bl-turn-ms 머리에도 낸다) — 조회 1건의 비용 어림
//  - sessionMs: 세션이 열려 있던 어림 시간 = (마지막 사용 + keep_alive) - 열린 때. 새 세션을 열 때 앞 세션을 닫아 더한다
// 실제 청구는 대시보드 Browser Run 쪽이 정확하다 (docs/cloudflare-bl-turn.md). 상태는 저장소에 둬서 DO가 다시 떠도 이어진다
import type { Store } from './cache';

export type Counter = { lookups: number; busyMs: number; sessions: number; sessionMs: number };
const zero = (): Counter => ({ lookups: 0, busyMs: 0, sessions: 0, sessionMs: 0 });
const dayKey = (t: number) => `usage:${new Date(t).toISOString().slice(0, 10)}`;
const monthKey = (t: number) => `usage:${new Date(t).toISOString().slice(0, 7)}`;

export class Usage {
  constructor(private store: Store, private keepAliveMs: number, private now: () => number = Date.now) { }
  private read(key: string): Counter {
    try { return { ...zero(), ...(JSON.parse(this.store.getState(key) ?? 'null') as Partial<Counter> | null) }; } catch { return zero(); }
  }
  private bump(f: (c: Counter) => void) {
    const t = this.now();
    for (const k of [dayKey(t), monthKey(t)]) { const c = this.read(k); f(c); this.store.setState(k, JSON.stringify(c)); }
  }
  /** 조회 하나가 탭을 쓴 시간 */
  lookup(ms: number) {
    this.bump((c) => { c.lookups++; c.busyMs += Math.max(0, Math.round(ms)); });
    const s = this.session(); if (s) this.store.setState('session-meta', JSON.stringify({ ...s, lastUsedAt: this.now() }));
  }
  private session(): { startedAt: number; lastUsedAt: number } | null {
    try { return JSON.parse(this.store.getState('session-meta') ?? 'null'); } catch { return null; }
  }
  /** 새 세션을 열었다 — 앞 세션이 있었다면 그 어림 시간을 더한다 */
  sessionOpened() {
    const prev = this.session(), t = this.now();
    this.bump((c) => {
      c.sessions++;
      if (prev) c.sessionMs += Math.max(0, prev.lastUsedAt + this.keepAliveMs - prev.startedAt);
    });
    this.store.setState('session-meta', JSON.stringify({ startedAt: t, lastUsedAt: t }));
  }
  report() {
    const t = this.now(), cur = this.session();
    const open = cur ? Math.max(0, Math.min(t, cur.lastUsedAt + this.keepAliveMs) - cur.startedAt) : 0; // 지금 열린 세션의 지금까지
    const mk = (c: Counter) => ({ ...c, approxSessionHours: Math.round(((c.sessionMs + (c === month ? open : 0)) / 3_600_000) * 1000) / 1000 });
    const day = this.read(dayKey(t)), month = this.read(monthKey(t));
    return { today: mk(day), month: mk(month), note: 'approx — billing is the Browser Run dashboard (Workers Paid: 10 h/month included, then $0.09/h)' };
  }
}
