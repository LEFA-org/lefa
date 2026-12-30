// 공유 카드 (S1 · SHW-03): GET /og/projects/:id.png · /og/u/:handle.png · /og/default.png — 웹 서버(server.mjs · Vite)가 /og를 API로 넘긴다.
// 작품은 주소로 누구나 열 수 있는 것(링크 공개 포함 — 공유한 링크가 미리보기를 띄워야 한다)만 표지 · 제목을 그린다.
// 초안 · 비공개 · 숨김 · 정지 · 없는 것은 모두 같은 기본 카드 — 제목 · 표지는 물론 "있다"는 것도 드러내지 않는다.
// 카드는 검색엔진 색인 대상이 아니다 (noindex). 같은 입력이면 같은 ETag라 304로 끝난다.
// 작품 · 프로필 카드는 쓸 때마다 다시 묻는다 (no-cache, R12) — 비공개로 바꾼 뒤에 옛 제목 · 표지가 캐시에서 나오지 않게
import { sql } from 'drizzle-orm';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { db } from '@api/lib/db';
// 카드를 그리는 곳(sharp)은 Node 구현뿐이다 — Workers 번들에서는 package.json imports가 platform/og-image.workers.ts로 바꿔 sharp를 번들에 넣지 않는다 (나중에 컨테이너가 그린다)
import { cachedCard, defaultCard, OgBusy, OgUnavailable, ogTag, profileCard, workCard } from '#platform/og-image';
import { cardsOf, held, liveCreator, liveWork } from '@api/lib/publication';
import { gated } from '@api/lib/service-phase';
import { exists, readBuffer } from '@api/lib/storage';
import { buildableReady } from '@api/lib/queries/shared';
import { projectPublic, projectReachable, suspended } from '@api/lib/visibility';
import { siteHost, workAddress } from '@api/lib/site-host';

const DAY = 86400;
const MAX_SOURCE = 40 * 1024 * 1024; // 표지 · 얼굴 사진을 읽는 한도
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 카드에 적는 사이트 주소 (https:// 없이) — APP_URL, 없으면 브라우저가 본 주소 (lib/site-host — 영상 엔딩의 주소 줄과 같다) */
const host = (req: Request) => siteHost(req.headers);
/** 주소 끝의 .png를 뗀다 (없으면 null) */
const stem = (file: string) => (file.toLowerCase().endsWith('.png') ? file.slice(0, -4) : null);

async function source(key: string | null): Promise<Buffer | null> {
  if (!key) return null;
  try { const n = await exists(key); return n != null && n <= MAX_SOURCE ? await readBuffer(key) : null; } catch { return null; }
}

/** maxAge 0 = 저장해도 쓸 때마다 다시 묻는다 */
async function send(req: Request, key: string, draw: () => Promise<Buffer>, maxAge = 0): Promise<Response> {
  const etag = ogTag(key);
  const headers: Record<string, string> = { 'content-type': 'image/png', etag, 'cache-control': maxAge ? `public, max-age=${maxAge}, stale-while-revalidate=${7 * DAY}` : 'public, no-cache', 'x-robots-tag': 'noindex' };
  if (req.headers.get('if-none-match')?.split(/\s*,\s*/).includes(etag)) return new Response(null, { status: 304, headers });
  try {
    const png = await cachedCard(key, draw);
    return new Response(new Uint8Array(png), { headers: { ...headers, 'content-length': String(png.length) } });
  } catch (e) {
    if (e instanceof OgUnavailable) return new Response('The share card isn’t drawn here.', { status: 501, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } }); // Workers: 그리는 서비스(컨테이너)에 아직 안 이어졌다
    if (key === 'default') throw e;
    if (!(e instanceof OgBusy)) console.error(`[og] ${key.split('\n')[0]} ${(e as Error).message}`);
    return fallback(req, 60); // 그리지 못했으면 잠깐만 기본 카드 (곧 다시 그린다)
  }
}
/** 기본 카드. 볼 수 없는 작품의 자리에서는 짧게만 둔다 — 공개하면 곧 진짜 카드가 보이게 */
const fallback = (req: Request, maxAge = 10 * 60) => send(req, 'default', defaultCard, maxAge);

export const DEFAULT = (req: Request) => fallback(req, DAY);

// CBT · 닫힘, 그리고 공개 보류한 대상(CBT → OBT)의 카드는 승인본으로만 그린다. 승인본이 없으면 기본 카드
const mediaKey = async (id: string | null | undefined) => (id ? ((await db.execute(sql`select storage_key as key from media where id = ${id}`)) as unknown as { key: string }[])[0]?.key ?? null : null);

async function approvedWork(req: Request, id: string): Promise<Response> {
  const w = await liveWork(id);
  if (!w || (!gated() && !w.held)) return fallback(req);
  const s = w.snapshot;
  const cover = await mediaKey(s.images[0]?.mediaId ?? s.video?.posterId);
  const by = s.author?.name ?? 'Lefa';
  const url = workAddress(host(req), id);
  return send(req, ['approved', w.id, s.title, by, cover, w.viewable, url].join('\n'),
    async () => workCard({ title: s.title, by, avatar: null, cover: await source(cover), buildable: false, has3d: w.viewable, pieces: null, url }));
}

async function approvedProfile(req: Request, handle: string): Promise<Response> {
  const by = handle.startsWith('~') ? sql`p.user_id = ${handle.slice(1)}::uuid` : sql`lower(p.handle) = lower(${handle})`;
  const [who] = await db.execute(sql`select p.user_id as id from profiles p where ${by}`) as unknown as { id: string }[];
  const c = who && (gated() || await held(who.id)) ? await liveCreator(who.id) : null;
  if (!c) return fallback(req);
  const s = c.snapshot;
  const works = await cardsOf(c.ownerId);
  const avatar = await mediaKey(s.avatarId);
  const covers = (await Promise.all(works.slice(0, 6).map((x) => mediaKey(x.mediaId)))).filter((k): k is string => !!k);
  const url = `${host(req)}/${c.handle ? `@${c.handle}` : `u/~${c.ownerId}`}`;
  return send(req, ['approved-profile', c.id, s.name, c.handle, s.bio, avatar, works.length, ...covers, url].join('\n'),
    async () => profileCard({ name: s.name, handle: c.handle, place: null, bio: s.bio, avatar: await source(avatar), works: works.length,
      covers: (await Promise.all(covers.map(source))).filter((b): b is Buffer => !!b), url }));
}

export async function PROJECT(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const id = stem((await params).file);
  if (!id || !UUID.test(id)) return fallback(req);
  if (gated()) return approvedWork(req, id);
  // 배지는 작품 화면과 같은 기준: Buildable은 남에게 Buildable로 보일 때만, 3D · 부품 수는 현재 버전이 준비됐을 때만
  const rows = await db.execute(sql`select pr.title, p.display_name as by, (select storage_key from media where id = p.avatar_media_id and kind = 'image' and not p.public_hold) as avatar,
      (select m.storage_key from media m where m.id = pr.published_cover_media_id and m.kind = 'image') as cover, ${buildableReady()} as buildable,
      coalesce((rv.capabilities->>'view3d')::boolean, false) and rv.status = 'ready' as has3d, case when rv.status = 'ready' then rv.part_count end as pieces
    from projects pr join profiles p on p.user_id = pr.owner_id left join revisions rv on rv.id = pr.current_revision_id
    where pr.id = ${id} and ${projectReachable()}`) as unknown as { title: string; by: string; avatar: string | null; cover: string | null; buildable: boolean; has3d: boolean | null; pieces: number | null }[];
  const r = rows[0];
  if (!r) return approvedWork(req, id);
  const url = workAddress(host(req), id);
  return send(req, ['project', id, r.title, r.by, r.avatar, r.cover, r.buildable, r.has3d, r.pieces, url].join('\n'),
    async () => workCard({ title: r.title, by: r.by, avatar: await source(r.avatar), cover: await source(r.cover), buildable: !!r.buildable, has3d: !!r.has3d, pieces: r.pieces, url }));
}

export async function PROFILE(req: Request, { params }: { params: Promise<{ file: string }> }) {
  let handle: string | null;
  try { handle = stem(decodeURIComponent((await params).file)); } catch { return fallback(req); } // 깨진 %인코딩
  if (!handle || handle.length > 64) return fallback(req);
  const isId = handle.startsWith('~');
  if (isId && !UUID.test(handle.slice(1))) return fallback(req);
  if (gated()) return approvedProfile(req, handle);
  const by = isId ? sql`p.user_id = ${handle.slice(1)}::uuid` : sql`lower(p.handle) = lower(${handle})`;
  // 오른쪽은 목록에 나오는 작품의 표지 (최근 공개 순, 6장까지). 작품 수도 목록에 나오는 것만
  // 게시한 전시관이 있으면 이름 · 소개는 게시할 때의 것 (CREATOR_SPACE_ENABLED)
  const frozen = (k: 'name' | 'bio') => (creatorSpaceOn() ? sql`(select po.published->'frozen'->>${sql.raw(`'${k}'`)} from portfolios po where po.user_id = p.user_id)` : sql`null::text`);
  const rows = await db.execute(sql`select p.user_id as id, p.handle, coalesce(${frozen('name')}, p.display_name) as name, coalesce(${frozen('bio')}, p.bio) as bio, p.country, p.location, (select storage_key from media where id = p.avatar_media_id and kind = 'image') as avatar,
      (select count(*)::int from projects pr where pr.owner_id = p.user_id and ${projectPublic()}) as works,
      array(select m.storage_key from projects pr join media m on m.id = pr.published_cover_media_id and m.kind = 'image' where pr.owner_id = p.user_id and ${projectPublic()} order by pr.published_at desc nulls last limit 6) as covers
    from profiles p where ${by} and not ${suspended(sql`p.user_id`)} and not p.public_hold limit 1`) as unknown as { id: string; handle: string | null; name: string; bio: string; country: string | null; location: string; avatar: string | null; works: number; covers: string[] }[];
  const r = rows[0];
  if (!r) return approvedProfile(req, handle);
  const place = r.country ? new Intl.DisplayNames(['en'], { type: 'region' }).of(r.country) ?? null : r.location.trim() || null;
  const url = `${host(req)}/${r.handle ? `@${r.handle}` : `u/~${r.id}`}`;
  return send(req, ['profile', handle, r.name, r.handle, place, r.bio, r.avatar, r.works, ...r.covers, url].join('\n'),
    async () => profileCard({ name: r.name, handle: r.handle, place, bio: r.bio, avatar: await source(r.avatar), works: r.works,
      covers: (await Promise.all(r.covers.map(source))).filter((b): b is Buffer => !!b), url }));
}
