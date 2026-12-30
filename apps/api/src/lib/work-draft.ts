// 작업실 공개본 분리 (CREATOR_SPACE_ENABLED): 초안(project_drafts) 읽기 · 키별 CAS 저장 · 접기 · 버전 고르기 · 사본. 규칙의 순수 부분은 lib/work-draft-rules
//  - 게시 중이 아닌 작품은 projects에 바로 쓴다. 게시 중이면 초안에 두고, 좁히는 권한만 바로 쓴다
//  - 부르는 쪽이 플래그를 본다. 여기의 함수는 늘 주인 조건을 다시 건다
import { and, eq, sql } from 'drizzle-orm';
import { DEFAULT_PERMISSIONS, projectDrafts, projectMedia, projects, revisions } from '@lefa/db';
import { setCurrentRevision } from '@lefa/pipeline/revisions';
import { isUuid } from './analytics-events';
import { contentError } from './content-filter';
import { CREATOR_SPACE_LIMITS, PRODUCTION_METHODS, WORK_TOPICS } from './creator-space-config';
import { db } from './db';
import { licenseOf } from './licenses';
import { audit } from './moderation';
import { uniqueSlug } from './projects';
import { flatten, isDraftKey, overlay, planSave, rememberViewModel, same, toColumns, type Conflict, type DraftKey, type DraftPatch, type DraftValues } from './work-draft-rules';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = Tx | typeof db;
export type Project = typeof projects.$inferSelect;
export type WorkError = { error: string; code: 'NOT_FOUND' | 'BAD_INPUT' | 'CONFLICT'; field?: DraftKey };
export type SaveResult =
  | { ok: true; savedAt: string; values: DraftValues; changed: DraftKey[]; applied: DraftKey[] }
  | (WorkError & { fields?: Conflict[]; savedAt?: string });
const NOT_FOUND = { error: 'Project not found.', code: 'NOT_FOUND' } as const;
const BAD = { error: 'Reload the page and try again.', code: 'BAD_INPUT' } as const;

export const tagsOf = (t: string) => [...new Set(t.split(/[,\s#]+/).map((x) => x.toLowerCase().replace(/[^a-z0-9-]/g, '')).filter(Boolean))].slice(0, 12);

/** 칸 하나의 검증 · 다듬기 — updateProject의 규칙 그대로 */
function cleanValue(key: DraftKey, v: unknown, now: unknown): { value: unknown } | { error: string } {
  const text = (n: number) => String(v ?? '').trim().slice(0, n);
  const oneOf = (list: readonly unknown[]) => (list.includes(v) ? { value: v } : { error: BAD.error });
  switch (key) {
    case 'title': return text(120) ? { value: text(120) } : { error: 'Give your project a title.' };
    case 'description': return { value: text(10_000) };
    case 'category': return { value: text(40) };
    case 'tags': return { value: tagsOf(Array.isArray(v) ? v.join(' ') : text(10_000)) };
    case 'kind': return oneOf(['showcase', 'buildable']);
    case 'productionMethod': return !v ? { value: null } : PRODUCTION_METHODS.some(([k]) => k === v) ? { value: v } : { error: 'Choose Physical, Digital or Mixed.' };
    case 'topics': {
      const picked = (Array.isArray(v) ? v : text(1000).split(',')).filter(Boolean);
      return picked.some((x) => !WORK_TOPICS.some(([k]) => k === x)) ? { error: 'Choose topics from the list.' } : { value: WORK_TOPICS.map(([k]) => k).filter((k) => picked.includes(k)) };
    }
    case 'designDiffNote': return { value: text(CREATOR_SPACE_LIMITS.work.designDiffNote) };
    case 'designReference': return { value: v === true };
    case 'currentRevisionId': return isUuid(v) ? { value: v } : { error: BAD.error };
    case 'showcase.autoRotate': return v === null ? { value: null } : { value: v === true };
    case 'showcase.speed': return oneOf([null, 'slow', 'medium', 'fast']);
    case 'showcase.background': return oneOf([null, 'studio_light', 'studio_dark', 'transparent']);
    case 'showcase.edges': return [null, 'off', 'thin', 'bold'].includes(v as string | null) ? { value: v } : { error: 'Choose Off, Thin or Bold for edges.' };
    case 'permissions.viewModel': case 'permissions.viewParts': return oneOf(['everyone', 'followers', 'nobody']);
    case 'permissions.sourceFile': return oneOf(['everyone', 'not_shared']);
    case 'permissions.license': return { value: licenseOf(v, now as string) };
    default: return { value: v === true };
  }
}

export async function readDraft(x: Exec, projectId: string) {
  const [d] = await x.select().from(projectDrafts).where(eq(projectDrafts.projectId, projectId));
  return d ?? null;
}

/** 주인의 작품 줄. lock이면 tx 끝까지 잠근다 */
export async function ownRow(x: Exec, userId: string, projectId: string, lock = false): Promise<Project | null> {
  const q = x.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerId, userId)));
  const [p] = lock ? await q.for('update') : await q;
  return p ?? null;
}

async function writeDraft(x: Exec, projectId: string, patch: DraftPatch, base: DraftPatch, editArea: string, updatedAt = new Date()) {
  if (!Object.keys(patch).length) { await x.delete(projectDrafts).where(eq(projectDrafts.projectId, projectId)); return; }
  const set = { patch, base, editArea, updatedAt };
  await x.insert(projectDrafts).values({ projectId, ...set }).onConflictDoUpdate({ target: projectDrafts.projectId, set });
}
export const clearDraft = (projectId: string, x: Exec = db) => x.delete(projectDrafts).where(eq(projectDrafts.projectId, projectId));

/** 주인 화면이 읽는 것: 유효 값 · 공개값과 다른 칸 · 마지막 저장. 권한 확인은 부르는 쪽이 */
export async function workDraft(row: Project, x: Exec = db) {
  const d = await readDraft(x, row.id);
  const live = flatten(row);
  const o = overlay(live, d?.patch ?? {}, d?.base ?? {});
  return { live, values: o.values, changed: o.changed, editArea: d?.editArea ?? '', savedAt: (d?.updatedAt ?? row.updatedAt).toISOString() };
}

/** 유효 값을 projects 모양에 덧씌운 것 (검증 · 조건 확인 · 편집 화면) */
export const effectiveRow = (row: Project, values: DraftValues, changed: readonly DraftKey[]): Project =>
  ({ ...row, ...toColumns(row, Object.fromEntries(changed.map((k) => [k, values[k]]))) });

/**
 * 자동 저장 (키마다 {from, to}). 한 tx에서 작품 줄을 잠그고 검증 → CAS → 쓰기. 충돌이 하나라도 있으면 아무것도 쓰지 않는다.
 * 돌려주는 values가 다음 요청의 from이다
 */
export async function saveWork(userId: string, projectId: unknown, changes: unknown, area: unknown = ''): Promise<SaveResult> {
  if (!isUuid(projectId)) return NOT_FOUND;
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return BAD;
  const editArea = typeof area === 'string' ? area.slice(0, 20) : '';
  const r = await db.transaction(async (tx): Promise<SaveResult & { switch?: boolean }> => {
    const row = await ownRow(tx, userId, projectId, true);
    if (!row) return NOT_FOUND;
    const d = await readDraft(tx, projectId);
    const live = flatten(row);
    const now = overlay(live, d?.patch ?? {}, d?.base ?? {});
    const cleaned: Record<string, { from: unknown; to: unknown }> = {};
    const rude: (string | null)[] = [];
    for (const [k, c] of Object.entries(changes as Record<string, { from?: unknown; to?: unknown } | null>)) {
      if (!isDraftKey(k) || !c || typeof c !== 'object') return BAD;
      const to = cleanValue(k, c.to, now.values[k]);
      if ('error' in to) return { error: to.error, code: 'BAD_INPUT', field: k };
      // from도 같은 규칙으로 다듬는다 (방금 보낸 "abc "가 "abc"로 저장됐어도 충돌이 아니게)
      const from = same(c.from, now.values[k]) ? null : cleanValue(k, c.from, now.values[k]);
      cleaned[k] = { from: from && 'value' in from ? from.value : c.from, to: to.value };
      // 부적절한 말: 고친 칸만 본다
      if (!same(to.value, now.values[k]) && ['title', 'description', 'category', 'tags', 'designDiffNote'].includes(k)) rude.push(Array.isArray(to.value) ? to.value.join(' ') : to.value as string);
    }
    const bad = contentError(...rude);
    if (bad) return { error: bad, code: 'BAD_INPUT' };
    const rev = cleaned.currentRevisionId?.to as string | undefined;
    if (rev && !(await tx.select({ id: revisions.id }).from(revisions).where(and(eq(revisions.id, rev), eq(revisions.projectId, projectId))))[0]) return { ...BAD, field: 'currentRevisionId' };

    const plan = planSave(live, d?.patch ?? {}, d?.base ?? {}, cleaned, row.status === 'published');
    const before = (d?.updatedAt ?? row.updatedAt).toISOString();
    if (!plan.ok) return { error: 'This work was changed somewhere else.', code: 'CONFLICT', fields: plan.conflicts, savedAt: before };
    const at = new Date();
    const applied = Object.keys(plan.live) as DraftKey[];
    const wrote = applied.length > 0 || !same(plan.patch, d?.patch ?? {});
    const set: Record<string, unknown> = toColumns(row, plan.live);
    // 3D 보기를 끄면 켤 때 돌려놓을 값을 남긴다 (초안에만 있던 '팔로워만'도)
    if (cleaned['permissions.viewModel']?.to === 'nobody' && now.values['permissions.viewModel'] !== 'nobody') {
      set.permissions = rememberViewModel((set.permissions ?? row.permissions ?? {}) as object, now.values['permissions.viewModel'], live['permissions.viewModel']);
    }
    if (Object.keys(set).length) await tx.update(projects).set({ ...set, updatedAt: at }).where(eq(projects.id, projectId));
    if (wrote) await writeDraft(tx, projectId, plan.patch, plan.base, editArea, at);
    const after = overlay({ ...live, ...plan.live }, plan.patch, plan.base);
    return { ok: true, savedAt: wrote ? at.toISOString() : before, values: after.values, changed: after.changed, applied, switch: row.status !== 'published' && 'currentRevisionId' in plan.patch };
  });
  if ('ok' in r) {
    if (r.switch) await switchRevision(userId, projectId);
    delete r.switch;
  }
  return r;
}

/**
 * 초안의 글 · 설정을 projects에 옮긴다 (게시 · 게시 해제의 tx 안). 3D 버전은 여기서 바꾸지 않고 초안에 남긴다 — tx 뒤에 switchRevision.
 * before = 바뀐 칸의 이전 공개값 (감사 기록)
 */
export async function applyDraft(tx: Tx, userId: string, projectId: string): Promise<{ changed: DraftKey[]; before: DraftPatch }> {
  const row = await ownRow(tx, userId, projectId, true);
  const d = row && await readDraft(tx, projectId);
  if (!row || !d) return { changed: [], before: {} };
  const live = flatten(row);
  const o = overlay(live, d.patch, d.base);
  const changed = o.changed.filter((k) => k !== 'currentRevisionId');
  if (changed.length) await tx.update(projects).set({ ...toColumns(row, Object.fromEntries(changed.map((k) => [k, o.values[k]]))), updatedAt: new Date() }).where(eq(projects.id, projectId));
  const pending = o.changed.includes('currentRevisionId');
  await writeDraft(tx, projectId, pending ? { currentRevisionId: o.patch.currentRevisionId } : {}, pending ? { currentRevisionId: o.base.currentRevisionId } : {}, d.editArea);
  return { changed, before: Object.fromEntries(changed.map((k) => [k, live[k]])) };
}

export type RevisionSwitch = 'none' | 'switched' | 'waiting';
/** 초안에 남은 3D 버전을 현재 버전으로 (tx 밖 — 알림 · 핀 이동). 변환 중이거나 실패하면 그 키만 초안에 남는다 (waiting) */
export async function switchRevision(userId: string, projectId: string): Promise<RevisionSwitch> {
  const row = await ownRow(db, userId, projectId);
  const d = row && await readDraft(db, projectId);
  if (!row || !d) return 'none';
  const o = overlay(flatten(row), d.patch, d.base);
  if (!o.changed.includes('currentRevisionId')) return 'none';
  const id = o.values.currentRevisionId as string;
  const [rv] = await db.select({ number: revisions.number, status: revisions.status }).from(revisions).where(and(eq(revisions.id, id), eq(revisions.projectId, projectId)));
  if (!rv) { await dropDraftRevision(projectId, id); return 'none'; }
  if (rv.status !== 'ready') return 'waiting';
  try {
    await setCurrentRevision(db, projectId, id);
  } catch (e) {
    console.error('[work-draft] could not switch the current version', projectId, e);
    return 'waiting';
  }
  await audit(userId, 'revision.publish', 'project', projectId, { version: rv.number, via: 'studio' });
  await dropDraftRevision(projectId, id);
  return 'switched';
}

/** 게시 중 작품에서 "현재 버전으로" 고르기: 초안에만. 지금 현재 버전을 고르면 초안 키를 지운다 */
export async function stageRevision(userId: string, projectId: string, revisionId: string) {
  await db.transaction(async (tx) => {
    const row = await ownRow(tx, userId, projectId, true);
    if (!row) return;
    const d = await readDraft(tx, projectId);
    const o = overlay(flatten(row), d?.patch ?? {}, d?.base ?? {});
    const patch: DraftPatch = { ...o.patch }; const base: DraftPatch = { ...o.base };
    if (row.currentRevisionId === revisionId) { delete patch.currentRevisionId; delete base.currentRevisionId; }
    else { patch.currentRevisionId = revisionId; base.currentRevisionId = row.currentRevisionId; }
    await writeDraft(tx, projectId, patch, base, '3d');
  });
}

/** 버전을 취소 · 삭제했을 때: 초안이 그 버전을 가리키면 뺀다 */
export async function dropDraftRevision(projectId: string, revisionId: string) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from projects where id = ${projectId} for update`); // 자동 저장과 같은 잠금 — 사이에 쓴 칸을 덮지 않게
    const d = await readDraft(tx, projectId);
    if (!d || d.patch.currentRevisionId !== revisionId) return;
    const { currentRevisionId: _a, ...patch } = d.patch; const { currentRevisionId: _b, ...base } = d.base;
    await writeDraft(tx, projectId, patch, base, d.editArea);
  });
}

/**
 * "사본으로 저장": 새 초안에 유효 글 · 설정(권한은 기본값) · 갤러리 참조 · 표지. 모델 · 일지 · 스토리 · 링크는 복사하지 않는다.
 * changes의 to는 저장하지 못한 화면의 값 (있으면 그것을 쓴다)
 */
export async function copyWork(userId: string, projectId: unknown, changes: unknown = {}): Promise<{ ok: true; id: string } | WorkError> {
  if (!isUuid(projectId)) return NOT_FOUND;
  const row = await ownRow(db, userId, projectId);
  if (!row || row.origin) return NOT_FOUND;
  const { values } = await workDraft(row);
  const v: DraftValues = { ...values };
  for (const [k, c] of Object.entries((changes ?? {}) as Record<string, { to?: unknown }>)) {
    if (!isDraftKey(k) || k.startsWith('permissions.') || k === 'currentRevisionId') continue;
    const to = cleanValue(k, c?.to, v[k]);
    if ('value' in to) v[k] = to.value;
  }
  const bad = contentError(v.title as string, v.description as string, v.category as string, (v.tags as string[]).join(' '), v.designDiffNote as string);
  if (bad) return { error: bad, code: 'BAD_INPUT' };
  const columns = toColumns({ ...row, showcase: {} }, Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('permissions.') && k !== 'currentRevisionId'))) as Partial<typeof projects.$inferInsert>;
  const slug = await uniqueSlug(userId, v.title as string);
  const id = await db.transaction(async (tx) => {
    const [p] = await tx.insert(projects).values({ showcase: {}, ...columns, ownerId: userId, slug, title: v.title as string, permissions: DEFAULT_PERMISSIONS, coverMediaId: row.coverMediaId }).returning({ id: projects.id });
    await tx.execute(sql`insert into ${projectMedia} (project_id, media_id, position) select ${p!.id}, media_id, position from ${projectMedia} where project_id = ${projectId}`);
    return p!.id;
  });
  return { ok: true, id };
}
