// 짧은 주소 /r/<slug> (ML-106): 영상 엔딩의 "View on Lefa" 줄이 적는 주소. 작품 하나에 slug 하나 — 같은 작품은 늘 같은 slug (비공개로 내렸다가 다시 공개해도).
// 만드는 곳은 둘, 모두 주인만: 자기 Media Lab 프로젝트를 열 때 (media-project-save의 publicWorkLink — 목록에 나오는 공개 작품일 때만)와 QR 라벨 화면. 남의 요청 · 공개 화면은 만들지 않는다.
// 창작자 공간(0076)부터 프로필 · 시리즈 · 전시에도 만든다 (QR 라벨 화면, loaders/studio-portfolio-labels).
// 여는 곳(/r/<slug>)은 대상이 지금 공개일 때만 그 화면으로 보낸다. 아니면 없는 slug와 똑같이 Page not found (slug가 있다는 것도 알리지 않는다).
// 누르기 · 방문 수 · IP · 브라우저는 남기지 않는다 (주인이 고른 그냥 이동 — 새 개인정보 없음)
import { randomInt } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from './db';
import { SHORT_LINKS } from './short-link-config';
import { creatorSpaceOn } from './creator-space';
import { projectPublic, suspended } from './visibility';

type Exec = Pick<typeof db, 'execute'>;
const { alphabet } = SHORT_LINKS;

/** 받을 수 있는 slug의 모양 (DB를 보기 전에 거른다) */
export const SLUG_PATTERN = new RegExp(`^[${alphabet}]{${SHORT_LINKS.length},${SHORT_LINKS.longLength}}$`);

/** 쓰지 않는 slug: 통째로 예약된 낱말이거나 막은 낱말이 들어 있다 */
export const isReservedSlug = (slug: string): boolean =>
  (SHORT_LINKS.reserved as readonly string[]).includes(slug) || SHORT_LINKS.blocked.some((w) => slug.includes(w));

/** 새 slug 하나 (예약 · 막은 낱말은 다시 뽑는다). rand는 테스트가 바꾼다 */
export function newSlug(length: number = SHORT_LINKS.length, rand: (n: number) => number = randomInt): string {
  for (let i = 0; i < 100; i++) {
    const s = Array.from({ length }, () => alphabet[rand(alphabet.length)]).join('');
    if (!isReservedSlug(s)) return s;
  }
  throw new Error('could not draw a short link slug');
}

/**
 * 겹치지 않는 slug를 찾을 때까지 tryInsert를 부른다 (null = 그 slug가 이미 있다). 처음 몇 번은 처음 길이, 그 뒤로는 한 글자 더.
 * 다 겹치면 null (부르는 쪽이 이번에는 긴 주소로)
 */
export async function withFreshSlug<T>(tryInsert: (slug: string) => Promise<T | null>, gen: (length: number) => string = newSlug): Promise<T | null> {
  for (let i = 0; i < SHORT_LINKS.maxTries; i++) {
    const r = await tryInsert(gen(i < SHORT_LINKS.shortTries ? SHORT_LINKS.length : SHORT_LINKS.longLength));
    if (r !== null) return r;
  }
  return null;
}

/**
 * 이 작품의 slug (없으면 만든다). 같은 작품에 두 요청이 함께 와도 줄은 하나다: work_id가 유일하고, 겹친 insert는 아무것도 하지 않은 뒤 먼저 만든 것을 읽는다.
 * 부르는 쪽이 작품 주인 · 공개 상태를 이미 확인했다 (publicWorkLink)
 */
export async function ensureShortLink(workId: string, ownerId: string, x: Exec = db, gen?: (length: number) => string): Promise<string | null> {
  const existing = async () => ((await x.execute(sql`select slug from short_links where work_id = ${workId}`)) as unknown as { slug: string }[])[0]?.slug ?? null;
  const have = await existing();
  if (have) return have;
  return withFreshSlug(async (slug) => {
    const [r] = await x.execute(sql`insert into short_links (slug, work_id, owner_id) values (${slug}, ${workId}, ${ownerId}) on conflict do nothing returning slug`) as unknown as { slug: string }[];
    // 아무것도 넣지 않았으면: 같은 작품을 다른 요청이 먼저 만들었거나(그것을 쓴다) slug가 겹쳤다(null — 다시 뽑는다)
    return r?.slug ?? await existing();
  }, gen);
}

/** 작품이 아닌 대상 (0076, CREATOR_SPACE_ENABLED). profile의 id는 사용자 id */
export type ShortLinkKind = 'profile' | 'series' | 'exhibition';

/** 작품이 아닌 대상의 slug (없으면 만든다). 대상 하나에 slug 하나. 부르는 쪽이 주인 · 공개 상태를 이미 확인했다 */
export async function ensureTargetLink(kind: ShortLinkKind, targetId: string, ownerId: string, x: Exec = db, gen?: (length: number) => string): Promise<string | null> {
  const existing = async () => ((await x.execute(sql`select slug from short_links where target_kind = ${kind} and target_id = ${targetId}`)) as unknown as { slug: string }[])[0]?.slug ?? null;
  const have = await existing();
  if (have) return have;
  return withFreshSlug(async (slug) => {
    const [r] = await x.execute(sql`insert into short_links (slug, target_kind, target_id, owner_id) values (${slug}, ${kind}, ${targetId}, ${ownerId}) on conflict do nothing returning slug`) as unknown as { slug: string }[];
    return r?.slug ?? await existing();
  }, gen);
}

/**
 * /r/<slug>가 보낼 화면 경로: 대상이 지금 공개일 때만. 아니면 없는 slug와 똑같이 null.
 * 작품은 목록에 나오는 공개 작품. 그 밖(창작자 공간이 켜져 있을 때만)은 정지되지 않은 사람의 — 핸들이 있는 프로필 · 전체 공개 시리즈 · 관람 화면을 연 전체 공개 전시
 */
export async function shortLinkTarget(slug: string, x: Exec = db): Promise<string | null> {
  const s = slug.toLowerCase(); // 영상의 주소를 대문자로 친 경우
  if (!SLUG_PATTERN.test(s)) return null;
  const one = async <T>(q: ReturnType<typeof sql>) => ((await x.execute(q)) as unknown as T[])[0];
  const link = await one<{ kind: string; id: string | null }>(sql`select target_kind as kind, target_id as id from short_links where slug = ${s}`);
  if (!link) return null;
  if (link.kind === 'project') {
    const r = await one<{ id: string }>(sql`select w.id from short_links sl join projects w on w.id = sl.work_id and w.owner_id = sl.owner_id
      where sl.slug = ${s} and ${projectPublic('w')}`);
    return r ? `/projects/${r.id}` : null;
  }
  if (!creatorSpaceOn()) return null;
  // target_id에는 FK가 없으니 대상이 있고 링크를 만든 사람의 것인지 join으로 확인한다
  const r = await one<{ handle: string | null }>(sql`select p.handle from short_links sl join profiles p on p.user_id = sl.owner_id
    where sl.slug = ${s} and not p.public_hold and not ${suspended(sql`sl.owner_id`)} and ${
    link.kind === 'profile' ? sql`sl.target_id = sl.owner_id and p.handle is not null`
      : link.kind === 'series' ? sql`p.handle is not null and exists (select 1 from series t where t.id = sl.target_id and t.owner_id = sl.owner_id and t.visibility = 'public')`
        : sql`exists (select 1 from exhibitions t where t.id = sl.target_id and t.owner_id = sl.owner_id and t.visibility = 'public' and t.mode = 'page')`}`);
  if (!r) return null;
  return link.kind === 'profile' ? `/@${r.handle}` : link.kind === 'series' ? `/@${r.handle}/series/${link.id}` : `/exhibitions/${link.id}`;
}
