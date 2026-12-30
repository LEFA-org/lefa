// 승인 스냅샷의 파일 (계약 §2.1). 기존 /files · /api/revisions와 따로다: 승인본이 가리키는 것만 나간다.
// 살아 있는 승인본이면 누구나, 그 밖(검토 대기 · 내린 것)은 주인과 운영자만 (검토 화면 · 미리보기). 볼 수 없으면 있는지도 알리지 않는다 (404)
import { sql } from 'drizzle-orm';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { unnamedGlb } from '@api/lib/package-redact';
import { isBlocked, isUuidLike, publicationLive, viewerServable } from '@api/lib/publication';
import { PUBLIC_MODEL_FILES, publicManifest, publicParts } from '@api/lib/publication-files';
import { etagOf, hasCopy } from '@api/lib/revalidate';
import { exists, readText, stream } from '@api/lib/storage';
import { byteRange } from './files';

const missing = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
/** 살아 있는 것은 쓸 때마다 다시 묻는다 (철회 직후의 요청부터 막힌다). 주인 · 운영자가 보는 것은 저장하지 않는다 */
const cache = (live: boolean) => (live ? 'public, no-cache' : 'private, no-store');

async function mayPreview(ownerId: string): Promise<boolean> {
  const v = await getViewer();
  return !!v && (v.id === ownerId || v.role === 'staff');
}

/** GET /api/public/files/:pubId/:mediaId — 그 승인본의 media_ids에 있는 것만 (Range 지원) */
export async function MEDIA(req: Request, { params }: { params: Promise<{ pubId: string; mediaId: string }> }): Promise<Response> {
  const { pubId, mediaId } = await params;
  if (!isUuidLike(pubId) || !isUuidLike(mediaId)) return missing();
  const [r] = await db.execute(sql`select m.storage_key as key, m.mime, pu.owner_id, ${publicationLive()} as live from publications pu
    join media m on m.id = ${mediaId}::uuid and m.owner_id = pu.owner_id where pu.id = ${pubId} and ${mediaId}::uuid = any(pu.media_ids)`) as unknown as { key: string; mime: string; owner_id: string; live: boolean }[];
  if (!r || (!r.live && !(await mayPreview(r.owner_id)))) return missing();
  const etag = etagOf(r.key);
  const headers: Record<string, string> = { 'content-type': r.mime, 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', 'cache-control': cache(r.live), etag };
  if (hasCopy(req, etag)) return new Response(null, { status: 304, headers });
  const size = await exists(r.key);
  if (size === null) return missing();
  const range = byteRange(req.headers.get('range'), size);
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  if (range) return new Response(await stream(r.key, range), { status: 206, headers: { ...headers, 'content-length': String(range.end - range.start + 1), 'content-range': `bytes ${range.start}-${range.end}/${size}` } });
  return new Response(await stream(r.key), { headers: { ...headers, 'content-length': String(size) } });
}

/** GET /api/public/files/:pubId/model/:name — manifest.json · model.glb · parts.json (뷰어 동의가 있을 때만, 이름 · 원본 정보는 늘 지운다) */
export async function MODEL(req: Request, { params }: { params: Promise<{ pubId: string; name: string }> }): Promise<Response> {
  const { pubId, name } = await params;
  if (!isUuidLike(pubId) || !(PUBLIC_MODEL_FILES as readonly string[]).includes(name)) return missing();
  const [r] = await db.execute(sql`select pu.owner_id, ${publicationLive()} as live, (select package_key from revisions where id::text = pu.snapshot->'viewer'->>'revisionId') as package
    from publications pu where pu.id = ${pubId} and pu.target_kind = 'work' and ${viewerServable()}`) as unknown as { owner_id: string; live: boolean; package: string }[];
  if (!r || (!r.live && !(await mayPreview(r.owner_id)))) return missing();
  if (await isBlocked((await getViewer())?.id ?? null, r.owner_id)) return missing(); // 서로 차단한 사이면 3D 파일을 주지 않는다 (routes/revision-files와 같다)
  const key = `${r.package}/${name}`;
  const etag = etagOf(key, 'public');
  const headers = { 'content-type': name.endsWith('.glb') ? 'model/gltf-binary' : 'application/json', 'x-content-type-options': 'nosniff', 'cache-control': cache(r.live), etag };
  if (hasCopy(req, etag)) return new Response(null, { status: 304, headers });
  const size = await exists(key);
  if (size === null) return missing();
  if (name !== 'model.glb') return Response.json((name === 'parts.json' ? publicParts : publicManifest)(JSON.parse(await readText(key))), { headers });
  const glb = await unnamedGlb(key, size, false);
  return glb ? new Response(glb.body, { headers: { ...headers, 'content-length': String(glb.size) } }) : missing();
}
