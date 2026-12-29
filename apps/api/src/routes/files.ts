import { getViewer } from '@api/lib/auth';
import { mediaAccess } from '@api/lib/media-access';
import { etagOf, hasCopy } from '@api/lib/revalidate';
import { exists, stream } from '@api/lib/storage';

// 미디어 (media/...). 누가 볼 수 있는지는 파일이 쓰인 곳을 보고 정한다 (lib/media-access). 3D 패키지는 /api/revisions/... 에서 나간다
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf',
  mp3: 'audio/mpeg', aac: 'audio/aac', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg' };

/** Range: bytes=a-b · a- · -n 하나만 (동영상 이어 보기 — Safari는 이것 없이는 영상을 틀지 않는다). 없으면 null, 맞지 않으면 'bad' */
export function byteRange(header: string | null, size: number): { start: number; end: number } | null | 'bad' {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m) return null; // 여러 구간 · 다른 단위는 무시하고 전체를 보낸다
  const [, a, b] = m;
  if (!a && !b) return 'bad';
  const start = a ? Number(a) : Math.max(0, size - Number(b));
  const end = a && b ? Math.min(Number(b), size - 1) : size - 1;
  return start > end || start >= size ? 'bad' : { start, end };
}

export async function GET(req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join('/');
  if (!key.startsWith('media/') || key.includes('..')) return new Response('Not found', { status: 404 });
  // 볼 수 없으면 있는지도 알리지 않는다 (404)
  const access = await mediaAccess((await getViewer())?.id ?? null, key);
  if (!access) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  const ext = key.split('.').pop()?.toLowerCase() ?? '';
  const etag = access === 'public' ? etagOf(key) : null;
  const headers: Record<string, string> = {
    'content-type': TYPES[ext] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes',
    // 공개 파일은 저장은 하되 쓸 때마다 다시 묻는다 (lib/revalidate) — 비공개 · 게시 해제 · 삭제 직후부터 막힌다. 나만 보는 파일은 저장하지 않는다
    'cache-control': etag ? 'public, no-cache' : 'private, no-store', vary: 'Cookie',
    // 나만 · 팔로워만 보는 파일은 검색엔진이 색인하지 않게 (S1)
    ...(etag ? { etag } : { 'x-robots-tag': 'noindex' }),
  };
  if (etag && hasCopy(req, etag)) return new Response(null, { status: 304, headers });
  const size = await exists(key);
  if (size === null) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  // If-Range가 지금 태그와 다르면 구간이 아니라 전체를 보낸다
  const ifRange = req.headers.get('if-range');
  const range = ifRange && ifRange !== etag ? null : byteRange(req.headers.get('range'), size);
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  if (range) return new Response(await stream(key, range), { status: 206, headers: { ...headers, 'content-length': String(range.end - range.start + 1), 'content-range': `bytes ${range.start}-${range.end}/${size}` } });
  return new Response(await stream(key), { headers: { ...headers, 'content-length': String(size) } });
}
