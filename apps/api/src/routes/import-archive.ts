// 가져오기 압축(Instagram "내 정보 다운로드")을 한 요청으로 받는다 — 본문을 그대로 저장소에 흘려 쓴다 (메모리에 올리지 않는다).
// 웹은 작은 압축(ARCHIVE_LIMITS.inlineBytes까지)만 이 길을 쓰고, 큰 것은 조각 업로드(routes/uploads)로 올린다
import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { importJobs } from '@lefa/db';
import { ARCHIVE_LIMITS } from '@api/lib/abuse-limits-config';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { ARCHIVE_QUOTA_FULL, diskShort, STORAGE_LOW, withArchiveRoom } from '@api/lib/import/quota';
import { rateLimited, SLOW_DOWN } from '@api/lib/limits';
import { put, removeObject } from '@api/lib/storage';

const BUSY = 'This import is still being read, so it can’t take another file now. Wait until it finishes, or cancel it first.';
const TOO_BIG = 'This file is larger than 20 MB. Reload the page and try again.';
const no = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer();
  if (!v) return no('Log in first.', 401);
  const { id } = await params;
  const [j] = await db.select().from(importJobs).where(and(eq(importJobs.id, id), eq(importJobs.userId, v.id)));
  if (!j) return no('This import was deleted, or it isn’t yours. Start a new import.', 404);
  if (!['created', 'ready', 'failed'].includes(j.status)) return no(BUSY, 409);
  if (!req.body) return no('No file was sent. Choose a .zip file and try again.', 400);
  if (await rateLimited(`archive:${v.id}`, ...ARCHIVE_LIMITS.inlinePerUser)) return no(SLOW_DOWN, 429);
  const max = ARCHIVE_LIMITS.inlineBytes;
  const declared = Number(req.headers.get('content-length') ?? NaN);
  if (declared > max) return no(TOO_BIG, 413);
  const planned = Number.isSafeInteger(declared) && declared >= 0 ? declared : max; // 길이를 말하지 않으면 가장 큰 값으로 본다
  // 받기 전에 먼저 거르고, 받은 뒤 실제 크기로 한 번 더 본다
  if (!(await withArchiveRoom(v.id, planned, {}, async () => true))) return no(ARCHIVE_QUOTA_FULL, 429);
  if (await diskShort(planned)) return no(STORAGE_LOW, 507);

  const key = `imports/${id}/archive-${randomBytes(4).toString('hex')}.zip`; // 같은 가져오기에 동시에 올려도 겹치지 않는 이름
  let size = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, ctl) { size += chunk.length; if (size > max) ctl.error(new Error('too large')); else ctl.enqueue(chunk); } });
  try {
    await put(key, req.body.pipeThrough(limit)); // 저장소가 받는 만큼만 읽는다 — 메모리에 올리지 않는다
  } catch {
    return size > max ? no(TOO_BIG, 413) : no('The upload stopped before it finished — the connection may have dropped. Try again; large files need a steady connection.', 400);
  }
  const added = await withArchiveRoom(v.id, size, { importId: id, excludeKey: key }, async (tx) => {
    // 압축 목록에 한 문장으로 더한다 (동시에 두 개가 와도 서로를 지우지 않게)
    const rows = await tx.execute(sql`update import_jobs set stats = jsonb_set(coalesce(stats, '{}'::jsonb), '{archives}', coalesce(stats->'archives', '[]'::jsonb) || to_jsonb(${key}::text)), updated_at = now()
      where id = ${id} and user_id = ${v.id} and status in ('created', 'ready', 'failed') returning id`) as unknown as { id: string }[];
    return rows.length ? 'ok' as const : 'busy' as const;
  });
  if (added !== 'ok') { await removeObject(key).catch(() => {}); return added ? no(BUSY, 409) : no(ARCHIVE_QUOTA_FULL, 429); }
  return Response.json({ ok: true, bytes: size });
}
