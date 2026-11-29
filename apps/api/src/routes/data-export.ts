import { Readable } from 'node:stream';
import { getViewer } from '@api/lib/auth';
import { exportFile } from '@api/lib/data-export';
import { stream } from '@api/lib/storage';

// GET /api/account/exports/:id — 내 데이터 zip (나만, 7일 안)
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer(); if (!v) return new Response('Log in first.', { status: 401 });
  const f = await exportFile(v.id, (await params).id);
  if (!f) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(Readable.toWeb(stream(f.key)) as ReadableStream, {
    headers: { 'content-type': 'application/zip', 'content-length': String(f.bytes), 'content-disposition': `attachment; filename="${f.name}"`, 'cache-control': 'private, no-store' },
  });
}
