import { getViewer } from '@api/lib/auth';
import { projectById } from '@api/lib/queries/project';
import { exists, stream } from '@api/lib/storage';
import { sql } from 'drizzle-orm';
import { db } from '@api/lib/db';

// GET /api/projects/:id/model-file — 지금 버전의 원본 모델 파일 (13-06). 만든 사람이 "Anyone can download"로 둔 프로젝트만, 볼 수 있는 사람에게만.
// 사진 · 3D 보기를 공개한 것은 원본 파일 재배포 허락이 아니다
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer();
  const p = await projectById(v?.id ?? null, (await params).id);
  if (!p || !p.current || (!p.isOwner && !p.sourceDownload)) return new Response('Not found', { status: 404 });
  const [rv] = await db.execute(sql`select source_file_key, source_file_name from revisions where id = ${p.current.id}`) as unknown as { source_file_key: string; source_file_name: string }[];
  const size = rv ? await exists(rv.source_file_key) : null;
  const body = rv && size !== null ? await stream(rv.source_file_key).catch(() => null) : null;
  if (!rv || !body) return new Response('Not found', { status: 404 });
  return new Response(body, { headers: { 'content-length': String(size), 'content-type': 'application/octet-stream', 'cache-control': 'private, no-store',
    'content-disposition': `attachment; filename="${rv.source_file_name.replace(/["\\]/g, '_')}"` } });
}
