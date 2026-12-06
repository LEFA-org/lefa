// Studio › Analytics 보고서 CSV (S3 · ANL-08): 지금 보고 있는 탭 · 기간 그대로. 정책은 docs/analytics-events.md "보고서 내보내기"
// 화면 로더(loaders/studio-stats)가 돌려준 것만 쓴다 — 서버가 이미 5 미만을 묶고 뺀 숫자라, 화면이 숨기는 숫자는 파일에도 없다.
// 방문자 키 · IP · 계정 id는 로더 결과에도 없고 여기서도 쓰지 않는다. 날은 UTC
import type { load } from '../loaders/studio-stats';

type Data = Awaited<ReturnType<typeof load>>;
type Pair = { n: number; prev: number | null };
type Cell = string | number | null;

const TAB_LABEL: Record<Data['tab'], string> = { overview: 'Overview', works: 'Works', sources: 'Sources', links: 'Link clicks', countries: 'Countries', parts: 'Parts', invites: 'Invites' };
const SOURCE_NAME: Record<string, string> = { direct: 'Direct', lefa: 'From Lefa', invite: 'Invite links' };
const SMALL_NOTE = 'Fewer than 5 — not shown';

/** 한 칸: 숫자는 그대로, 글은 따옴표로 감싸고 = + - @로 시작하면 앞에 '를 붙인다 (스프레드시트가 수식으로 읽지 않게) */
function cell(v: Cell): string {
  if (v === null) return '';
  if (typeof v === 'number') return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) || s !== v ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 보고서 CSV (UTF-8 BOM — Excel이 한국어 · 일본어 제목을 깨뜨리지 않게) 와 파일 이름 */
export function analyticsCsv(d: Data, today = new Date().toISOString().slice(0, 10)): { csv: string; filename: string } {
  const cmp = d.compare && d.tab !== 'invites';
  const head = ['section', 'item', 'detail', 'value', ...(cmp ? ['previous_period'] : [])];
  const out: Cell[][] = [];
  const row = (section: string, item: string, detail: string, value: Cell, prev?: number | null) => out.push([section, item, detail, value, ...(cmp ? [prev ?? null] : [])]);
  const pair = (section: string, item: string, p: Pair, detail = '') => row(section, item, detail, p.n, p.prev);
  const note = (text: string) => row('Note', text, '', null);

  // 머리: 무엇 · 언제
  const w = d.work;
  row('Report', 'Lefa Analytics', w ? `Work: ${w.work.title}` : TAB_LABEL[d.tab], null);
  if (d.tab === 'invites') row('Report', 'Period', d.invites?.since ? `All time, since ${d.invites.since.slice(0, 10)} (UTC)` : 'All time', null);
  else {
    row('Report', 'Period (UTC)', `${d.period.from} to ${d.period.to}`, null);
    if (cmp) row('Report', 'Compared with (UTC)', `${d.period.prevFrom} to ${d.period.prevTo}`, null);
  }
  row('Report', 'Made (UTC)', today, null);
  note('Lefa counts these itself. Each browser counts once a day, and IP addresses aren’t stored. Your own visits and bots aren’t counted. As on the screen, numbers under 5 for a country, site, campaign or invite link are combined or left out.');

  type Src = NonNullable<Data['overview']>['sources'];
  const sources = (s: Src, section = 'Sources') => {
    if (s.direct.n || s.direct.prev) pair(section, 'Direct', s.direct);
    for (const r of s.rows) pair(section, SOURCE_NAME[r.key] ?? r.key, r);
    if (s.grouped) row(section, 'Other sites, combined', `${s.grouped.count} sites with fewer than 5 visits each`, s.grouped.n);
    if (s.unknown.n || s.unknown.prev) pair(section, 'Unknown source', s.unknown);
    if (s.hidden) note('Some visits aren’t shown. Too few came from those sites to show, even added together.');
  };
  type Ctr = NonNullable<Data['countries']>;
  const countries = (c: Ctr) => {
    if (!c.available && c.total > 0) { note('Countries aren’t available yet.'); return; }
    for (const r of c.rows) pair('Countries', r.key, r, 'ISO country code');
    if (c.grouped) row('Countries', 'Countries, combined', `${c.grouped.count} countries with fewer than 5 visits each`, c.grouped.n);
    if (c.notKnown.n || c.notKnown.prev) pair('Countries', 'Not known', c.notKnown);
    if (c.hidden) note('Some visits aren’t shown. Too few came from those countries to show, even added together.');
  };
  const series = (section: string, s: { day: string; n: number; prev: number }[]) => { for (const x of s) row(section, x.day, '', x.n, x.prev); };
  type Items = NonNullable<Data['works']>['items'];
  const items = (section: string, list: Items) => {
    for (const it of list) {
      const name = it.title || (it.kind === 'post' ? 'Post' : 'Work');
      row(section, name, `${it.kind === 'project' ? 'Work' : 'Post'} · Views`, it.views.n, it.views.prev);
      row(section, name, 'Link clicks', it.linkClicks); row(section, name, 'Shares', it.shares);
      if (it.kind === 'project') row(section, name, 'Parts exports', it.partsExports);
      row(section, name, 'Saves', it.saves);
    }
  };
  type Links = NonNullable<Data['links']>['links'];
  const links = (list: Links) => {
    for (const l of list) {
      const name = l.status === 'removed' ? 'Removed link' : l.label;
      const on = l.on.kind === 'profile' ? 'Your profile' : l.on.title ?? '';
      row('Links', name, [l.host, on].filter(Boolean).join(' · '), l.n, l.prev);
      if (l.allTime !== null) row('Links', name, 'All time', l.allTime);
    }
  };

  if (w) {
    const k = w.kpis;
    for (const [key, label] of [['views', 'Views'], ['linkClicks', 'Link clicks'], ['shares', 'Shares'], ['partsOpened', 'Parts list opened'], ['partsExports', 'Parts list exports'], ['partsXml', 'Wanted List (XML)'], ['partsCsv', 'CSV']] as const) pair('Totals', label, k[key]);
    series('Views by day', w.series);
    links(w.links);
    for (const s of w.shares) row('Shares by method', s.method, '', s.n);
    sources(w.sources, 'Top sources');
  } else if (d.overview) {
    const o = d.overview; const k = o.kpis;
    for (const [key, label] of [['views', 'Views'], ['linkClicks', 'Link clicks'], ['shares', 'Shares'], ['partsExports', 'Parts list exports']] as const) pair('Totals', label, k[key]);
    for (const [key, label] of [['saves', 'Saves'], ['likes', 'Likes'], ['comments', 'Comments'], ['followers', 'New followers']] as const) pair('Reactions', label, o.reactions[key]);
    series('Views by day', o.series);
    sources(o.sources);
    countries(o.countries);
    items('Works and posts', o.items);
  } else if (d.works) items('Works', d.works.items);
  else if (d.sources) {
    sources(d.sources.sources);
    const c = d.sources.campaigns;
    for (const r of c.rows) pair('Campaigns', r.campaign, r, [r.source ?? 'unknown', r.medium].filter(Boolean).join(' · '));
    if (c.grouped) row('Campaigns', 'Campaigns, combined', `${c.grouped.count} campaigns with fewer than 5 visits each`, c.grouped.n);
    pair('Campaigns', 'No campaign tag', c.untagged);
    if (c.hidden) note('Some campaigns aren’t shown. Too few visits came from them to show, even added together.');
  } else if (d.links) {
    const k = d.links.kpis;
    for (const [key, label] of [['linkClicks', 'Link clicks'], ['linkClicksWork', 'From work pages'], ['linkClicksProfile', 'From your profile'], ['views', 'Views']] as const) pair('Totals', label, k[key]);
    series('Clicks by day', d.links.series);
    links(d.links.links);
    note('A click isn’t a sale: it means someone left Lefa through your link.');
  } else if (d.countries) countries(d.countries);
  else if (d.parts) {
    const k = d.parts.kpis;
    for (const [key, label] of [['partsOpened', 'Parts list opened'], ['partsExports', 'Exports'], ['partsXml', 'Wanted List (XML)'], ['partsCsv', 'CSV']] as const) pair('Totals', label, k[key]);
    for (const p of d.parts.works) { row('By work', p.title, 'Opened', p.opened); row('By work', p.title, 'Wanted List (XML)', p.xml); row('By work', p.title, 'CSV', p.csv); row('By work', p.title, 'Exports', p.exports.n, p.exports.prev); }
    note('An export isn’t a purchase.');
  } else if (d.invites) {
    const v = d.invites; const k = v.kpis;
    const total = (label: string, g: { n: number; hidden: boolean }) => row('Totals', label, g.hidden ? 'Numbers under 5 aren’t added to this total' : '', g.n === 0 && g.hidden ? SMALL_NOTE : g.n);
    total('Opened', k.opened); total('Signed up', k.signedUp); total('Published a first work', k.firstWork);
    const num = (x: number | null) => (x === null ? SMALL_NOTE : x);
    for (const l of v.links) {
      row('Invite links', l.name, `${l.path} · made ${l.createdAt.slice(0, 10)} · ${l.state}`, null);
      row('Invite links', l.name, 'Opened', num(l.opened)); row('Invite links', l.name, 'Signed up', num(l.signedUp)); row('Invite links', l.name, 'Published a first work', num(l.firstWork));
    }
  }

  const csv = `\uFEFF${[head, ...out].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
  const range = d.tab === 'invites' ? `all-time-${today}` : `${d.period.from}_${d.period.to}`;
  return { csv, filename: `lefa-analytics-${w ? 'work' : d.tab}-${range}.csv` };
}
