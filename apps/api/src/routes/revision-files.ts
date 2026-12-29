import { getViewer } from '@api/lib/auth';
import { etagOf, hasCopy } from '@api/lib/revalidate';
import { revisionAccess } from '@api/lib/queries/revisions';
import { exists, stream } from '@api/lib/storage';

// 3D 패키지 파일. 프로젝트 권한(모델 보기 · 부품 정보)을 확인하고 내보낸다
const ALLOWED = new Set(['manifest.json', 'model.glb', 'parts.json', 'connections.json', 'rig.json', 'poses.json', 'shots.json', 'revision.json', 'analysis.json']);
const PARTS_INFO = new Set(['parts.json', 'connections.json', 'analysis.json']);

export async function GET(req: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  const { id, path } = await params;
  const file = path.join('/');
  if (!ALLOWED.has(file)) return new Response('Not found', { status: 404 });
  const viewer = await getViewer();
  const a = await revisionAccess(viewer?.id ?? null, id);
  if (!a || a.status !== 'ready' || !a.packageKey) return new Response('Not found', { status: 404 });
  if (!a.canView) return new Response('Forbidden', { status: 403 });
  // 부품 목록을 숨긴 프로젝트도 parts.json은 필요하다 (모양을 그리려면) — 이름 · 번호만 지운다
  const key = `${a.packageKey}/${file}`;
  // 쓸 때마다 다시 묻는다 (lib/revalidate) — 비공개로 바꾸면 바로 막힌다. 부품 이름을 지운 parts.json은 태그가 다르다
  const etag = etagOf(key, PARTS_INFO.has(file) && !a.canParts ? 'hidden' : '');
  const headers = { 'content-type': file.endsWith('.glb') ? 'model/gltf-binary' : 'application/json', 'cache-control': 'private, no-cache', etag, vary: 'Cookie' };
  if (PARTS_INFO.has(file) && !a.canParts && file !== 'parts.json') return new Response('Forbidden', { status: 403 });
  if (hasCopy(req, etag)) return new Response(null, { status: 304, headers });
  const size = await exists(key);
  if (size === null) return new Response('Not found', { status: 404 });
  if (PARTS_INFO.has(file) && !a.canParts) {
    const { readText } = await import('@api/lib/storage');
    const parts = JSON.parse(await readText(key));
    parts.parts = parts.parts.map(() => ({ designation: '', name: 'Hidden part', category: '' }));
    parts.colors = parts.colors.map((c: { code: number; rgb: string; alpha?: number }) => ({ code: c.code, name: '', rgb: c.rgb, alpha: c.alpha }));
    return Response.json(parts, { headers });
  }
  return new Response(await stream(key), { headers: { ...headers, 'content-length': String(size) } });
}
