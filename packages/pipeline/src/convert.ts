// 변환: 올린 원본(.io/.ldr/.mpd/.litor) → litor-pack → LEFA Model Package → 저장소 + revisions 행
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { annotations, comments, notifications, projects, revisions, type Db, type RebaseReason } from '@lefa/db';
import { isSupportedVersion, parsePackageFile, type PackageFiles, type PartsFile } from '@lefa/model-package';
import { repoRoot } from './repo-root';
import { exists, putDir, readText, remove, withLocalDir, withLocalFile } from './storage';

export const PACKAGE_FILES = ['manifest', 'parts', 'connections', 'rig', 'poses', 'shots', 'revision', 'analysis'] as const;
export type ConvertFailure = { step: string; message: string; detail?: unknown };

export function litorPackBin(): string {
  return process.env.LITOR_PACK_BIN ?? resolve(repoRoot, '../litor/target/release/litor-pack');
}

/** 변환을 취소했을 때 revisions.failure에 남는 단계 (Litor API의 cancel) */
export const CANCELLED_STEP = 'cancelled';
const cancelled = (): ConvertFailure => ({ step: CANCELLED_STEP, message: 'The conversion was cancelled.' });

/** litor-pack 실행. 성공이면 manifest JSON, 실패면 {step, message}. signal이 끊기면 변환기를 멈추고 cancelled로 끝난다 */
export function runLitorPack(input: string, out: string, opts: { previous?: string; name?: string; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<{ ok: true } | { ok: false; failure: ConvertFailure }> {
  const args = [input, '-o', out];
  if (opts.previous) args.push('--previous', opts.previous);
  if (opts.name) args.push('--name', opts.name);
  return new Promise((done) => {
    let stdout = ''; let stderr = '';
    // 웹 번들은 이 경로를 따라가지 않는다 (변환은 워커에서만 돈다)
    const child = spawn(/*turbopackIgnore: true*/ litorPackBin(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs ?? 5 * 60_000);
    let stopped = false;
    // 멈추면 바로 끝낸다 — 변환기가 남긴 자식 프로세스가 파이프를 쥐고 있어도 기다리지 않는다
    const stop = () => { stopped = true; clearTimeout(timer); child.kill('SIGKILL'); done({ ok: false, failure: cancelled() }); };
    if (opts.signal?.aborted) stop(); else opts.signal?.addEventListener('abort', stop, { once: true });
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (e) => { clearTimeout(timer); done({ ok: false, failure: { step: 'start', message: `Could not start the converter (${e.message})` } }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', stop);
      if (stopped) return done({ ok: false, failure: cancelled() });
      if (code === 0) return done({ ok: true });
      if (signal) return done({ ok: false, failure: { step: 'timeout', message: 'The conversion took too long and was stopped.' } });
      try { const f = JSON.parse(stdout.trim().split('\n').pop() ?? ''); if (f.step && f.message) return done({ ok: false, failure: f }); } catch { /* 아래 */ }
      done({ ok: false, failure: { step: 'convert', message: (stderr || stdout).trim().slice(0, 500) || `The converter exited with code ${code}` } });
    });
  });
}

export type LoadedPackage = Pick<PackageFiles, 'manifest' | 'parts'> & Partial<Omit<PackageFiles, 'manifest' | 'parts'>>;

/** 패키지 디렉터리 읽기: manifest에 적힌 파일만, 해시 · 크기 · 형식을 확인한다 */
export async function readPackage(dir: string): Promise<LoadedPackage> {
  const manifest = parsePackageFile('manifest', JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')));
  if (!isSupportedVersion(manifest.schema_version)) throw new Error(`Package version ${manifest.schema_version} is not supported`);
  const out: Record<string, unknown> = { manifest };
  for (const f of manifest.files) {
    const bytes = await readFile(join(dir, f.path));
    if (bytes.length !== f.bytes || createHash('sha256').update(bytes).digest('hex') !== f.sha256) throw new Error(`${f.path} does not match the manifest`);
    const name = f.path.replace(/\.json$/, '');
    if ((PACKAGE_FILES as readonly string[]).includes(name)) out[name] = parsePackageFile(name as keyof PackageFiles, JSON.parse(bytes.toString('utf8')));
  }
  if (!out.parts) throw new Error('parts.json is missing');
  return out as LoadedPackage;
}

/** 저장소에 있는 패키지(키)를 읽는다 — 원격 저장소면 임시 폴더에 내려받아 읽고 지운다 */
export const readPackageAt = (key: string): Promise<LoadedPackage> => withLocalDir(key, readPackage);

export const packageKey = (projectId: string, revisionId: string) => `packages/${projectId}/${revisionId}`;

export type ProgressStage = 'submit' | 'parse' | 'convert' | 'map' | 'preview' | 'publish';
/** 변환 진행을 revisions.progress에 남긴다 (스튜디오가 단계 · 퍼센트로 보여 준다). 변환 중인 버전만 — 취소된 버전의 진행은 그대로 둔다 */
export async function setProgress(db: Db, revisionId: string, stage: ProgressStage, pct: number): Promise<void> {
  await db.update(revisions).set({ progress: { stage, pct: Math.max(0, Math.min(100, Math.round(pct))), at: new Date().toISOString() } }).where(and(eq(revisions.id, revisionId), eq(revisions.status, 'converting')));
}

/** 아직 변환 중인지 — 취소됐거나(status failed) 지워졌으면 false */
async function stillConverting(db: Db, revisionId: string): Promise<boolean> {
  const [r] = await db.select({ status: revisions.status }).from(revisions).where(eq(revisions.id, revisionId));
  return r?.status === 'converting';
}
/** 실패 단계(failure.step) → 진행 단계 */
export const STAGE_OF_STEP: Record<string, ProgressStage> = { read: 'parse', start: 'convert', library: 'parse', parse: 'parse', geometry: 'convert', write: 'convert', convert: 'convert', timeout: 'convert', validate: 'map', internal: 'convert' };

/** 리비전 하나를 변환한다. 실패해도 throw하지 않고 revisions.failure에 남긴다 */
export async function convertRevision(db: Db, revisionId: string, opts: { makeCurrent?: boolean; sync?: boolean } = {}): Promise<{ ok: boolean; failure?: ConvertFailure }> {
  // 기다리는(uploaded) 버전이나, 워커가 죽어 멈춘(converting) 버전만 — 그 사이 취소됐거나(failed) 이미 끝났으면(ready) 아무것도 하지 않는다
  const [rev] = await db.update(revisions).set({ status: 'converting', failure: null })
    .where(and(eq(revisions.id, revisionId), inArray(revisions.status, ['uploaded', 'converting']))).returning();
  if (!rev) {
    const [had] = await db.select({ status: revisions.status }).from(revisions).where(eq(revisions.id, revisionId));
    if (!had) return { ok: false, failure: { step: 'read', message: 'Version not found' } };
    return { ok: had.status === 'ready', failure: had.status === 'ready' ? undefined : cancelled() };
  }
  await setProgress(db, rev.id, 'parse', 0);
  const [project] = await db.select().from(projects).where(eq(projects.id, rev.projectId));
  // 바로 앞 (변환된) 리비전 — 차이(revision.json)와 안정 ID 이어 붙이기에 쓴다
  const [prev] = await db.select().from(revisions)
    .where(and(eq(revisions.projectId, rev.projectId), lt(revisions.number, rev.number), eq(revisions.status, 'ready')))
    .orderBy(desc(revisions.number)).limit(1);
  const out = await mkdtemp(join(tmpdir(), 'lefa-pack-'));
  let ticker: ReturnType<typeof setInterval> | undefined;
  // 취소(Litor API)는 status를 failed로 바꾼다: 진행을 올릴 때마다 보고, 그러면 변환기를 멈춘다
  const abort = new AbortController();
  const fail = async (failure: ConvertFailure) => {
    clearInterval(ticker);
    const stage = STAGE_OF_STEP[failure.step] ?? 'convert';
    // 취소된 버전에는 취소 사유를 그대로 둔다
    const [still] = await db.update(revisions).set({ status: 'failed', failure, progress: { stage, pct: 0, at: new Date().toISOString() } })
      .where(and(eq(revisions.id, rev.id), eq(revisions.status, 'converting'))).returning({ id: revisions.id });
    await rm(out, { recursive: true, force: true });
    return { ok: false, failure: still ? failure : cancelled() };
  };
  try {
    const size = await exists(rev.sourceFileKey);
    if (size === null) return await fail({ step: 'read', message: 'The uploaded file is missing.' });
    await setProgress(db, rev.id, 'convert', 0);
    // litor-pack은 진행을 알려 주지 않는다 — 파일 크기로 걸릴 시간을 어림해 퍼센트를 올린다 (끝나기 전엔 95%를 넘지 않는다)
    const started = Date.now(); const est = Math.max(3000, (size / (400 * 1024)) * 1000);
    ticker = setInterval(() => {
      void stillConverting(db, rev.id).then((yes) => (yes ? setProgress(db, rev.id, 'convert', 95 * (1 - Math.exp(-(Date.now() - started) / est))) : abort.abort())).catch(() => {});
    }, 1500);
    // 변환기는 로컬 경로를 받는다 — 원격 저장소면 임시 폴더에 내려받아 쓰고 지운다
    const pack = (source: string, previous?: string) => runLitorPack(source, out, { previous, name: project?.title, signal: abort.signal });
    const r = await withLocalFile(rev.sourceFileKey, (source) => (prev?.packageKey ? withLocalDir(prev.packageKey, (previous) => pack(source, previous)) : pack(source)));
    clearInterval(ticker);
    if (!r.ok) return await fail(r.failure);
    await setProgress(db, rev.id, 'map', 30);
    let pkg: LoadedPackage;
    try { pkg = await readPackage(out); } catch (e) { return await fail({ step: 'validate', message: (e as Error).message.slice(0, 500) }); }
    await setProgress(db, rev.id, 'preview', 40);
    const key = packageKey(rev.projectId, rev.id);
    // 변환하는 동안 올린 사람이 취소했으면 (버전을 지웠거나 Litor에서 취소했으면) 여기서 멈춘다
    if (!(await stillConverting(db, rev.id))) return { ok: false, failure: cancelled() };
    await putDir(key, out);
    const m = pkg.manifest;
    // 현재 버전이 없으면 첫 변환본이 현재 버전이 된다 — 단 Litor의 Sync(sync)는 공개된 프로젝트가 남에게 보이는 것을 바꾸지 않는다
    const publish = !!project && (opts.makeCurrent || (!project.currentRevisionId && !(opts.sync && project.status === 'published')));
    // 바로 앞에서 확인했어도 그 사이 취소될 수 있다 — 변환 중일 때만 ready로 (취소와 완료 중 먼저 온 쪽만 남는다)
    const [done] = await db.update(revisions).set({
      status: 'ready', packageKey: key, modelHash: m.model.source_hash, schemaVersion: m.schema_version, partCount: m.counts.instances,
      capabilities: { view3d: m.capabilities.view_3d, partSelection: m.capabilities.part_selection, poses: m.capabilities.poses, steps: m.capabilities.steps }, failure: null,
      // 05-07: litor-pack이 적은 그대로. 예전 litor-pack이면 없음(null) — 화면은 "알 수 없음"이라 한다
      unmatched: m.unmatched ? { undrawn: m.unmatched.undrawn.length, undrawnIds: m.unmatched.undrawn.slice(0, 200), skipped: m.unmatched.skipped.map((x) => ({ designation: x.designation, count: x.count })) } : null,
      progress: { stage: publish ? 'publish' : 'preview', pct: 100, at: new Date().toISOString() },
    }).where(and(eq(revisions.id, rev.id), eq(revisions.status, 'converting'))).returning({ id: revisions.id });
    if (!done) {
      await remove(key).catch(() => {});
      return { ok: false, failure: cancelled() };
    }
    if (publish) {
      const r = await setCurrentRevision(db, project!.id, rev.id, { onlyIfNewer: true });
      if (r.skipped) await db.update(revisions).set({ progress: { stage: 'preview', pct: 100, at: new Date().toISOString() } }).where(eq(revisions.id, rev.id));
    }
    return { ok: true };
  } catch (e) {
    return await fail({ step: 'internal', message: (e as Error).message.slice(0, 500) });
  } finally {
    clearInterval(ticker);
    await rm(out, { recursive: true, force: true });
  }
}

export const REBASE_TEXT: Record<RebaseReason, string> = { carried: 'Carried over', removed: 'The part was removed', replaced: 'The part was replaced', moved: 'The part moved', recolored: 'The part changed colour', no_stable_id: 'Parts could not be matched' };

/** 새 버전에서 바뀐 부품 (revision.json의 목록, 또는 diffInstances가 센 것) */
export type ChangeLists = { removed: string[]; replaced: string[]; moved: string[]; recolored: string[] };
const NO_CHANGES: ChangeLists & { added: string[] } = { added: [], removed: [], moved: [], recolored: [], replaced: [] };

/**
 * 핀 하나가 새 버전으로 옮겨질 때 확인이 필요한 까닭. null이면 그대로 따라간다 (carried).
 * setCurrentRevision · previewRebase · pinImpact가 같은 규칙을 쓴다: 부품이 새 버전에 없으면 removed, 그다음 바뀐 목록 순서대로
 */
export function rebaseReason(a: { partId: bigint | null; otherPartId: bigint | null }, present: Set<string>, diff: ChangeLists): Exclude<RebaseReason, 'carried'> | null {
  const ids = [a.partId, a.otherPartId].filter((x): x is bigint => x !== null).map(String);
  if (ids.length === 0) return null;
  if (ids.some((id) => !present.has(id))) return 'removed';
  const reasons: [string[], Exclude<RebaseReason, 'carried'>][] = [[diff.removed, 'removed'], [diff.replaced, 'replaced'], [diff.moved, 'moved'], [diff.recolored, 'recolored']];
  for (const [list, why] of reasons) if (ids.some((id) => list.includes(id))) return why;
  return null;
}

export type RebasePreview = { follow: number; review: { commentId: string; number: number; partId: string | null; reason: RebaseReason }[]; ready: boolean };

/** setCurrentRevision을 미리 돌려 본다 (아무것도 바꾸지 않는다): 지금 버전의 프로젝트 주석 중 새 버전으로 따라갈 것 · 확인이 필요한 것 */
export async function previewRebase(db: Db, projectId: string, revisionId: string): Promise<RebasePreview> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  const from = project?.currentRevisionId;
  if (!project || !from || from === revisionId) return { follow: 0, review: [], ready: true };
  const open = await db.select({ a: annotations }).from(annotations).innerJoin(comments, eq(comments.id, annotations.commentId))
    .where(and(eq(annotations.revisionId, from), eq(comments.targetKind, 'project'), eq(comments.targetId, projectId), inArray(annotations.status, ['open', 'needs_review'])));
  const [to] = await db.select().from(revisions).where(eq(revisions.id, revisionId));
  if (!to?.packageKey) return { follow: open.length, review: [], ready: false };
  const { diff, present } = await rebaseInputs(to.packageKey);
  let follow = 0; const review: RebasePreview['review'] = [];
  for (const { a } of open) {
    const reason = rebaseReason(a, present, diff);
    if (reason) review.push({ commentId: a.commentId, number: a.number, partId: a.partId === null ? null : String(a.partId), reason }); else follow++;
  }
  return { follow, review, ready: true };
}

/** Litor가 보낸, 아직 올리지 않은 모델의 부품 하나 (parts.json의 instance와 같은 뜻: 안정 ID · 부품 번호 · 색 · 모델 좌표 mm의 4x4) */
export type LocalInstance = { id: string; designation: string; color: number; transform: number[] };

// litor_pack diff.rs와 같은 허용치: 다시 내보내며 생긴 반올림은 움직인 것이 아니다
const MOVED_MM = 0.01;
const MOVED_ROT = 1e-4;
const designationKey = (d: string) => d.trim().toLowerCase().replace(/\.dat$/, '');
const movedBetween = (a: number[], b: number[]) => [...Array(12).keys()].some((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > MOVED_ROT) || [12, 13, 14].some((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > MOVED_MM);

/** 앞 버전의 parts.json과 Litor의 지금 모델 사이에 바뀐 부품 — litor-pack이 그 모델을 변환하면 revision.json에 적을 것 (litor_pack diff.rs) */
export function diffInstances(previous: PartsFile, current: LocalInstance[]): ChangeLists {
  const before = new Map(previous.instances.map((i) => [i.id, i]));
  const now = new Set(current.map((i) => i.id));
  const out: ChangeLists = { removed: [], replaced: [], moved: [], recolored: [] };
  for (const inst of current) {
    const old = before.get(inst.id);
    if (!old) continue;
    if (designationKey(previous.parts[old.part]?.designation ?? '') !== designationKey(inst.designation)) { out.replaced.push(inst.id); continue; }
    if (movedBetween(old.transform, inst.transform)) out.moved.push(inst.id);
    if (old.color !== inst.color) out.recolored.push(inst.id);
  }
  out.removed = previous.instances.filter((i) => !now.has(i.id)).map((i) => i.id);
  return out;
}

/** 공개하면 핀이: 그대로 따라간다(stay) · 따라가지만 확인이 필요하다(move: 부품이 움직였거나 색 · 부품이 바뀌었다) · 붙을 부품이 없다(orphaned) */
export type PinOutcome = 'stay' | 'move' | 'orphaned';
export const pinOutcome = (reason: RebaseReason): PinOutcome => (reason === 'carried' ? 'stay' : reason === 'removed' || reason === 'no_stable_id' ? 'orphaned' : 'move');

export type PinImpact = {
  /** 지금 현재 버전 (핀이 있는 곳). 현재 버전이 없으면 null — 옮길 핀이 없다 */
  from: number | null;
  /** 미리 본 버전. Litor의 올리지 않은 모델이면 null */
  to: number | null;
  /** false: to가 아직 변환되지 않아 알 수 없다 (pins는 비어 있고 total만 센다) */
  ready: boolean;
  total: number;
  pins: { commentId: string; number: number; partId: string | null; reason: RebaseReason; outcome: PinOutcome; body: string; author: string }[];
};

/**
 * 이 버전을(또는 Litor에서 아직 올리지 않은 모델을 Sync해서) 공개하면 지금 버전의 핀이 어떻게 되는지. 아무것도 바꾸지 않는다.
 * 버전: setCurrentRevision이 할 일 그대로 (그 버전의 revision.json · parts.json).
 * 올리지 않은 모델: 그 모델이 다음 버전으로 변환될 때와 같이 — 마지막으로 변환된 버전과 비교한 바뀐 목록, 모델에 있는 부품
 */
export async function pinImpact(db: Db, projectId: string, target: { revisionId: string } | { instances: LocalInstance[] }): Promise<PinImpact> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  const [to] = 'revisionId' in target ? await db.select().from(revisions).where(eq(revisions.id, target.revisionId)) : [];
  const toNumber = to?.number ?? null;
  const fromId = project?.currentRevisionId ?? null;
  const [cur] = fromId ? await db.select({ number: revisions.number }).from(revisions).where(eq(revisions.id, fromId)) : [];
  if (!project || !fromId || !cur) return { from: null, to: toNumber, ready: true, total: 0, pins: [] };
  const open = await db.execute(sql`select a.comment_id, a.number, u64_text(a.part_id) as part_id, u64_text(a.other_part_id) as other_part_id, left(c.body, 140) as body, p.display_name as author
    from annotations a join comments c on c.id = a.comment_id join profiles p on p.user_id = c.author_id
    where a.revision_id = ${fromId} and c.target_kind = 'project' and c.target_id = ${projectId} and c.deleted_at is null and a.status in ('open', 'needs_review')
    order by a.number`) as unknown as { comment_id: string; number: number; part_id: string | null; other_part_id: string | null; body: string; author: string }[];
  const base = { from: cur.number, to: toNumber, total: open.length };
  let present: Set<string> | null = null; let diff: ChangeLists = NO_CHANGES;
  if ('revisionId' in target) {
    if (to && to.id !== fromId) {
      if (!to.packageKey) return { ...base, ready: false, pins: [] };
      ({ diff, present } = await rebaseInputs(to.packageKey));
    }
  } else {
    present = new Set(target.instances.map((i) => i.id));
    const [prev] = await db.select().from(revisions)
      .where(and(eq(revisions.projectId, projectId), eq(revisions.status, 'ready'), sql`${revisions.packageKey} is not null`)).orderBy(desc(revisions.number)).limit(1);
    if (prev?.packageKey) diff = diffInstances(parsePackageFile('parts', JSON.parse(await readText(`${prev.packageKey}/parts.json`))), target.instances);
  }
  const pins = open.map((r) => {
    const a = { partId: r.part_id === null ? null : BigInt(r.part_id), otherPartId: r.other_part_id === null ? null : BigInt(r.other_part_id) };
    const reason: RebaseReason = present ? rebaseReason(a, present, diff) ?? 'carried' : 'carried';
    return { commentId: r.comment_id, number: r.number, partId: r.part_id === null ? null : String(r.part_id), reason, outcome: pinOutcome(reason), body: r.body, author: r.author };
  });
  return { ...base, ready: true, pins };
}

/**
 * 프로젝트의 현재 버전을 바꾼다. 프로젝트(3D 모델 탭)에 달린 열린 주석은 새 버전으로 옮긴다:
 * 부품이 그대로면 그냥 옮기고, 빠지거나 바뀌거나 움직였으면 needs_review로 표시해 작성자가 확인하게 한다.
 * 게시물에 달린 주석은 그 게시물이 가리키는 버전에 그대로 남는다.
 */
/**
 * 이 버전을 현재 버전으로 (남에게 보이게). 공개된 적이 있다는 표시(published_at)를 남긴다.
 * onlyIfNewer: 변환이 끝나서 자동으로 바꿀 때 — 그 사이 더 새 번호가 현재가 됐으면 바꾸지 않는다 (늦게 끝난 옛 버전이 되돌리지 않게)
 */
export async function setCurrentRevision(db: Db, projectId: string, revisionId: string, opts: { onlyIfNewer?: boolean } = {}): Promise<{ carried: number; review: number; skipped?: boolean }> {
  const [to] = await db.select().from(revisions).where(eq(revisions.id, revisionId));
  if (!to) return { carried: 0, review: 0 };
  // 패키지 파일은 먼저 읽는다 — 못 읽으면 아무것도 바꾸지 않은 채 실패한다
  const pkg = to.packageKey ? await rebaseInputs(to.packageKey) : null;
  // 현재 버전 바꾸기 · 공개 표시 · 핀 옮기기 · 알림은 한 트랜잭션으로 (중간에 실패하면 하나도 남지 않는다). 프로젝트 행을 잠가 동시에 바꾸지 않는다
  return db.transaction(async (tx) => {
    const [project] = await tx.select().from(projects).where(eq(projects.id, projectId)).for('update');
    if (!project) return { carried: 0, review: 0 };
    const from = project.currentRevisionId;
    if (opts.onlyIfNewer && from && from !== revisionId) {
      const [cur] = await tx.select({ n: revisions.number }).from(revisions).where(eq(revisions.id, from));
      if (cur && cur.n > to.number) return { carried: 0, review: 0, skipped: true };
    }
    await tx.update(projects).set({ currentRevisionId: revisionId, updatedAt: new Date() }).where(eq(projects.id, projectId));
    await tx.update(revisions).set({ publishedAt: sql`coalesce(${revisions.publishedAt}, now())` }).where(eq(revisions.id, revisionId));
    if (!from || from === revisionId || !pkg) return { carried: 0, review: 0 };
    const { diff, present } = pkg;
    const open = await tx.select({ a: annotations, c: comments }).from(annotations).innerJoin(comments, eq(comments.id, annotations.commentId))
      .where(and(eq(annotations.revisionId, from), eq(comments.targetKind, 'project'), eq(comments.targetId, projectId), inArray(annotations.status, ['open', 'needs_review'])));
    let carried = 0; let review = 0;
    for (const { a, c } of open) {
      const reason = rebaseReason(a, present, diff);
      await tx.update(annotations).set({ revisionId, status: reason ? 'needs_review' : a.status, rebase: { fromRevisionId: from, reason: reason ?? 'carried' } }).where(eq(annotations.commentId, a.commentId));
      if (reason) {
        review++;
        await tx.insert(notifications).values({ userId: c.authorId, kind: 'annotation', actorId: project.ownerId, targetKind: 'project', targetId: projectId, data: { commentId: c.id, pin: a.number, revisionId, excerpt: `${REBASE_TEXT[reason]} in the new version — check pin #${a.number}` } });
      } else carried++;
    }
    // 프로젝트를 저장한 사람에게 새 버전 알림
    await tx.execute(sql`insert into notifications (user_id, kind, actor_id, target_kind, target_id, data)
      select s.user_id, 'project_update', ${project.ownerId}, 'project', ${projectId}, jsonb_build_object('revisionId', ${revisionId}::text, 'excerpt', 'New version')
      from saves s where s.target_kind = 'project' and s.target_id = ${projectId} and s.user_id <> ${project.ownerId}`);
    return { carried, review };
  });
}

/** 핀을 옮길 때 쓰는 새 버전의 파일: 바뀐 부품 목록(없으면 빈 것) · 있는 부품 id */
async function rebaseInputs(packageKey: string): Promise<{ diff: ChangeLists; present: Set<string> }> {
  const diff = await readText(`${packageKey}/revision.json`).then((t) => parsePackageFile('revision', JSON.parse(t)))
    .catch(() => NO_CHANGES);
  const parts = parsePackageFile('parts', JSON.parse(await readText(`${packageKey}/parts.json`)));
  return { diff, present: new Set(parts.instances.map((i) => i.id)) };
}
