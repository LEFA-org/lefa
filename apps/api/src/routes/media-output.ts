import { Readable } from 'node:stream';
import { getViewer } from '@api/lib/auth';
import { outputFile } from '@api/lib/media-outputs';
import { mediaV2On } from '@api/lib/media-v2';
import { exists, stream } from '@api/lib/storage';
import { byteRange } from './files';

// GET /api/media/outputs/:id/download — 계정에 보관한 Media Lab 결과 (ML-027 · API-10). 주인만 · 지우지 않았고 기한 안 (아니면 있는지도 알리지 않는다 — 404).
// ?inline=1이면 화면에서 바로 보이게(다른 기기의 미리보기), 아니면 내려받기. Range로 이어 받는다 (Safari는 이것 없이는 영상을 틀지 않는다). 캐시하지 않는다
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', mp4: 'video/mp4', webm: 'video/webm' };

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gone = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  if (!mediaV2On()) return gone();
  const v = await getViewer(); if (!v) return gone();
  const f = await outputFile(v.id, (await params).id);
  const size = f ? await exists(f.key) : null;
  if (!f || size === null) return gone();
  const inline = new URL(req.url).searchParams.get('inline') === '1';
  const headers: Record<string, string> = {
    'content-type': TYPES[f.format] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes',
    'cache-control': 'private, no-store', vary: 'Cookie', 'x-robots-tag': 'noindex',
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.fileName.replace(/["\\]/g, '_')}"`,
  };
  const range = byteRange(req.headers.get('range'), size);
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  if (range) return new Response(Readable.toWeb(stream(f.key, range)) as ReadableStream, { status: 206, headers: { ...headers, 'content-length': String(range.end - range.start + 1), 'content-range': `bytes ${range.start}-${range.end}/${size}` } });
  return new Response(Readable.toWeb(stream(f.key)) as ReadableStream, { headers: { ...headers, 'content-length': String(size) } });
}
