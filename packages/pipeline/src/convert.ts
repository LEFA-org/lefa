// 변환: 올린 원본(.io/.ldr/.mpd/.litor) → litor-pack → LEFA Model Package → 저장소 + revisions 행
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { annotations, comments, notifications, projects, revisions, type Db, type RebaseReason } from '@lefa/db';
import { isSupportedVersion, parsePackageFile, type PackageFiles } from '@lefa/model-package';
import { exists, putDir, repoRoot, storagePath } from './storage';

export const PACKAGE_FILES = ['manifest', 'parts', 'connections', 'rig', 'poses', 'shots', 'revision', 'analysis'] as const;
export type ConvertFailure = { step: string; message: string; detail?: unknown };

export function litorPackBin(): string {
  return process.env.LITOR_PACK_BIN ?? resolve(repoRoot, '../litor/target/release/litor-pack');
}

/** litor-pack 실행. 성공이면 manifest JSON, 실패면 {step, message} */
export function runLitorPack(input: string, out: string, opts: { previous?: string; name?: string; timeoutMs?: number } = {}): Promise<{ ok: true } | { ok: false; failure: ConvertFailure }> {
  const args = [input, '-o', out];
  if (opts.previous) args.push('--previous', opts.previous);
  if (opts.name) args.push('--name', opts.name);
  return new Promise((done) => {
    let stdout = ''; let stderr = '';
    // 웹 번들은 이 경로를 따라가지 않는다 (변환은 워커에서만 돈다)
    const child = spawn(/*turbopackIgnore: true*/ litorPackBin(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs ?? 5 * 60_000);
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (e) => { clearTimeout(timer); done({ ok: false, failure: { step: 'start', message: `Could not start the converter (${e.message})` } }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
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

export const packageKey = (projectId: string, revisionId: string) => `packages/${projectId}/${revisionId}`;

/** 리비전 하나를 변환한다. 실패해도 throw하지 않고 revisions.failure에 남긴다 */
export async function convertRevision(db: Db, revisionId: string, opts: { makeCurrent?: boolean } = {}): Promise<{ ok: boolean; failure?: ConvertFailure }> {
  const [rev] = await db.select().from(revisions).where(eq(revisions.id, revisionId));
  if (!rev) return { ok: false, failure: { step: 'read', message: 'Version not found' } };
  await db.update(revisions).set({ status: 'converting', failure: null }).where(eq(revisions.id, rev.id));
  const [project] = await db.select().from(projects).where(eq(projects.id, rev.projectId));
  // 바로 앞 (변환된) 리비전 — 차이(revision.json)와 안정 ID 이어 붙이기에 쓴다
  const [prev] = await db.select().from(revisions)
    .where(and(eq(revisions.projectId, rev.projectId), lt(revisions.number, rev.number), eq(revisions.status, 'ready')))
    .orderBy(desc(revisions.number)).limit(1);
  const out = await mkdtemp(join(tmpdir(), 'lefa-pack-'));
  const fail = async (failure: ConvertFailure) => {
    await db.update(revisions).set({ status: 'failed', failure }).where(eq(revisions.id, rev.id));
    await rm(out, { recursive: true, force: true });
    return { ok: false, failure };
  };
  try {
    if ((await exists(rev.sourceFileKey)) === null) return await fail({ step: 'read', message: 'The uploaded file is missing.' });
    const r = await runLitorPack(storagePath(rev.sourceFileKey), out, { previous: prev?.packageKey ? storagePath(prev.packageKey) : undefined, name: project?.title });
    if (!r.ok) return await fail(r.failure);
    let pkg: LoadedPackage;
    try { pkg = await readPackage(out); } catch (e) { return await fail({ step: 'validate', message: (e as Error).message.slice(0, 500) }); }
    const key = packageKey(rev.projectId, rev.id);
    await putDir(key, out);
    const m = pkg.manifest;
    await db.update(revisions).set({
      status: 'ready', packageKey: key, modelHash: m.model.source_hash, schemaVersion: m.schema_version, partCount: m.counts.instances,
      capabilities: { view3d: m.capabilities.view_3d, partSelection: m.capabilities.part_selection, poses: m.capabilities.poses }, failure: null,
    }).where(eq(revisions.id, rev.id));
    if (project && (opts.makeCurrent || !project.currentRevisionId)) await setCurrentRevision(db, project.id, rev.id);
    return { ok: true };
  } catch (e) {
    return await fail({ step: 'internal', message: (e as Error).message.slice(0, 500) });
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

export const REBASE_TEXT: Record<RebaseReason, string> = { carried: 'Carried over', removed: 'The part was removed', replaced: 'The part was replaced', moved: 'The part moved', recolored: 'The part changed colour', no_stable_id: 'Parts could not be matched' };

/**
 * 프로젝트의 현재 버전을 바꾼다. 프로젝트(3D 모델 탭)에 달린 열린 주석은 새 버전으로 옮긴다:
 * 부품이 그대로면 그냥 옮기고, 빠지거나 바뀌거나 움직였으면 needs_review로 표시해 작성자가 확인하게 한다.
 * 게시물에 달린 주석은 그 게시물이 가리키는 버전에 그대로 남는다.
 */
export async function setCurrentRevision(db: Db, projectId: string, revisionId: string): Promise<{ carried: number; review: number }> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return { carried: 0, review: 0 };
  const from = project.currentRevisionId;
  await db.update(projects).set({ currentRevisionId: revisionId, updatedAt: new Date() }).where(eq(projects.id, projectId));
  if (!from || from === revisionId) return { carried: 0, review: 0 };
  const [to] = await db.select().from(revisions).where(eq(revisions.id, revisionId));
  if (!to?.packageKey) return { carried: 0, review: 0 };
  const diff = await readFile(join(storagePath(to.packageKey), 'revision.json'), 'utf8').then((t) => parsePackageFile('revision', JSON.parse(t)))
    .catch(() => ({ added: [], removed: [], moved: [], recolored: [], replaced: [] }));
  const parts = parsePackageFile('parts', JSON.parse(await readFile(join(storagePath(to.packageKey), 'parts.json'), 'utf8')));
  const present = new Set(parts.instances.map((i) => i.id));
  const reasons: [string[], RebaseReason][] = [[diff.removed, 'removed'], [diff.replaced, 'replaced'], [diff.moved, 'moved'], [diff.recolored, 'recolored']];
  const open = await db.select({ a: annotations, c: comments }).from(annotations).innerJoin(comments, eq(comments.id, annotations.commentId))
    .where(and(eq(annotations.revisionId, from), eq(comments.targetKind, 'project'), eq(comments.targetId, projectId), inArray(annotations.status, ['open', 'needs_review'])));
  let carried = 0; let review = 0;
  for (const { a, c } of open) {
    const ids = [a.partId, a.otherPartId].filter((x): x is bigint => x !== null).map(String);
    let reason: RebaseReason | null = ids.length === 0 ? null : ids.some((id) => !present.has(id)) ? 'removed' : null;
    for (const [list, why] of reasons) if (!reason && ids.some((id) => list.includes(id))) reason = why;
    await db.update(annotations).set({ revisionId, status: reason ? 'needs_review' : a.status, rebase: { fromRevisionId: from, reason: reason ?? 'carried' } }).where(eq(annotations.commentId, a.commentId));
    if (reason) {
      review++;
      await db.insert(notifications).values({ userId: c.authorId, kind: 'annotation', actorId: project.ownerId, targetKind: 'project', targetId: projectId, data: { commentId: c.id, pin: a.number, revisionId, excerpt: `${REBASE_TEXT[reason]} in the new version — check pin #${a.number}` } });
    } else carried++;
  }
  // 프로젝트를 저장한 사람에게 새 버전 알림
  await db.execute(sql`insert into notifications (user_id, kind, actor_id, target_kind, target_id, data)
    select s.user_id, 'project_update', ${project.ownerId}, 'project', ${projectId}, jsonb_build_object('revisionId', ${revisionId}::text, 'excerpt', 'New version')
    from saves s where s.target_kind = 'project' and s.target_id = ${projectId} and s.user_id <> ${project.ownerId}`);
  return { carried, review };
}
