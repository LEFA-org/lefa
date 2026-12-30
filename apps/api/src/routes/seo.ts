// 검색엔진 (S1 · GLB-05): GET /robots.txt · GET /sitemap.xml — 웹 서버(server.mjs · Vite)가 이 두 주소를 API로 넘긴다
// sitemap에는 목록에 나오는 것만: 링크 공개 · 초안 · 비공개 · 숨김 · 정지된 사람의 것은 빠진다 (lib/visibility의 projectPublic)
import { sql } from 'drizzle-orm';
import { db } from '@api/lib/db';
import { lefaEnv } from '@api/lib/env';
import { mediaV2On } from '@api/lib/media-v2';
import { publicTemplates } from '@api/lib/media-templates-public';
import { publicationLive } from '@api/lib/publication';
import { gated, siteOf } from '@api/lib/service-phase';
import { projectPublic, suspended } from '@api/lib/visibility';

/** 한 파일에 50,000개까지 (sitemap 규격). 넘치면 최근 것부터 */
export const SITEMAP_LIMITS = { projects: 40_000, profiles: 9_000 } as const;
// /는 Explore로 보내기만 해서 뺐다. /for-creators(창작자 랜딩)는 어디에 걸지 정할 때까지 넣지 않는다 (화면도 noindex)
const STATIC_PAGES = ['/explore', '/creators', '/founding-creators', '/parts', '/about', '/help', '/terms', '/privacy', '/copyright', '/licenses'];
// Media Lab v2의 공개 화면(소개 · 템플릿 목록 · 템플릿 상세)은 MEDIA_LAB_V2가 켜져 있을 때만
const mediaV2Pages = () => (mediaV2On() ? ['/tools/media', '/tools/media/templates', ...publicTemplates().map((t) => `/tools/media/templates/${t.slug}`)] : []);
// 로그인해야 보는 곳 · 개인 화면 · 끝없이 늘어나는 검색 결과는 읽지 않게. /r/은 영상 엔딩의 짧은 주소 (작품 화면으로 보내기만 한다 — 색인은 작품 주소로)
const PRIVATE_PATHS = ['/studio', '/settings', '/library', '/notifications', '/orders', '/checkout', '/get-parts', '/connect', '/ops', '/welcome', '/reset', '/verify-email', '/search', '/api/', '/r/'];

/** 사이트 주소 — APP_URL이 있으면 그것, 없으면 브라우저가 본 주소 (routes/google과 같다) */
const origin = (req: Request) => (process.env.APP_URL ?? `${req.headers.get('x-forwarded-proto') ?? 'http'}://${req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? 'localhost:3000'}`).replace(/\/$/, '');
const xml = (s: string) => s.replace(/[&<>"']/g, (c) => `&${({ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": 'apos' } as Record<string, string>)[c]};`);
const day = (d: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export function ROBOTS(req: Request) {
  // 시험 서버(staging) · 테스터 도메인(beta)은 아무것도 색인하지 않는다
  const body = lefaEnv() === 'staging' || siteOf(req.headers) === 'beta' ? 'User-agent: *\nDisallow: /\n'
    : ['User-agent: *', 'Allow: /', ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`), '', `Sitemap: ${origin(req)}/sitemap.xml`, ''].join('\n');
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

export async function SITEMAP(req: Request) {
  const base = origin(req);
  // CBT · 닫힘의 main은 /와 승인본만 (링크 공개 승인본은 뺀다), beta는 비운다. 열린 단계는 지금 공개분 + 보류 작품의 승인본
  const closed = gated(), beta = siteOf(req.headers) === 'beta';
  const approvedWork = sql`exists (select 1 from publications pu where pu.target_kind = 'work' and pu.target_id = pr.id and pr.visibility = 'public' and ${publicationLive('pu')})`;
  const approvedCreator = sql`exists (select 1 from publications pu where pu.target_kind = 'creator' and pu.target_id = p.user_id and ${publicationLive('pu')})`;
  const listedCreator = sql`(not p.public_hold and exists (select 1 from projects pr where pr.owner_id = p.user_id and ${projectPublic()}))`;
  const [projects, profiles] = closed && beta ? [[], []] : await Promise.all([
    db.execute(sql`select pr.id, pr.updated_at from projects pr where ${closed ? approvedWork : sql`(${projectPublic()} or ${approvedWork})`}
      order by coalesce(pr.published_at, pr.updated_at) desc limit ${SITEMAP_LIMITS.projects}`) as unknown as Promise<{ id: string; updated_at: string }[]>,
    // 공개 프로필: 핸들이 있고 정지되지 않았고 목록에 나오는 작품이 있는 사람 (Creators 목록과 같은 기준)
    db.execute(sql`select p.handle, (select max(pr.updated_at) from projects pr where pr.owner_id = p.user_id and ${projectPublic()}) as updated_at
      from profiles p where p.handle is not null and not ${suspended(sql`p.user_id`)} and ${closed ? approvedCreator : sql`(${listedCreator} or ${approvedCreator})`}
      order by updated_at desc limit ${SITEMAP_LIMITS.profiles}`) as unknown as Promise<{ handle: string; updated_at: string | null }[]>,
  ]);
  const url = (path: string, lastmod: string | null = null) => `<url><loc>${xml(base + path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
  const pages = !closed ? [...STATIC_PAGES, ...mediaV2Pages()] : beta ? [] : ['/'];
  const body = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...pages.map((p) => url(p)),
    ...profiles.map((p) => url(`/@${encodeURIComponent(p.handle)}`, day(p.updated_at))),
    ...projects.map((p) => url(`/projects/${p.id}`, day(p.updated_at))),
    '</urlset>', ''].join('\n');
  // 쓸 때마다 다시 만든다 — 비공개로 바뀐 작품이 옛 목록에 남지 않게 (R12)
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, no-cache' } });
}
