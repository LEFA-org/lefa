// 가져오기 압축의 사용자별 한도(개수 · 크기 합)와 디스크 여유 공간. 한도 값은 ../abuse-limits-config
import { dirname } from 'node:path';
import { sql } from 'drizzle-orm';
import { ARCHIVE_LIMITS } from '../abuse-limits-config';
import { db } from '../db';
import { getStorage, list, readJson } from '../storage';

export const ARCHIVE_QUOTA_FULL = 'Your earlier import files are using all your upload space. Delete an earlier import, then try again.';
export const STORAGE_LOW = 'Lefa is low on storage space right now. Try again later.';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Opts = { /** 아직 stats.archives가 비어 있어도 함께 셀 가져오기 */ importId?: string; /** 세지 않을 파일 (지금 확인하는 것) */ excludeKey?: string };

/** 지금 이 사람이 차지한 압축: 저장소의 파일 + 아직 끝나지 않은 조각 업로드가 말한 크기 */
export async function archiveUsage(userId: string, x: Pick<Tx, 'execute'> = db, opts: Opts = {}): Promise<{ count: number; bytes: number }> {
  const rows = await x.execute(sql`select id from import_jobs where user_id = ${userId} and coalesce(stats->>'tempCleared', 'false') <> 'true'
    and jsonb_array_length(coalesce(stats->'archives', '[]'::jsonb)) > 0`) as unknown as { id: string }[];
  const ids = new Set(rows.map((r) => r.id));
  if (opts.importId) ids.add(opts.importId);
  let count = 0; let bytes = 0;
  for (const id of ids) for (const o of await list(`imports/${id}/`)) if (o.key !== opts.excludeKey) { count++; bytes += o.size; }
  for (const o of await list(`uploads/${userId}/`)) {
    if (!o.key.endsWith('/state.json')) continue;
    const s = await readJson<{ purpose?: string; status?: string; size?: number }>(o.key).catch(() => null);
    if (s?.purpose === 'import-archive' && s.status === 'open') { count++; bytes += s.size ?? 0; }
  }
  return { count, bytes };
}

/**
 * 한 사람의 압축 확인과 그 뒤의 기록을 한 번에 하나씩 (동시에 올려도 한도를 넘기지 않게).
 * addBytes짜리 하나를 더할 수 있으면 fn을, 없으면 null
 */
export async function withArchiveRoom<T>(userId: string, addBytes: number, opts: Opts, fn: (tx: Tx) => Promise<T>): Promise<T | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`import-archive:${userId}`}, 0))`);
    const u = await archiveUsage(userId, tx, opts);
    if (u.count + 1 > ARCHIVE_LIMITS.countPerUser || u.bytes + addBytes > ARCHIVE_LIMITS.bytesPerUser) return null;
    return fn(tx);
  });
}

/**
 * 가져오기의 압축 목록에 하나를 더한다 — 한 문장으로 (동시에 두 개가 와도 서로를 지우지 않게, 같은 파일은 한 번).
 * 새 파일이 들어온 작업은 정리 전 상태로 되돌린다: tempCleared · completed_at을 지우고(한도에 잡히고, 지난 끝낸 날짜로 바로 지워지지 않게),
 * 이미 정리한 작업이면 지워진 파일 이름은 버린다. 지금 파일을 받을 수 없는 작업이면 false
 */
export async function addArchive(x: Pick<Tx, 'execute'>, userId: string, importId: string, key: string): Promise<boolean> {
  const rows = await x.execute(sql`update import_jobs set stats = jsonb_set(coalesce(stats, '{}'::jsonb) - 'tempCleared', '{archives}',
      case when stats->>'tempCleared' = 'true' then '[]'::jsonb else coalesce(stats->'archives', '[]'::jsonb) - ${key}::text end || to_jsonb(${key}::text)),
      completed_at = null, updated_at = now()
    where id = ${importId} and user_id = ${userId} and status in ('created', 'ready', 'failed') returning id`) as unknown as { id: string }[];
  return rows.length > 0;
}

/** 로컬 디스크에 저장할 때만 본다: addBytes를 받고 나면 남겨 둘 여유가 모자라는지. 다른 저장 방식 · 알 수 없는 환경에서는 false */
export async function diskShort(addBytes: number): Promise<boolean> {
  const store = await getStorage();
  if (!store.localPath) return false;
  const { statfs } = await import('node:fs/promises');
  let path = store.localPath('imports'); // 아직 없는 폴더면 있는 윗폴더로
  for (;;) {
    try { const s = await statfs(path); return s.bavail * s.bsize - addBytes < ARCHIVE_LIMITS.minFreeDiskBytes; }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT' || dirname(path) === path) return false;
      path = dirname(path);
    }
  }
}
