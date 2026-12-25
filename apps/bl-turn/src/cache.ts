// 캐시 · 작은 상태 저장소 — Durable Object의 SQLite에 둔다 (전 세계 한 곳이라 TTL·429 차단이 한 번만 세어진다).
// 원시 값만 두고 통화 바꾸기는 낼 때 한다 (키에 통화가 섞이지 않는다). 오래된 것도 상위가 막혔을 때 낼 수 있게 staleKeep만큼 남긴다.
export type Entry = { key: string; fetchedAt: number; status: 200 | 404; body: unknown };

export interface Store {
  peek(key: string): Entry | null;
  put(key: string, status: 200 | 404, body: unknown): void;
  getState(key: string): string | null;
  setState(key: string, value: string): void;
}

/** 시험용 — 메모리 */
export class MemoryStore implements Store {
  private m = new Map<string, Entry>();
  private s = new Map<string, string>();
  constructor(private now: () => number = Date.now) { }
  peek(key: string) { return this.m.get(key) ?? null; }
  put(key: string, status: 200 | 404, body: unknown) { this.m.set(key, { key, fetchedAt: this.now(), status, body }); }
  getState(key: string) { return this.s.get(key) ?? null; }
  setState(key: string, value: string) { this.s.set(key, value); }
}

/** Durable Object(SQLite 저장소) */
export class SqlStore implements Store {
  constructor(private sql: SqlStorage, private now: () => number = Date.now) {
    sql.exec('CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, fetched_at INTEGER NOT NULL, status INTEGER NOT NULL, body TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }
  peek(key: string): Entry | null {
    const r = this.sql.exec('SELECT fetched_at, status, body FROM cache WHERE key = ?', key).toArray()[0] as { fetched_at: number; status: number; body: string } | undefined;
    if (!r) return null;
    try { return { key, fetchedAt: r.fetched_at, status: r.status === 404 ? 404 : 200, body: JSON.parse(r.body) }; } catch { return null; }
  }
  put(key: string, status: 200 | 404, body: unknown) {
    this.sql.exec('INSERT OR REPLACE INTO cache (key, fetched_at, status, body) VALUES (?, ?, ?, ?)', key, this.now(), status, JSON.stringify(body));
  }
  getState(key: string) {
    const r = this.sql.exec('SELECT value FROM state WHERE key = ?', key).toArray()[0] as { value: string } | undefined;
    return r?.value ?? null;
  }
  setState(key: string, value: string) { this.sql.exec('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)', key, value); }
  /** staleKeep보다 오래된 줄을 치운다 (DO가 시작할 때 한 번) */
  prune(staleKeepMs: number) { this.sql.exec('DELETE FROM cache WHERE fetched_at < ?', this.now() - staleKeepMs); }
}
