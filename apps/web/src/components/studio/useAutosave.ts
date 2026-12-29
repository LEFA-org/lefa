// 작업실 자동 저장 (S02, CREATOR_SPACE_ENABLED). 입력을 잃지 않는 것이 먼저다:
//  - 폼 칸을 키별 {from, to}로 보낸다. from = 이 탭이 보고 있던 서버 값이라, 다른 탭이 먼저 바꾼 칸은 덮어쓰지 않고 충돌이 된다
//  - 요청은 한 번에 하나. 응답을 못 받은 값(tried)은 기억해 두어, 그 값이 서버에 있으면 내가 쓴 것으로 본다
//  - 저장 안 된 것은 이 기기(localStorage)에도 둔다 — 새로고침 · 오프라인 뒤에 다시 열면 되살려 저장한다. 저장되면 지운다
//  - 화면 데이터를 다시 읽는 rpc()를 쓰지 않는다 (저장 직후 연결이 끊기면 편집 화면이 오류 화면으로 바뀐다)
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { decode, encode, RPC_HEADER, type Envelope } from '@api/wire';
import type { Conflict, DraftKey, DraftValues } from '@api/lib/work-draft-rules';
import { STORY_AUTOSAVE_MS } from '@api/lib/story-config';

type Values = Partial<Record<DraftKey, unknown>>;
type Changes = Partial<Record<DraftKey, { from: unknown; to: unknown }>>;
type Reply =
  | { ok: true; savedAt: string; values: DraftValues; applied: DraftKey[] }
  | { error: string; code: string; field?: DraftKey; fields?: Conflict[]; savedAt?: string };

const RETRY_MS = [2000, 5000, 15_000];
const REQUEST_MS = 20_000;
const BACKUP_DAYS = 14;

const text = (v: string[]) => (v[0] ?? '').replace(/\r\n/g, '\n');
const list = (v: string[]) => (v[0] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const flag = (v: string[]) => v[0] === 'on';
// 폼 칸 이름 → 초안 키. 켜고 끄는 칸은 꺼지면 FormData에 없으므로 늘 읽는다 (BOOL)
const FIELDS: Record<string, readonly [DraftKey, (v: string[]) => unknown]> = {
  title: ['title', text], description: ['description', text], category: ['category', text], tags: ['tags', list], kind: ['kind', text],
  productionMethod: ['productionMethod', (v) => v[0] || null], topics: ['topics', list], designDiffNote: ['designDiffNote', text], designReference: ['designReference', flag],
  autoRotate: ['showcase.autoRotate', flag], rotateSpeed: ['showcase.speed', text], background: ['showcase.background', text], edges: ['showcase.edges', text],
  viewModel: ['permissions.viewModel', text], viewParts: ['permissions.viewParts', text], sourceFile: ['permissions.sourceFile', text], license: ['permissions.license', text],
  allowDownloads: ['permissions.allowDownloads', flag], allowComments: ['permissions.allowComments', flag], allow3dComments: ['permissions.allow3dComments', flag], allowBuilds: ['permissions.allowBuilds', flag],
};
const BOOL = new Set(['designReference', 'allowDownloads', 'allowComments', 'allow3dComments', 'allowBuilds']);

export function readFields(form: HTMLFormElement | null): Values {
  const out: Values = {};
  if (!form) return out;
  const d = new FormData(form);
  for (const [name, [key, parse]] of Object.entries(FIELDS)) {
    // 그려지지 않은 칸은 건드리지 않는다 (form.elements에는 form= 로 이은 칸도 있다)
    if (!d.has(name) && !(BOOL.has(name) && form.elements.namedItem(name))) continue;
    out[key] = parse(d.getAll(name).map(String));
  }
  return out;
}

const eq = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const norm = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

type Backup = { at: number; changes: Changes; tried: Partial<Record<DraftKey, unknown[]>> };
export function readBackup(key: string, server: DraftValues): Backup | null {
  try {
    const b = JSON.parse(localStorage.getItem(key) ?? 'null') as Backup | null;
    if (!b || Date.now() - b.at > BACKUP_DAYS * 86_400_000) return null;
    const changes = Object.fromEntries(Object.entries(b.changes).filter(([k, c]) => k in server && !eq(server[k as DraftKey], norm(c.to)))) as Changes;
    return Object.keys(changes).length ? { ...b, changes } : null;
  } catch { return null; }
}

// 작품 목록의 "마지막 작업"이 읽는 구역: 3D 표시 설정만 고쳤으면 3D, 그 밖은 기본 정보 (사진 · 일지 · 전시 구성 · 3D 버전은 각자의 시각으로 안다)
const areaOf = (c: Changes) => (Object.keys(c).every((k) => k.startsWith('showcase.')) ? '3d' : 'editor');

async function post(id: string, changes: Changes, keepalive: boolean): Promise<Reply> {
  const res = await fetch('/api/rpc/work-draft/saveWorkDraft', {
    method: 'POST', credentials: 'same-origin', keepalive, signal: AbortSignal.timeout(REQUEST_MS),
    headers: { [RPC_HEADER]: '1', 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: encode([id, changes, areaOf(changes)]),
  });
  const env = decode<Envelope<Reply>>(await res.text());
  if (!('data' in env)) throw new Error('error' in env ? env.error : `HTTP ${res.status}`);
  return env.data;
}

export type SaveState = 'saved' | 'pending' | 'saving' | 'failed' | 'conflict';

export function useAutosave({ on, id, form, server, savedAt, backupKey, restored, onSaved }: {
  on: boolean; id: string; form: RefObject<HTMLFormElement | null>; server: DraftValues | null; savedAt: string; backupKey: string; restored: Backup | null;
  /** 밀린 것 없이 저장이 끝났을 때. applied = 방문자에게 바로 반영된 칸 */
  onSaved: (applied: DraftKey[]) => void;
}) {
  const [, setTick] = useState(0);
  const draw = useCallback(() => setTick((n) => n + 1), []);
  const s = useRef({
    acked: null as Values | null,                       // 마지막으로 저장한 폼 값 (다르면 저장할 것)
    from: { ...(server ?? {}) } as Values,              // 이 탭이 보고 있는 서버 값
    now: {} as Values,
    tried: {} as Partial<Record<DraftKey, unknown[]>>,  // 보냈지만 답을 못 받은 값
    blocked: {} as Partial<Record<DraftKey, { value: unknown; error: string }>>,
    conflict: null as { fields: Conflict[]; savedAt: string } | null,
    failed: false, fails: 0, solo: false, savedAt,
    timer: null as ReturnType<typeof setTimeout> | null,
    inflight: null as Promise<boolean> | null,
    applied: new Set<DraftKey>(),
  }).current;
  const cb = useRef(onSaved); cb.current = onSaved;

  const dirty = () => (s.acked ? (Object.keys(s.now) as DraftKey[]).filter((k) => !eq(s.now[k], s.acked![k])) : []);
  const sendable = () => dirty().filter((k) => !(s.blocked[k] && eq(s.blocked[k]!.value, s.now[k])) && !(k === 'title' && !String(s.now.title ?? '').trim()));
  // 지금 보낼 것. 충돌을 고르기 전에는 겹치지 않은 권한만 계속 보낸다 (좁히기는 바로 반영돼야 한다)
  const due = () => (s.conflict ? sendable().filter((k) => k.startsWith('permissions.') && !s.conflict!.fields.some((f) => f.key === k)) : sendable());

  const backup = () => {
    try {
      const keys = dirty();
      if (!keys.length) localStorage.removeItem(backupKey);
      else localStorage.setItem(backupKey, JSON.stringify({ at: Date.now(), changes: Object.fromEntries(keys.map((k) => [k, { from: s.from[k], to: s.now[k] }])), tried: s.tried }));
    } catch { /* 저장소가 막혀 있으면 새로고침 복구만 잃는다 */ }
  };

  const schedule = (ms: number) => { if (s.timer) clearTimeout(s.timer); s.timer = setTimeout(() => { s.timer = null; void once(); }, ms); };

  /** 한 번 보낸다. 더 보낼 것이 바로 있으면(충돌 흡수 · 한 칸씩) true */
  async function once(keepalive = false): Promise<boolean> {
    if (s.inflight) return s.inflight;
    if (!on) return false;
    let keys = due();
    if (!keys.length) { draw(); return false; }
    if (s.solo) keys = keys.slice(0, 1);
    const sent = Object.fromEntries(keys.map((k) => [k, s.now[k]])) as Values;
    const changes = Object.fromEntries(keys.map((k) => [k, { from: s.from[k], to: sent[k] }])) as Changes;
    for (const k of keys) s.tried[k] = [...(s.tried[k] ?? []).slice(-4), sent[k]];
    const run = (async () => {
      try {
        const r = await post(id, changes, keepalive);
        if ('ok' in r) {
          for (const k of keys) { s.acked![k] = sent[k]; s.from[k] = r.values[k]; delete s.tried[k]; delete s.blocked[k]; }
          for (const k of r.applied) s.applied.add(k);
          s.savedAt = r.savedAt; s.failed = false; s.fails = 0;
          backup();
          if (s.solo && due().length) return true;
          s.solo = false;
          if (due().length) schedule(STORY_AUTOSAVE_MS);
          else { const applied = [...s.applied]; s.applied.clear(); cb.current(applied); }
          return false;
        }
        if (r.code === 'CONFLICT' && r.fields) {
          const mine = r.fields.every((f) => (s.tried[f.key] ?? []).some((v) => eq(norm(v), f.theirs)));
          if (mine) { for (const f of r.fields) { s.from[f.key] = f.theirs; delete s.tried[f.key]; } return true; }
          const kept = s.conflict?.fields.filter((f) => !r.fields!.some((x) => x.key === f.key)) ?? [];
          s.conflict = { fields: [...kept, ...r.fields], savedAt: r.savedAt ?? s.savedAt }; s.failed = false;
          return false;
        }
        if (r.code === 'BAD_INPUT') {
          // 어느 칸인지 모르면 한 칸씩 다시 보낸다 — 거절된 칸만 남기고 나머지는 저장한다
          const key = r.field && r.field in sent ? r.field : keys.length === 1 ? keys[0]! : null;
          if (key) s.blocked[key] = { value: sent[key], error: r.error };
          else s.solo = true;
          const more = due().length > 0;
          if (!more) s.solo = false;
          return more;
        }
        s.failed = true; // 로그인이 풀렸거나 작품이 없다 — 다시 보내지 않는다 (다시 시도 · 사본으로 저장)
        return false;
      } catch {
        s.failed = true;
        const wait = RETRY_MS[s.fails++];
        if (wait) schedule(wait);
        return false;
      }
    })();
    s.inflight = run;
    draw();
    const more = await run;
    s.inflight = null;
    draw();
    return more ? once() : false;
  }

  /** 밀린 것을 지금 다 보낸다. 다 저장됐으면 true */
  const flush = async (): Promise<boolean> => {
    if (!on) return true;
    if (s.timer) { clearTimeout(s.timer); s.timer = null; }
    if (s.acked) s.now = { ...s.now, ...readFields(form.current) };
    for (let i = 0; i < 4; i++) {
      await s.inflight;
      if (!due().length) break;
      await once();
      if (s.failed) break;
    }
    return !dirty().length;
  };

  /** 입력이 있을 때마다 */
  const note = () => {
    if (!on || !s.acked) return;
    s.now = readFields(form.current);
    // 뒤늦게 그려진 칸은 처음 값으로 삼는다
    for (const k of Object.keys(s.now) as DraftKey[]) if (!(k in s.acked)) s.acked[k] = s.now[k];
    backup(); draw();
    if (sendable().length) schedule(STORY_AUTOSAVE_MS);
  };

  const hooks = useRef({ once, note, sendable }); hooks.current = { once, note, sendable };

  useEffect(() => {
    if (!on) return;
    s.now = readFields(form.current);
    s.acked = { ...s.now };
    if (restored) {
      for (const [k, c] of Object.entries(restored.changes) as [DraftKey, { from: unknown }][]) { s.acked[k] = server![k]; s.from[k] = c.from; }
      s.tried = { ...restored.tried };
      schedule(0);
    }
    backup(); // 이미 저장된 값이 남긴 것은 지운다 (뒤에 다른 곳에서 바뀌었을 때 낡은 값이 되살아나지 않게)
    draw();
    // 탭을 떠나거나 닫을 때는 기다리지 않고 보낸다 (keepalive)
    const leave = () => { if (document.visibilityState === 'hidden' && !s.failed && hooks.current.sendable().length) { if (s.timer) clearTimeout(s.timer); void hooks.current.once(true); } };
    const online = () => { s.fails = 0; void hooks.current.once(); };
    const hide = () => { if (hooks.current.sendable().length) void hooks.current.once(true); };
    document.addEventListener('visibilitychange', leave); addEventListener('pagehide', hide); addEventListener('online', online);
    return () => { document.removeEventListener('visibilitychange', leave); removeEventListener('pagehide', hide); removeEventListener('online', online); if (s.timer) clearTimeout(s.timer); };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps

  const keys = dirty();
  const errors = Object.fromEntries(keys.flatMap((k) => {
    if (k === 'title' && !String(s.now.title ?? '').trim()) return [[k, 'Give your project a title.']];
    const b = s.blocked[k];
    return b && eq(b.value, s.now[k]) ? [[k, b.error]] : [];
  })) as Partial<Record<DraftKey, string>>;
  const state: SaveState = s.conflict ? 'conflict' : s.failed || Object.keys(errors).length ? 'failed' : s.inflight ? 'saving' : keys.length ? 'pending' : 'saved';

  return {
    state, dirty: keys, errors, conflict: s.conflict, savedAt: s.savedAt, note, flush,
    /** 이 탭의 지금 값 (사본 · 비교 창) */
    mine: () => ({ ...s.now }),
    retry: () => { s.failed = false; s.fails = 0; s.blocked = {}; draw(); void once(); },
    /** 충돌: 내 내용으로 저장 — 서버의 지금 값을 from으로 삼아 다시 보낸다 (그 사이 또 바뀌면 다시 충돌) */
    keepMine: () => { for (const f of s.conflict?.fields ?? []) s.from[f.key] = f.theirs; s.conflict = null; draw(); void once(); },
    /** 충돌: 최신 내용 불러오기 — 겹친 칸의 내 값만 버리고(다른 칸은 남겨) 화면을 다시 연다 */
    takeTheirs: () => {
      for (const f of s.conflict?.fields ?? []) { delete s.now[f.key]; delete s.tried[f.key]; }
      backup(); s.acked = null; s.conflict = null; draw();
    },
    /** 사본으로 옮긴 뒤: 이 작품의 밀린 값은 버린다 */
    forget: () => { if (s.timer) clearTimeout(s.timer); s.acked = null; s.conflict = null; s.failed = false; try { localStorage.removeItem(backupKey); } catch { /* 없음 */ } draw(); },
  };
}
export type Autosave = ReturnType<typeof useAutosave>;
