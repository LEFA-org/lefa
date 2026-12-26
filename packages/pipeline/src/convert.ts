// 변환: 올린 원본(.io/.ldr/.mpd/.litor) → litor-pack → LEFA Model Package → 저장소 + revisions 행
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { projects, revisions, type Db } from '@lefa/db';
import { isSupportedVersion, parsePackageFile, type PackageFiles } from '@lefa/model-package';
import { repoRoot } from './repo-root';
import { exists, putDir, remove, withLocalDir, withLocalFile } from './storage';
import { CANCELLED_STEP, setCurrentRevision } from './revisions';

export const PACKAGE_FILES = ['manifest', 'parts', 'connections', 'rig', 'poses', 'shots', 'revision', 'analysis'] as const;
export type ConvertFailure = { step: string; message: string; detail?: unknown };

export function litorPackBin(): string {
  return process.env.LITOR_PACK_BIN ?? resolve(repoRoot, '../litor/target/release/litor-pack');
}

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

export * from './revisions';
