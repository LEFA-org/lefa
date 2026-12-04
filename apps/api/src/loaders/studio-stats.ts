import { requireViewer } from '@api/lib/auth';
import { isUuid } from '@api/lib/analytics-events';
import { linkClicks, overview, partsStats, periodOf, PERIODS, sourcesTab, workDetail, works, countries } from '@api/lib/analytics';
import { invitesTab } from '@api/lib/invites';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

/** Analytics 탭 (Invites는 AN07 · 초대 링크 — 기간과 상관없이 전체) */
export const ANALYTICS_TABS = ['overview', 'works', 'sources', 'links', 'countries', 'parts', 'invites'] as const;
export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];

// Studio › Analytics (S3 · AN01 ~ AN09 · ANM01, 주소는 예전 Stats 그대로 /studio/stats): ?tab= · ?days=7|30|90 · ?compare=off · ?work=<id>. 주인만 본다
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/stats');
  const days = PERIODS.find((d) => String(d) === sp.days) ?? 30;
  const tab: AnalyticsTab = ANALYTICS_TABS.find((x) => x === sp.tab) ?? 'overview';
  const p = periodOf(days);
  const workId = tab === 'works' && sp.work ? sp.work : null;
  if (workId && !isUuid(workId)) notFound();
  const work = workId ? await workDetail(v.id, p, workId) : null;
  if (workId && !work) notFound(); // 남의 작품 · 없는 작품은 같은 404
  return {
    tab, period: p, compare: sp.compare !== 'off', handle: v.handle, viewerId: v.id,
    overview: tab === 'overview' ? await overview(v.id, p) : null,
    works: tab === 'works' && !work ? await works(v.id, p) : null,
    work,
    sources: tab === 'sources' ? await sourcesTab(v.id, p) : null,
    links: tab === 'links' ? await linkClicks(v.id, p) : null,
    countries: tab === 'countries' ? await countries(v.id, p) : null,
    parts: tab === 'parts' ? await partsStats(v.id, p) : null,
    invites: tab === 'invites' ? await invitesTab(v.id) : null,
  };
}
