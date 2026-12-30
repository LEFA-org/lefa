// 공개 승인 (계약 §2.1) — 읽는 쪽. 승인본을 내보내는 화면 · 파일 · OG · sitemap · 랜딩은 모두 여기의 같은 규칙(publicationLive)을 쓴다.
// 승인본은 제출할 때 얼린 snapshot과 그것이 쓰는 파일(media_ids)뿐이다. 지금 작품 · 프로필의 값은 "아직 내보내도 되는가"를 보는 데만 쓰고 더 넓히지 않는다.
// 쓰는 쪽(제출 · 검토 · 철회)은 lib/publication-write
import { sql, type SQL } from 'drizzle-orm';
import type { ProfileLink } from '@lefa/db';
import { headers, notFound, redirect } from '../request';
import type { Viewer } from './auth';
import { isParticipant } from './cbt-access';
import { db } from './db';
import { PUBLICATION } from './publication-config';
import { gated, phase, siteOf } from './service-phase';
import { mediaUrl } from './storage';
import type { StoryBlockContent } from './story-config';
import { blockedBetween, isListedProject, profileHeld, projectConsentable, projectInLists, suspended } from './visibility';

export type Shot = { mediaId: string; width: number | null; height: number | null; credit: string | null };
export type SnapshotViewer = { revisionId: string; camera: unknown; showcase: unknown };
/** 작품 스냅샷. 원본 모델 · 파일 이름 · 해시 · 설명서 · 부품 · 메모 · 일지 · 이메일은 담지 않는다 */
export type WorkSnapshot = {
  title: string; description: string; author: { name: string } | null; method?: 'physical' | 'digital' | 'hybrid';
  images: Shot[]; video: (Shot & { posterId: string | null }) | null;
  story: { blocks: StoryBlockContent[]; posters: Record<string, string> } | null; viewer: SnapshotViewer | null;
};
export type CreatorSnapshot = { name: string; bio: string; links: ProfileLink[]; avatarId: string | null };

export const isUuidLike = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** 살아 있는 승인본인가 (publications 별칭). public_hold는 보지 않는다 */
export const publicationLive = (alias = 'pu'): SQL => {
  const a = sql.raw(alias);
  return sql`(${a}.status = 'approved'
    and exists (select 1 from users lu where lu.id = ${a}.owner_id and lu.deleted_at is null) and not ${suspended(sql`${a}.owner_id`)}
    and case when ${a}.target_kind = 'work' then exists (select 1 from projects lp where lp.id = ${a}.target_id and lp.owner_id = ${a}.owner_id and ${projectConsentable('lp')})
      else ${a}.target_id = ${a}.owner_id end)`;
};

/**
 * 이 승인본(또는 미리 보는 제출본)의 3D를 내보낼 수 있는가: 동의가 있고, 얼린 버전이 그 작품의 ready 버전이고, 주인이 3D 보기를 누구에게나 열어 둔 채일 때.
 * 나중에 3D 보기를 좁히면 승인본에서도 바로 빠진다
 */
export const viewerServable = (alias = 'pu'): SQL => {
  const a = sql.raw(alias);
  return sql`(${a}.consent->>'viewerCopy' = 'true' and exists (select 1 from revisions vr join projects vp on vp.id = vr.project_id
    where vp.id = ${a}.target_id and vr.id::text = ${a}.snapshot->'viewer'->>'revisionId' and vr.status = 'ready' and vr.package_key is not null and vp.permissions->>'viewModel' = 'everyone'))`;
};

/** 참여자(운영자 포함)인가 */
export const insider = async (viewer: Viewer | null): Promise<boolean> => !!viewer && isParticipant(viewer);

/**
 * 공개 화면(/projects/:id · /@handle)에서 이 사람에게 승인본만 보여야 하는 때 (계약 §1.1 · §1.3).
 * null = 보통 화면. 값 = 그 승인본만 보인다. CBT · 닫힘의 비참여자는 승인본이 없으면 404.
 * CBT의 main은 승인본이 있으면 누구에게나 승인본, 없으면 참여자는 beta의 같은 주소로, 그 밖은 404
 */
export async function approvedOnly<T>(viewer: Viewer | null, live: () => Promise<T | null>, path: string, sp: Record<string, string | undefined>): Promise<T | null> {
  const main = phase() === 'CBT' && siteOf(await headers()) === 'main';
  if (!main && !gated()) return null;
  const inside = await insider(viewer);
  if (!main && inside) return null;
  const found = await live();
  if (found) return found;
  if (inside) {
    const query = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => e[1] !== undefined)).toString();
    redirect(`${process.env.BETA_URL!.replace(/\/$/, '')}${path}${query ? `?${query}` : ''}`);
  }
  return notFound();
}

export const isBlocked = async (viewerId: string | null, ownerId: string): Promise<boolean> =>
  !!viewerId && viewerId !== ownerId && ((await db.execute(sql`select 1 where ${blockedBetween(viewerId, sql`${ownerId}::uuid`)}`)) as unknown as unknown[]).length > 0;

export const publicFileUrl = (pubId: string, mediaId: string) => `/api/public/files/${pubId}/${mediaId}`;
export const publicModelBase = (pubId: string) => `/api/public/files/${pubId}/model`;

export type LiveWork = { id: string; ownerId: string; projectId: string; snapshot: WorkSnapshot; listed: boolean; viewable: boolean; handle: string | null; held: boolean };
/** 작품의 살아 있는 승인본 */
export async function liveWork(projectId: unknown): Promise<LiveWork | null> {
  if (!isUuidLike(projectId)) return null;
  const [r] = await db.execute(sql`select pu.id, pu.owner_id, pu.target_id, pu.snapshot, pr.visibility, ${viewerServable()} as viewable,
      (select p.handle from profiles p where p.user_id = pu.owner_id) as handle, pr.public_hold as held
    from publications pu join projects pr on pr.id = pu.target_id where pu.target_kind = 'work' and pu.target_id = ${projectId} and ${publicationLive()}`) as unknown as { id: string; owner_id: string; target_id: string; snapshot: WorkSnapshot; visibility: string; viewable: boolean; handle: string | null; held: boolean }[];
  return r ? { id: r.id, ownerId: r.owner_id, projectId: r.target_id, snapshot: r.snapshot, listed: isListedProject('published', r.visibility), viewable: r.viewable, handle: r.handle, held: r.held } : null;
}

export type LiveCreator = { id: string; ownerId: string; snapshot: CreatorSnapshot; handle: string | null };
/** 전시관의 살아 있는 승인본 */
export async function liveCreator(userId: unknown): Promise<LiveCreator | null> {
  if (!isUuidLike(userId)) return null;
  const [r] = await db.execute(sql`select pu.id, pu.owner_id, pu.snapshot, (select p.handle from profiles p where p.user_id = pu.owner_id) as handle
    from publications pu where pu.target_kind = 'creator' and pu.target_id = ${userId} and ${publicationLive()}`) as unknown as { id: string; owner_id: string; snapshot: CreatorSnapshot; handle: string | null }[];
  return r ? { id: r.id, ownerId: r.owner_id, snapshot: r.snapshot, handle: r.handle } : null;
}

export type PublicStoryFile = { id: string; url: string; width: number | null; height: number | null; video: boolean; poster: string | null };
/** 스냅샷이 가리키는 파일의 주소 (내 파일만). url(id, key)가 승인본 · 미리보기의 차이, posters = 동영상 id → 첫 화면 id */
export async function snapshotFiles(ownerId: string, ids: string[], posters: Record<string, string>, url: (id: string, key: string) => string): Promise<Record<string, PublicStoryFile>> {
  if (!ids.length) return {};
  const rows = await db.execute(sql`select m.id, m.storage_key as key, m.mime, m.width, m.height from media m
    where m.owner_id = ${ownerId} and m.id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`) as unknown as { id: string; key: string; mime: string; width: number | null; height: number | null }[];
  const keys = new Map(rows.map((r) => [r.id, r.key]));
  return Object.fromEntries(rows.map((r) => {
    const poster = posters[r.id];
    return [r.id, { id: r.id, url: url(r.id, r.key), width: r.width, height: r.height, video: r.mime.startsWith('video/'), poster: poster && keys.has(poster) ? url(poster, keys.get(poster)!) : null }];
  }));
}

export type PublicationView = {
  id: string; title: string; description: string; author: { name: string; href: string | null } | null; method: WorkSnapshot['method'] | null;
  images: { url: string; width: number | null; height: number | null; credit: string | null }[];
  video: { url: string; poster: string | null; width: number | null; height: number | null; credit: string | null } | null;
  story: { blocks: StoryBlockContent[]; files: Record<string, PublicStoryFile> } | null;
  viewer: { base: string; camera: unknown; showcase: unknown } | null;
};

const postersOf = (s: WorkSnapshot): Record<string, string> => ({ ...s.story?.posters, ...(s.video?.posterId ? { [s.video.mediaId]: s.video.posterId } : {}) });
/** 이 스냅샷이 내보내는 파일 전부 (publications.media_ids) — 서버가 만든다 */
export const snapshotMediaIds = (s: WorkSnapshot): string[] => [...new Set([
  ...Object.values(postersOf(s)),
  ...s.images.map((i) => i.mediaId), ...(s.video ? [s.video.mediaId] : []),
  ...(s.story ? s.story.blocks.flatMap((b) => [...(b.data.points ?? []).map((p) => p.mediaId), b.data.beforeMediaId, b.data.afterMediaId, b.data.mediaId]) : []),
].filter((x): x is string => !!x))];

/** 스냅샷 → 화면이 받는 모양 */
export async function snapshotView(ownerId: string, s: WorkSnapshot, o: { id: string; authorHref: string | null; url: (mediaId: string, key: string) => string; viewerBase: string | null }): Promise<PublicationView> {
  const files = await snapshotFiles(ownerId, snapshotMediaIds(s), postersOf(s), o.url);
  const video = s.video && files[s.video.mediaId];
  return {
    id: o.id, title: s.title, description: s.description, method: s.method ?? null,
    author: s.author ? { name: s.author.name, href: o.authorHref } : null,
    images: s.images.flatMap((i) => (files[i.mediaId] ? [{ url: files[i.mediaId]!.url, width: i.width, height: i.height, credit: i.credit }] : [])),
    video: s.video && video ? { url: video.url, poster: video.poster, width: s.video.width, height: s.video.height, credit: s.video.credit } : null,
    story: s.story ? { blocks: s.story.blocks, files } : null, // 파일 목록에는 승인한 것만 있다
    viewer: s.viewer && o.viewerBase ? { base: o.viewerBase, camera: s.viewer.camera, showcase: s.viewer.showcase } : null,
  };
}

/** 방문자가 보는 승인본 (/projects/:id). 작가 링크는 승인된 전시관이 있거나, 게이트가 없는 단계에서 전시관이 보류가 아닐 때만 */
export async function workPublication(w: LiveWork): Promise<PublicationView & { listed: boolean }> {
  const link = w.snapshot.author && w.handle && (await liveCreator(w.ownerId) || (!gated() && !(await held(w.ownerId))));
  const view = await snapshotView(w.ownerId, w.snapshot, { id: w.id, authorHref: link ? `/@${w.handle}` : null, url: (id) => publicFileUrl(w.id, id), viewerBase: w.viewable ? publicModelBase(w.id) : null });
  return { ...view, listed: w.listed };
}
export const held = async (userId: string): Promise<boolean> => ((await db.execute(sql`select 1 where ${profileHeld(sql`${userId}::uuid`)}`)) as unknown as unknown[]).length > 0;

export type PublicCard = { title: string; image: string; href: string; author?: string; credit?: string };
export type GalleryCard = PublicCard & { id: string; method: WorkSnapshot['method'] | null };
/** 승인작 카드 (대표 이미지가 있는 것만, 최근 승인 순). 링크 공개는 목록에 넣지 않는다 */
export async function cardsOf(ownerId?: string, limit: number = PUBLICATION.galleryWorks): Promise<(GalleryCard & { mediaId: string })[]> {
  const rows = await db.execute(sql`select pu.id, pu.target_id, pu.snapshot from publications pu join projects pr on pr.id = pu.target_id
    where pu.target_kind = 'work' and ${publicationLive()} and ${projectInLists()} ${ownerId ? sql`and pu.owner_id = ${ownerId} and jsonb_typeof(pu.snapshot->'author') = 'object'` : sql``}
      and (jsonb_array_length(pu.snapshot->'images') > 0 or pu.snapshot->'video'->>'posterId' is not null)
    order by pu.reviewed_at desc nulls last limit ${limit}`) as unknown as { id: string; target_id: string; snapshot: WorkSnapshot }[];
  return [...rows].map(({ id, target_id, snapshot: s }) => {
    const first = s.images[0]; const mediaId = first?.mediaId ?? s.video!.posterId!;
    return { id: target_id, mediaId, title: s.title, method: s.method ?? null, image: publicFileUrl(id, mediaId), href: `/projects/${target_id}`,
      ...(s.author ? { author: s.author.name } : {}), ...(first?.credit ?? s.video?.credit ? { credit: (first?.credit ?? s.video?.credit)! } : {}) };
  });
}
/** 랜딩에 보일 승인작 */
export async function publicFeatured(): Promise<PublicCard[]> {
  return (await cardsOf(undefined, PUBLICATION.featured)).map(({ id: _, mediaId: _m, method: _k, ...c }) => c);
}

export type PublicCreatorView = { id: string; handle: string | null; name: string; bio: string; links: ProfileLink[]; avatar: string | null; works: GalleryCard[] };
/** 방문자가 보는 승인 전시관. 스토리 · 전시 구성(CREATOR_SPACE)은 담지 않는다 — 승인한 것은 이름 · 소개 · 링크 · 사진과 승인작뿐 */
export async function creatorPublication(c: LiveCreator): Promise<PublicCreatorView> {
  const s = c.snapshot;
  return { id: c.ownerId, handle: c.handle, name: s.name, bio: s.bio, links: s.links, avatar: s.avatarId ? publicFileUrl(c.id, s.avatarId) : null, works: (await cardsOf(c.ownerId)).map(({ mediaId: _, ...w }) => w) };
}

/** 주인의 미리보기 주소 (/files) */
export const ownerFileUrl = (_id: string, key: string) => mediaUrl(key);

/**
 * 짧은 주소(/r/:slug)의 대상이 승인본으로 열리는가: 작품은 /projects/:id, 프로필은 /@handle (시리즈 · 전시는 승인 대상이 아니다).
 * 승인본이 없으면 null (slug가 있다는 것도 알리지 않는다). heldOnly = 열린 단계: 공개 보류한 대상만 (나머지는 보통 규칙 그대로)
 */
export async function approvedShortLink(slug: string, heldOnly: boolean): Promise<string | null> {
  const [link] = await db.execute(sql`select target_kind as kind, coalesce(work_id, target_id) as id, owner_id from short_links where slug = ${slug.toLowerCase()}`) as unknown as { kind: string; id: string; owner_id: string }[];
  if (link?.kind === 'project') {
    const w = await liveWork(link.id);
    return w?.ownerId === link.owner_id && w.listed && (!heldOnly || w.held) ? `/projects/${link.id}` : null;
  }
  if (link?.kind !== 'profile' || link.id !== link.owner_id) return null;
  const c = await liveCreator(link.id);
  return c?.handle && (!heldOnly || await held(link.id)) ? `/@${c.handle}` : null;
}
