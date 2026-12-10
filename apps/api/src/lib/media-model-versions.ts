// 모델 버전 바꾸기 (ML-119 · PRD 2 "원본 버전 교체(명시 확인)"): 작품에서 만든 프로젝트가 그 작품의 다른 준비된 버전으로 바꾼다 — 장면은 그대로.
// 규칙
//  - 주인만 (남의 것 · 없는 것은 null · NOT_FOUND). 연결한 작품의 버전만 — 고정한 버전도 그 작품의 것이어야 한다 (다른 작품으로 건너가지 않는다)
//  - Media Lab에서 올린 모델(숨은 작품)과 샘플 모델은 바꾸지 않는다 (eligible: false — 화면은 아무것도 보이지 않는다)
//  - 바꾸기 = 새 버전의 모델 파일 행(없으면 만들고, 이미 있으면 다시 쓴다)을 맨 앞으로 + 프로젝트가 고정한 버전 + 장면 그래프(media-scene swapModel: 자산 id를 바꿔 끼우고
//    없어진 부품을 가리키는 것을 뺀다)를 한 트랜잭션에. 장면은 보통 저장 길(saveProjectSnapshot — 검증 · 기대한 revision · revision + 1)로 쓴다
//  - 예전 버전의 파일 행은 남겨 둔다: "Undo"가 그 행과 바꾸기 전 장면 그대로 돌아간다 (restore)
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { parsePackageFile } from '@lefa/model-package';
import { isUuid } from './analytics-events';
import { db } from './db';
import { loadProjectSnapshot, saveProjectSnapshot } from './media-project-save';
import type { ProjectError, ProjectResult } from './media-projects';
import { swapModel, validateSnapshot, withSilhouette, type Bounds, type ProjectSnapshot, type SwapModel, type SwapReport } from './media-scene';
import { storagePath } from './storage';
import { MEDIA_LAB_ORIGIN } from './visibility';

type Exec = Pick<typeof db, 'execute'>;
type Row = Record<string, unknown>;
const NOT_FOUND: ProjectError = { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
const READY = sql`(rv.status = 'ready' and rv.package_key is not null and coalesce((rv.capabilities->>'view3d')::boolean, true))`;

/** 바꿀 수 없는 까닭: 모델이 없다 · 샘플 · Media Lab에서 올린 모델 · 연결한 작품이 없다 · 고정한 버전이 연결한 작품의 것이 아니다 */
export type SwitchBlock = 'no-model' | 'sample' | 'upload' | 'no-work' | 'other-work';
export type VersionChoice = { revisionId: string; number: number; label: string; createdAt: string; parts: number | null; pinned: boolean; workCurrent: boolean };
export type ModelVersions =
  | { eligible: true; projectId: string; revision: number; work: { id: string; title: string }; pinned: { revisionId: string | null; number: number | null }; versions: VersionChoice[] }
  | { eligible: false; projectId: string; reason: SwitchBlock };

type Pin = { revision: number; workId: string | null; workTitle: string | null; assetId: string | null; revisionId: string | null; number: number | null; revWork: string | null; origin: string | null; sample: boolean; from: string | null; source: string };

/** 프로젝트 · 맨 앞 모델 파일 행 · 그 버전의 작품 (주인 것만). lock이면 프로젝트 행을 잠근다 */
async function pinOf(userId: string, id: string, x: Exec, lock = false): Promise<Pin | null> {
  const [p] = await x.execute(sql`select mp.revision, mp.work_id, mp.source_kind from media_projects mp where mp.id = ${id} and mp.owner_id = ${userId} ${lock ? sql`for update` : sql``}`) as unknown as Row[];
  if (!p) return null;
  const [m] = await x.execute(sql`select a.id, a.revision_id, coalesce((a.meta->>'sample')::boolean, false) as sample, a.meta->>'from' as origin_from, rv.number, rv.project_id as rev_work, w.origin, w.title as work_title
    from media_project_assets a left join revisions rv on rv.id = a.revision_id left join projects w on w.id = rv.project_id
    where a.project_id = ${id} and a.kind = 'model' order by a.position limit 1`) as unknown as Row[];
  const [w] = p.work_id ? await x.execute(sql`select title from projects where id = ${p.work_id} and owner_id = ${userId}`) as unknown as Row[] : [];
  return {
    revision: p.revision as number, workId: w ? (p.work_id as string) : null, workTitle: (w?.title as string | undefined) ?? null, source: p.source_kind as string,
    assetId: (m?.id as string | undefined) ?? null, revisionId: (m?.revision_id as string | null | undefined) ?? null, number: (m?.number as number | null | undefined) ?? null,
    revWork: (m?.rev_work as string | null | undefined) ?? null, origin: (m?.origin as string | null | undefined) ?? null, sample: !!m?.sample, from: (m?.origin_from as string | null | undefined) ?? null,
  };
}

function blockOf(p: Pin): SwitchBlock | null {
  if (!p.assetId) return 'no-model';
  if (p.sample || p.source === 'sample') return 'sample';
  if (p.from === 'upload' || p.origin === MEDIA_LAB_ORIGIN) return 'upload';
  if (!p.workId) return 'no-work';
  // 고정한 버전이 지워졌으면(revision_id null) 연결한 작품의 버전으로 고칠 수 있다
  if (p.revisionId && p.revWork !== p.workId) return 'other-work';
  return null;
}

/** 연결한 작품의 준비된 버전 (새 것부터) */
async function readyVersions(workId: string, x: Exec): Promise<Row[]> {
  return await x.execute(sql`select rv.id, rv.number, rv.label, rv.created_at, rv.part_count, (rv.id = w.current_revision_id) as work_current
    from revisions rv join projects w on w.id = rv.project_id where rv.project_id = ${workId} and ${READY} order by rv.number desc limit 100`) as unknown as Row[];
}

/** 바꿀 수 있는지와 고를 수 있는 버전. 주인 것이 아니면 null */
export async function modelVersions(userId: string, projectId: unknown, x: Exec = db): Promise<ModelVersions | null> {
  if (!isUuid(projectId)) return null;
  const p = await pinOf(userId, projectId, x);
  if (!p) return null;
  const block = blockOf(p);
  if (block) return { eligible: false, projectId, reason: block };
  const rows = await readyVersions(p.workId!, x);
  return {
    eligible: true, projectId, revision: p.revision, work: { id: p.workId!, title: p.workTitle ?? '' }, pinned: { revisionId: p.revisionId, number: p.number },
    versions: rows.map((r) => ({ revisionId: r.id as string, number: r.number as number, label: (r.label as string) ?? '', createdAt: new Date(r.created_at as string).toISOString(),
      parts: (r.part_count as number | null) ?? null, pinned: r.id === p.revisionId, workCurrent: !!r.work_current })),
  };
}

/** 버전 패키지의 부품(id · 단계 · 서브모델)과 상자. 못 읽으면 null */
export async function swapModelOf(revisionId: string | null, x: Exec = db): Promise<SwapModel | null> {
  if (!revisionId) return null;
  const [r] = await x.execute(sql`select package_key from revisions rv where rv.id = ${revisionId} and ${READY}`) as unknown as { package_key: string }[];
  if (!r) return null;
  try {
    const dir = storagePath(r.package_key);
    const [parts, manifest] = await Promise.all([
      readFile(join(dir, 'parts.json'), 'utf8').then((t) => parsePackageFile('parts', JSON.parse(t))),
      readFile(join(dir, 'manifest.json'), 'utf8').then((t) => JSON.parse(t) as { model?: { bounds?: Bounds } }).catch(() => null),
    ]);
    // 윤곽(hull)까지: 편집기의 점검 · 글자-모델 겹침이 화면에 그려지는 구도와 같은 점들로 본다 (웹 lib/media/model과 같은 함수)
    const bounds = manifest?.model?.bounds ?? null;
    return { bounds: bounds && withSilhouette(bounds, parts.instances), instances: parts.instances.map((i) => ({ id: i.id, step: i.step ?? null, submodel: i.submodel ?? null })) };
  } catch { return null; }
}

export type SwitchPlan = { report: SwapReport; from: { number: number | null }; to: { revisionId: string; number: number } };
type Planned = { pin: Pin; to: Row; plan: SwitchPlan; snapshot: ProjectSnapshot; targetAssetId: string | null };

/** 바꾸기 전 확인과 실제 바꾸기가 같이 쓰는 계산. targetAssetId = 그 버전의 파일 행이 이미 있으면 그 id */
async function plan(userId: string, projectId: string, revisionId: unknown, x: Exec, lock: boolean): Promise<Planned | ProjectError> {
  const pin = await pinOf(userId, projectId, x, lock);
  if (!pin) return NOT_FOUND;
  const block = blockOf(pin);
  if (block) return { error: 'This project’s model can’t be switched to another version.', code: 'BAD_INPUT' };
  if (!isUuid(revisionId)) return { error: 'Choose a version of the linked work.', code: 'BAD_INPUT' };
  const [to] = await x.execute(sql`select rv.id, rv.number from revisions rv where rv.id = ${revisionId} and rv.project_id = ${pin.workId} and ${READY}`) as unknown as Row[];
  if (!to) return { error: 'Choose a ready version of the linked work.', code: 'NOT_FOUND' };
  if (to.id === pin.revisionId) return { error: 'This project already uses that version.', code: 'BAD_INPUT' };
  const toModel = await swapModelOf(to.id as string, x);
  if (!toModel) return { error: 'That version’s 3D model couldn’t be read. Try another version.', code: 'BAD_INPUT' };
  const fromModel = await swapModelOf(pin.revisionId, x);
  const loaded = await loadProjectSnapshot(userId, projectId, x);
  if (!loaded) return NOT_FOUND;
  const [existing] = await x.execute(sql`select id from media_project_assets where project_id = ${projectId} and kind = 'model' and revision_id = ${to.id} limit 1`) as unknown as { id: string }[];
  // 새 파일 행 id를 아직 모를 때는 자리표로 계산한다 (확인 화면) — 바꿀 때 진짜 id로 다시 계산한다
  const targetAssetId = existing?.id ?? null;
  const swapped = swapModel(loaded.snapshot, pin.assetId!, targetAssetId ?? '\u0000new-model', fromModel, toModel);
  return { pin, to, targetAssetId, snapshot: loaded.snapshot, plan: { report: swapped.report, from: { number: pin.number }, to: { revisionId: to.id as string, number: to.number as number } } };
}

/** 바꾸기 전 확인 화면: 무엇이 빠지고 무엇을 다시 봐야 하는지 (아무것도 바꾸지 않는다) */
export async function previewModelSwitch(userId: string, projectId: unknown, revisionId: unknown): Promise<({ ok: true } & SwitchPlan) | ProjectError> {
  if (!isUuid(projectId)) return NOT_FOUND;
  const r = await plan(userId, projectId, revisionId, db, false);
  return 'error' in r ? r : { ok: true, ...r.plan };
}

/**
 * 바꾸기 (명시 확인 뒤). expected = 화면이 본 프로젝트 revision (다르면 REVISION_CONFLICT). restore를 주면 계산하지 않고 그 장면으로 (Undo — 바꾸기 전 장면,
 * 그 장면의 모델 자산은 그 버전의 파일 행이어야 한다). 결과의 previous = 바꾸기 전 장면 · 버전 (Undo에 그대로 돌려준다)
 */
export async function switchModelVersion(userId: string, projectId: unknown, revisionId: unknown, expected: unknown, restore?: unknown):
  Promise<ProjectResult<{ revision: number; report: SwapReport | null; previous: { revisionId: string | null; snapshot: ProjectSnapshot } }>> {
  if (!isUuid(projectId)) return NOT_FOUND;
  if (typeof expected !== 'number' || !Number.isInteger(expected)) return { error: 'Reload the page and try again.', code: 'BAD_INPUT' };
  const CONFLICT = (revision: number): ProjectError => ({ error: 'This project was changed somewhere else. Reload to see the latest, then try again.', code: 'REVISION_CONFLICT', revision });
  class Abort extends Error { constructor(readonly r: ProjectError) { super(r.error); } }
  try {
    return await db.transaction(async (tx) => {
      const p = await plan(userId, projectId, revisionId, tx, true);
      if ('error' in p) throw new Abort(p);
      if (p.pin.revision !== expected) throw new Abort(CONFLICT(p.pin.revision));
      // 그 버전의 모델 파일 행: 있으면 다시 쓰고, 없으면 만든다 — 맨 앞(가장 작은 position)으로 (프로젝트의 모델 = 맨 앞 행)
      const [first] = await tx.execute(sql`select coalesce(min(position), 0)::int - 1 as n from media_project_assets where project_id = ${projectId}`) as unknown as { n: number }[];
      const n = first?.n ?? 0;
      let assetId = p.targetAssetId;
      if (assetId) await tx.execute(sql`update media_project_assets set position = ${n}, status = 'ready', meta = meta || ${JSON.stringify({ version: p.to.number })}::jsonb where id = ${assetId}`);
      else {
        const [a] = await tx.execute(sql`insert into media_project_assets (project_id, kind, name, revision_id, status, meta, position)
          values (${projectId}, 'model', ${p.pin.workTitle ?? ''}, ${p.to.id}, 'ready', ${JSON.stringify({ version: p.to.number, from: 'work' })}::jsonb, ${n}) returning id`) as unknown as { id: string }[];
        assetId = a!.id;
      }
      let next: ProjectSnapshot; let report: SwapReport | null = null;
      if (restore !== undefined) {
        const v = validateSnapshot(restore);
        if (!v.ok || !v.snapshot.assets.some((a) => a.id === assetId && a.kind === 'model')) throw new Abort({ error: 'That earlier version of the scenes can’t be put back. Reload and try again.', code: 'BAD_INPUT' });
        next = v.snapshot;
      } else {
        const fromModel = await swapModelOf(p.pin.revisionId, tx); const toModel = (await swapModelOf(p.to.id as string, tx))!;
        const swapped = swapModel(p.snapshot, p.pin.assetId!, assetId, fromModel, toModel);
        next = swapped.snapshot; report = swapped.report;
      }
      await tx.execute(sql`update media_projects set model_revision_id = ${p.to.id} where id = ${projectId}`);
      // 장면은 보통 저장 길로 (검증 · 이 프로젝트의 파일인지 · 기대한 revision · revision + 1)
      const saved = await saveProjectSnapshot(userId, projectId, next, expected, tx);
      if (!saved.ok) throw new Abort(saved.code === 'conflict' ? CONFLICT(saved.current?.revision ?? expected) : saved.code === 'not_found' ? NOT_FOUND
        : { error: 'The scenes couldn’t be updated for that version. Nothing was changed.', code: 'BAD_INPUT' });
      return { ok: true as const, revision: saved.revision, report, previous: { revisionId: p.pin.revisionId, snapshot: p.snapshot } };
    });
  } catch (e) {
    if (e instanceof Abort) return e.r;
    throw e;
  }
}
