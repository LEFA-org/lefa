// 작업실 공개본 분리의 순수 부분 (화면도 쓴다). projects = 공개본, 게시 중 작품에서 고친 글 · 설정은 project_drafts.patch에 덧씌운다.
// 키는 평평하다. base[키] = 그 키를 처음 고칠 때의 공개값 — 공개값이 그사이 바뀌었으면(플래그를 끈 동안의 수정 · Litor 제목) 그 초안 키는 낡아서 버린다.
// 편집 화면 · 미리보기 · 게시가 같은 overlay()를 쓴다. DB 쓰기는 lib/work-draft, 게시는 lib/work-publish

export const TEXT_KEYS = ['title', 'description', 'category', 'tags', 'kind', 'productionMethod', 'topics', 'designDiffNote', 'designReference'] as const;
export const SHOWCASE_KEYS = ['showcase.autoRotate', 'showcase.speed', 'showcase.background', 'showcase.edges'] as const;
export const PERMISSION_KEYS = ['permissions.viewModel', 'permissions.viewParts', 'permissions.sourceFile', 'permissions.allowDownloads', 'permissions.allowComments', 'permissions.allow3dComments', 'permissions.allowBuilds', 'permissions.license'] as const;
export const DRAFT_KEYS = [...TEXT_KEYS, 'currentRevisionId', ...SHOWCASE_KEYS, ...PERMISSION_KEYS] as const;
export type DraftKey = (typeof DRAFT_KEYS)[number];
export type DraftValues = Record<DraftKey, unknown>;
export type DraftPatch = Partial<DraftValues>;
export type Changes = Partial<Record<DraftKey, { from: unknown; to: unknown }>>;
export type Conflict = { key: DraftKey; mine: unknown; theirs: unknown };

/** projects 줄에서 초안이 덧씌우는 칸들 */
export type DraftRow = {
  title: string; description: string; category: string; tags: string[]; kind: string; productionMethod: string | null; topics: string[];
  designDiffNote: string; designReference: boolean; currentRevisionId: string | null; showcase: object | null; permissions: object | null;
};

export const isDraftKey = (k: string): k is DraftKey => (DRAFT_KEYS as readonly string[]).includes(k);
export const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const PERMISSION_UNSET: Record<string, unknown> = { viewModel: 'everyone', viewParts: 'everyone', sourceFile: 'not_shared', allowDownloads: false, allowComments: true, allow3dComments: true, allowBuilds: true, license: 'All rights reserved' };

/** 3D 보기를 끌 때: 팔로워만이던 작품이면 그것을 남긴다 (viewModelBefore). before = 끄기 직전의 유효 값 · 공개 값 */
export function rememberViewModel(permissions: object, ...before: unknown[]): object {
  const { viewModelBefore: _old, ...rest } = permissions as Record<string, unknown>;
  return before.includes('followers') ? { ...rest, viewModelBefore: 'followers' } : rest;
}

export function flatten(row: DraftRow): DraftValues {
  const showcase = (row.showcase ?? {}) as Record<string, unknown>; const permissions = (row.permissions ?? {}) as Record<string, unknown>;
  return Object.fromEntries(DRAFT_KEYS.map((k) => {
    const [group, name] = k.split('.');
    if (group === 'showcase') return [k, showcase[name!] ?? null];
    if (group === 'permissions') return [k, permissions[name!] ?? PERMISSION_UNSET[name!]];
    return [k, (row as unknown as Record<string, unknown>)[k] ?? null];
  })) as DraftValues;
}

/** 평평한 값을 projects의 열로 (showcase · permissions는 지금 것에 합친다. null인 showcase 칸은 지운다) */
export function toColumns(row: DraftRow, values: DraftPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) {
    const [group, name] = k.split('.');
    if (!name) { out[k] = v; continue; }
    const whole = (out[group!] ?? { ...((row as unknown as Record<string, object | null>)[group!] ?? {}) }) as Record<string, unknown>;
    if (v === null) delete whole[name]; else whole[name] = v;
    out[group!] = whole;
  }
  return out;
}

export type Overlay = { values: DraftValues; changed: DraftKey[]; patch: DraftPatch; base: DraftPatch };
/** 유효 값: base가 지금 공개값과 같은 키만 patch를 쓴다. 낡았거나 공개값과 같아진 키는 patch · base에서 빠진다 */
export function overlay(live: DraftValues, patch: Record<string, unknown>, base: Record<string, unknown>): Overlay {
  const values = { ...live }; const kept: DraftPatch = {}; const from: DraftPatch = {}; const changed: DraftKey[] = [];
  for (const k of DRAFT_KEYS) {
    if (!(k in patch) || !same(base[k], live[k]) || same(patch[k], live[k])) continue;
    values[k] = kept[k] = patch[k]; from[k] = base[k]; changed.push(k);
  }
  return { values, changed, patch: kept, base: from };
}

const RANK: Partial<Record<DraftKey, readonly unknown[]>> = {
  'permissions.viewModel': ['nobody', 'followers', 'everyone'], 'permissions.viewParts': ['nobody', 'followers', 'everyone'], 'permissions.sourceFile': ['not_shared', 'everyone'],
  'permissions.allowDownloads': [false, true], 'permissions.allowComments': [false, true], 'permissions.allow3dComments': [false, true], 'permissions.allowBuilds': [false, true],
};
/** 공개본보다 좁히는 권한인지 — 좁히는 것은 게시를 기다리지 않고 바로 적용한다 */
export function narrower(key: DraftKey, live: unknown, next: unknown): boolean {
  const order = RANK[key];
  return !!order && order.indexOf(next) >= 0 && order.indexOf(next) < order.indexOf(live);
}

export type SavePlan = { ok: false; conflicts: Conflict[] } | { ok: true; live: DraftPatch; patch: DraftPatch; base: DraftPatch };
/**
 * 키별 CAS: 유효값 == to면 통과(다시 보낸 요청도 성공), 유효값 != from이면 충돌 — 하나라도 있으면 아무것도 쓰지 않는다.
 * staged(게시 중): 공개값은 그대로 두고 patch에. 좁히는 권한만 live로. staged가 아니면 전부 live로 (남아 있던 초안도 접는다).
 * currentRevisionId는 어느 쪽이든 live에 직접 쓰지 않는다 (setCurrentRevision이 알림 · 핀을 옮긴다)
 */
export function planSave(live: DraftValues, patch: Record<string, unknown>, base: Record<string, unknown>, changes: Record<string, { from: unknown; to: unknown }>, staged: boolean): SavePlan {
  const now = overlay(live, patch, base);
  const asked = DRAFT_KEYS.filter((k) => changes[k]);
  const conflicts = asked.filter((k) => !same(now.values[k], changes[k]!.to) && !same(now.values[k], changes[k]!.from))
    .map((key) => ({ key, mine: changes[key]!.to, theirs: now.values[key] }));
  if (conflicts.length) return { ok: false, conflicts };
  const out = { ok: true as const, live: {} as DraftPatch, patch: { ...now.patch }, base: { ...now.base } };
  const drop = (k: DraftKey) => { delete out.patch[k]; delete out.base[k]; };
  const hold = (k: DraftKey, v: unknown) => { if (same(v, live[k])) drop(k); else { out.patch[k] = v; out.base[k] = live[k]; } };
  for (const k of asked) {
    const to = changes[k]!.to;
    if (same(now.values[k], to)) continue;
    if (staged && narrower(k, live[k], to)) { out.live[k] = to; drop(k); } else hold(k, to);
  }
  if (!staged) for (const k of DRAFT_KEYS) if (k !== 'currentRevisionId' && k in out.patch) { out.live[k] = out.patch[k]; drop(k); }
  return out;
}

export type WorkChange =
  | { kind: 'text'; key: (typeof TEXT_KEYS)[number] }
  | { kind: 'cover' | 'photos' | 'pdf' | 'version' | 'display' | 'permissions' }
  | { kind: 'story'; isNew: boolean };
/** "바뀐 것 N개": 글 칸마다 1, 표지 · 사진 · PDF · 전시 구성 · 3D 버전 · 3D 전시 설정 · 권한은 묶음마다 1. story: new = 공개본이 없는 전시 구성 */
export function workChanges(x: { changed: readonly DraftKey[]; media: { cover: boolean; photos: boolean; pdf: boolean }; story: 'none' | 'changed' | 'new' }): WorkChange[] {
  const has = (keys: readonly string[]) => x.changed.some((k) => keys.includes(k));
  return [
    ...TEXT_KEYS.filter((k) => x.changed.includes(k)).map((key) => ({ kind: 'text' as const, key })),
    ...(x.media.cover ? [{ kind: 'cover' as const }] : []), ...(x.media.photos ? [{ kind: 'photos' as const }] : []), ...(x.media.pdf ? [{ kind: 'pdf' as const }] : []),
    ...(x.story === 'none' ? [] : [{ kind: 'story' as const, isNew: x.story === 'new' }]),
    ...(x.changed.includes('currentRevisionId') ? [{ kind: 'version' as const }] : []),
    ...(has(SHOWCASE_KEYS) ? [{ kind: 'display' as const }] : []), ...(has(PERMISSION_KEYS) ? [{ kind: 'permissions' as const }] : []),
  ];
}
