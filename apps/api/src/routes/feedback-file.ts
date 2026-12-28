// 피드백 첨부 — 보낸 사람과 운영자만. 그 밖에는 있는지도 알리지 않는다 (404). 저장하지도 색인하지도 않게
import { getViewer } from '@api/lib/auth';
import { exists, stream } from '@api/lib/storage';
import { attachmentFor } from '@api/lib/user-feedback';
import { byteRange } from './files';

const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return notFound();
  const a = await attachmentFor(viewer, (await params).id);
  if (!a) return notFound();
  const size = await exists(a.key);
  if (size === null) return notFound();
  const headers: Record<string, string> = {
    'content-type': a.mime, 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', vary: 'Cookie', 'x-robots-tag': 'noindex',
    'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name)}`,
  };
  const range = byteRange(req.headers.get('range'), size);
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  if (range) return new Response(await stream(a.key, range), { status: 206, headers: { ...headers, 'content-length': String(range.end - range.start + 1), 'content-range': `bytes ${range.start}-${range.end}/${size}` } });
  return new Response(await stream(a.key), { headers: { ...headers, 'content-length': String(size) } });
}
