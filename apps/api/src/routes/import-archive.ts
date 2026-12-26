// 큰 압축(Instagram "내 정보 다운로드")을 받는다 — 본문을 그대로 디스크에 흘려 쓴다 (메모리에 올리지 않는다)
import { and, eq } from 'drizzle-orm';
import { importJobs } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { put } from '@api/lib/storage';

const MAX = 4 * 1024 ** 3; // 4 GB

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer();
  if (!v) return Response.json({ error: 'Log in first.' }, { status: 401 });
  const { id } = await params;
  const [j] = await db.select().from(importJobs).where(and(eq(importJobs.id, id), eq(importJobs.userId, v.id)));
  if (!j) return Response.json({ error: 'This import was deleted, or it isn’t yours. Start a new import.' }, { status: 404 });
  if (!['created', 'ready', 'failed'].includes(j.status)) return Response.json({ error: 'This import is still being read, so it can’t take another file now. Wait until it finishes, or cancel it first.' }, { status: 409 });
  if (!req.body) return Response.json({ error: 'No file was sent. Choose a .zip file and try again.' }, { status: 400 });
  const key = `imports/${id}/archive-${(j.stats.archives?.length ?? 0) + 1}.zip`;
  let size = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, ctl) { size += chunk.length; if (size > MAX) ctl.error(new Error('too large')); else ctl.enqueue(chunk); } });
  try {
    await put(key, req.body.pipeThrough(limit)); // 저장소가 받는 만큼만 읽는다 — 메모리에 올리지 않는다
  } catch {
    return Response.json({ error: size > MAX ? 'This file is larger than 4 GB. Download your information again for a shorter date range, and leave out messages.' : 'The upload stopped before it finished — the connection may have dropped. Try again; large files need a steady connection.' }, { status: 400 });
  }
  await db.update(importJobs).set({ stats: { ...j.stats, archives: [...(j.stats.archives ?? []), key] }, updatedAt: new Date() }).where(eq(importJobs.id, id));
  return Response.json({ ok: true, bytes: size });
}
