import { Readable } from 'node:stream';
import { exists, stream } from '@api/lib/storage';

// 공개 미디어만 (media/...). 3D 패키지는 권한을 보고 /api/revisions/... 에서 나간다
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf' };

export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join('/');
  if (!key.startsWith('media/') || key.includes('..')) return new Response('Not found', { status: 404 });
  const size = await exists(key);
  if (size === null) return new Response('Not found', { status: 404 });
  const ext = key.split('.').pop()?.toLowerCase() ?? '';
  return new Response(Readable.toWeb(stream(key)) as ReadableStream, {
    headers: { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'content-length': String(size), 'cache-control': 'public, max-age=31536000, immutable' },
  });
}
