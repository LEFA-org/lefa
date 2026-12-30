import { getViewer } from '@api/lib/auth';
import { unnamedGlbHead, withoutPartsInfo, withoutSourceInDiff, withoutSourceInManifest } from '@api/lib/package-redact';
import { etagOf, hasCopy } from '@api/lib/revalidate';
import { revisionAccess } from '@api/lib/queries/revisions';
import { exists, read, readText, stream } from '@api/lib/storage';
import { glbJsonEnd } from '@api/lib/media-scene/approach';

// 3D 패키지 파일. 프로젝트 권한(모델 보기 · 부품 정보)을 확인하고 내보낸다
const ALLOWED = new Set(['manifest.json', 'model.glb', 'parts.json', 'connections.json', 'rig.json', 'poses.json', 'shots.json', 'revision.json', 'analysis.json']);
const PARTS_INFO = new Set(['parts.json', 'connections.json', 'analysis.json']);

/** model.glb에서 이름(rootsOnly면 작품 이름만, 아니면 부품 번호까지)을 뺀 응답 몸. 머리와 JSON 청크만 읽어 고치고 나머지는 저장소에서 흘려보낸다. 읽지 못하는 파일이면 null (그대로 내보내지 않는다) */
async function unnamedGlb(key: string, size: number, rootsOnly: boolean): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null> {
  const start = await read(key, { start: 0, end: 19 });
  const end = start.length === 20 ? glbJsonEnd(start) : null;
  if (end === null || end > size) return null;
  const head = unnamedGlbHead(await read(key, { start: 0, end: end - 1 }), rootsOnly);
  if (!head) return null;
  const rest = size > end ? (await stream(key, { start: end, end: size - 1 })).getReader() : null;
  const total = head.length + size - end;
  const joined = new ReadableStream<Uint8Array>({
    start(c) { c.enqueue(head); if (!rest) c.close(); },
    async pull(c) { if (!rest) return; const { done, value } = await rest.read(); if (done) c.close(); else c.enqueue(value); },
    cancel: (reason) => rest?.cancel(reason),
  });
  // Workers는 길이를 아는 스트림이어야 content-length를 보낸다 (받는 동안의 퍼센트 표시). Node에는 없다
  const Fixed = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream<Uint8Array, Uint8Array> }).FixedLengthStream;
  return { body: Fixed ? joined.pipeThrough(new Fixed(total)) : joined, size: total };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  const { id, path } = await params;
  const file = path.join('/');
  if (!ALLOWED.has(file)) return new Response('Not found', { status: 404 });
  const viewer = await getViewer();
  const a = await revisionAccess(viewer?.id ?? null, id);
  if (!a || a.status !== 'ready' || !a.packageKey) return new Response('Not found', { status: 404 });
  if (!a.canView) return new Response('Forbidden', { status: 403 });
  // 부품 목록을 숨긴 프로젝트도 parts.json · model.glb는 필요하다 (모양을 그리려면) — 이름 · 번호만 지운다. 원본 파일 정보는 주인만 (lib/package-redact)
  const hideParts = !a.canParts;
  if (PARTS_INFO.has(file) && hideParts && file !== 'parts.json') return new Response('Forbidden', { status: 403 });
  const owner = viewer?.id === a.ownerId;
  const redact = hideParts && file === 'parts.json' ? withoutPartsInfo
    : !owner && file === 'manifest.json' ? withoutSourceInManifest
      : !owner && file === 'revision.json' ? withoutSourceInDiff : null;
  const unname = !owner && file === 'model.glb'; // 부품 목록을 보여 줘도 옛 작품 제목은 뺀다
  const key = `${a.packageKey}/${file}`;
  // 쓸 때마다 다시 묻는다 (lib/revalidate) — 비공개로 바꾸면 바로 막힌다. 지우고 보내는 사본은 태그가 다르다 (지우는 것이 늘면 숫자를 올린다)
  const etag = etagOf(key, redact || unname ? (hideParts ? 'redacted-3' : 'redacted-3-roots') : '');
  const headers = { 'content-type': file.endsWith('.glb') ? 'model/gltf-binary' : 'application/json', 'cache-control': 'private, no-cache', etag, vary: 'Cookie' };
  if (hasCopy(req, etag)) return new Response(null, { status: 304, headers });
  const size = await exists(key);
  if (size === null) return new Response('Not found', { status: 404 });
  if (redact) return Response.json(redact(JSON.parse(await readText(key))), { headers });
  if (unname) {
    const glb = await unnamedGlb(key, size, !hideParts);
    return glb ? new Response(glb.body, { headers: { ...headers, 'content-length': String(glb.size) } }) : new Response('Not found', { status: 404 });
  }
  return new Response(await stream(key), { headers: { ...headers, 'content-length': String(size) } });
}
