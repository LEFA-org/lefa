// 짧은 주소 /r/<slug> (ML-106): 영상 엔딩의 "View on Lefa" 줄이 적는 주소. 작품 하나에 slug 하나 — 같은 작품은 늘 같은 slug (비공개로 내렸다가 다시 공개해도).
// 만드는 곳은 한 곳: 작품 주인이 자기 Media Lab 프로젝트를 열 때 (media-project-save의 publicWorkLink — 목록에 나오는 공개 작품일 때만). 남의 요청 · 공개 화면은 만들지 않는다.
// 여는 곳(/r/<slug>)은 지금 목록에 나오는 공개 작품일 때만 작품 화면으로 보낸다. 아니면 없는 slug와 똑같이 Page not found (slug가 있다는 것도 알리지 않는다).
// 누르기 · 방문 수 · IP · 브라우저는 남기지 않는다 (주인이 고른 그냥 이동 — 새 개인정보 없음)
import { randomInt } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from './db';
import { SHORT_LINKS } from './short-link-config';
import { projectPublic } from './visibility';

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

/** /r/<slug>가 보낼 작품 id: 지금 목록에 나오는 공개 작품일 때만 (비공개 · 링크 공개 · 초안 · 숨김 · 정지 · 없는 slug는 모두 null) */
export async function shortLinkTarget(slug: string, x: Exec = db): Promise<string | null> {
  const s = slug.toLowerCase(); // 영상의 주소를 대문자로 친 경우
  if (!SLUG_PATTERN.test(s)) return null;
  const [r] = await x.execute(sql`select w.id from short_links sl join projects w on w.id = sl.work_id and w.owner_id = sl.owner_id
    where sl.slug = ${s} and ${projectPublic('w')}`) as unknown as { id: string }[];
  return r?.id ?? null;
}
