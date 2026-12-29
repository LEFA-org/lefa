import { sql, type SQL } from 'drizzle-orm';
import { isUuid } from '@api/lib/analytics-events';
import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { db } from '@api/lib/db';
import { exhibitionView } from '@api/lib/exhibitions';
import { ensureShortLink, ensureTargetLink } from '@api/lib/short-links';
import { shortAddress, siteHost, siteOrigin } from '@api/lib/site-host';
import { mediaUrl } from '@api/lib/storage';
import { projectPublic, studioWork, suspended } from '@api/lib/visibility';
import { headers, notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

export const LABEL_KINDS = ['project', 'profile', 'exhibition', 'series', 'poster'] as const;
export type LabelKind = (typeof LABEL_KINDS)[number];

type Row = {
  id: string; title: string; blurb: string; open: boolean; cover: string | null;
  year?: number | null; physical?: boolean; starts?: string | null; ends?: string | null; venue?: string | null;
};

const rows = async (q: SQL) => (await db.execute(q)) as unknown as Row[];

/** 내 것만 읽는다. open = 지금 로그인 없이 열리는가 (lib/short-links의 shortLinkTarget과 같은 조건) */
function mine(kind: LabelKind, uid: string): Promise<Row[]> {
  const live = sql`not ${suspended(sql`${uid}::uuid`)}`;
  if (kind === 'project') return rows(sql`select pr.id, pr.title, pr.description as blurb, ${projectPublic()} as open,
      extract(year from pr.published_at)::int as year, pr.current_revision_id is null as physical,
      (select m.storage_key from media m where m.id = coalesce(pr.published_cover_media_id, pr.cover_media_id)) as cover
    from projects pr where pr.owner_id = ${uid} and pr.status <> 'archived' and ${studioWork()} order by coalesce(pr.published_at, pr.updated_at) desc limit 200`);
  // 작가 카드의 한 줄 소개: 게시한 전시관의 것(초안은 아니다), 없으면 프로필 소개
  if (kind === 'profile') return rows(sql`select p.user_id as id, p.display_name as title, coalesce(nullif(po.published->>'tagline', ''), p.bio) as blurb,
      (p.handle is not null and ${live}) as open, null as cover
    from profiles p left join portfolios po on po.user_id = p.user_id where p.user_id = ${uid}`);
  if (kind === 'series') return rows(sql`select t.id, t.title, t.intro as blurb, (t.visibility = 'public' and p.handle is not null and ${live}) as open, null as cover
    from series t join profiles p on p.user_id = t.owner_id where t.owner_id = ${uid} order by t.created_at desc`);
  return rows(sql`select t.id, t.title, t.intro as blurb, (t.visibility = 'public' and t.mode = 'page' and ${live}) as open, null as cover,
      t.starts_on::text as starts, t.ends_on::text as ends, t.venue
    from exhibitions t where t.owner_id = ${uid} order by t.starts_on desc nulls last, t.created_at desc`);
}

// Studio › QR 라벨 · 작가 카드 (?kind=project|profile|exhibition|series&id=). 내 것만 — 남의 id는 404.
// poster는 전시 포스터 — 대상 · 공개 조건 · 짧은 주소는 exhibition과 같다.
// 짧은 주소는 지금 공개인 대상에만 만든다. 공개가 아니면 내용 미리보기만 주고 주소 · QR은 없다
export async function load({ sp }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const kind = LABEL_KINDS.find((k) => k === (sp.kind ?? 'project')) ?? notFound();
  const id = kind === 'profile' ? undefined : sp.id || undefined;
  const v = await requireViewer(`/studio/portfolio/labels?kind=${kind}${id && isUuid(id) ? `&id=${id}` : ''}`);
  if (id && !isUuid(id)) notFound();
  const target = kind === 'poster' ? 'exhibition' : kind;
  const all = await mine(target, v.id);
  if (id && !all.some((r) => r.id === id)) notFound();
  const picked = id ? all.find((r) => r.id === id)! : all.find((r) => r.open) ?? null;
  let link: { url: string; text: string } | null = null;
  if (picked?.open) {
    const slug = target === 'project' ? await ensureShortLink(picked.id, v.id) : await ensureTargetLink(target, picked.id, v.id);
    if (slug) {
      const h = await headers();
      link = { url: `${siteOrigin(h)}/r/${slug}`, text: shortAddress(siteHost(h), slug) };
    }
  }
  const name = ((await db.execute(sql`select display_name from profiles where user_id = ${v.id}`)) as unknown as { display_name: string }[])[0]?.display_name ?? '';
  const cover = (r: Row) => (r.cover ? mediaUrl(r.cover) : null);
  return {
    kind,
    name,
    // 고를 수 있는 것은 공개한 것 (지금 고른 것은 공개가 아니어도 보인다)
    targets: all.filter((r) => r.open || r.id === picked?.id).map((r) => ({ id: r.id, title: r.title, coverUrl: cover(r), open: r.open })),
    selected: picked && {
      id: picked.id, title: picked.title, open: picked.open, blurb: picked.blurb.replace(/\s+/g, ' ').trim(), coverUrl: cover(picked),
      year: picked.year ?? null, physical: !!picked.physical, starts: picked.starts ?? null, ends: picked.ends ?? null, venue: picked.venue ?? '',
    },
    link,
    poster: kind === 'poster' && picked ? await posterOf(v.id, picked.id) : null,
  };
}

/** 포스터에 넣는 것 — 방문자가 관람 페이지에서 보는 것만 (비공개 · 링크 공개 · 초안 · 숨김 작품은 제목 · 사진이 오지 않고, 끝난 뒤 '안내만'이면 소개 · 작품이 빈다) */
async function posterOf(uid: string, id: string) {
  const x = await exhibitionView(uid, id);
  return x && { role: x.role, intro: x.intro.replace(/\s+/g, ' ').trim(), works: x.works.map((w) => ({ title: w.title, image: w.cover?.url ?? null })) };
}
