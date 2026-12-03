import { Readable } from 'node:stream';
import { getViewer } from '@api/lib/auth';
import { mediaAccess } from '@api/lib/media-access';
import { exists, stream } from '@api/lib/storage';

// 미디어 (media/...). 누가 볼 수 있는지는 파일이 쓰인 곳을 보고 정한다 (lib/media-access). 3D 패키지는 /api/revisions/... 에서 나간다
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf' };

export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join('/');
  if (!key.startsWith('media/') || key.includes('..')) return new Response('Not found', { status: 404 });
  // 볼 수 없으면 있는지도 알리지 않는다 (404)
  const access = await mediaAccess((await getViewer())?.id ?? null, key);
  if (!access) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const size = await exists(key);
  if (size === null) return new Response('Not found', { status: 404 });
  const ext = key.split('.').pop()?.toLowerCase() ?? '';
  return new Response(Readable.toWeb(stream(key)) as ReadableStream, {
    headers: {
      'content-type': TYPES[ext] ?? 'application/octet-stream', 'content-length': String(size), 'x-content-type-options': 'nosniff',
      // 공개였다가 비공개로 바뀌면 한 시간 안에 막힌다. 나만 보는 파일은 저장하지 않는다
      'cache-control': access === 'public' ? 'public, max-age=3600' : 'private, no-store', vary: 'Cookie',
      // 나만 · 팔로워만 보는 파일은 검색엔진이 색인하지 않게 (S1)
      ...(access === 'public' ? {} : { 'x-robots-tag': 'noindex' }),
    },
  });
}
