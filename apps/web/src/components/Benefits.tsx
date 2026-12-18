import { ArrowRight, Award, Gift, Image, Link2, Video } from 'lucide-react';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useT, type T } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { CONTACT_URL, MEDIA_LAB_URL } from '@/lib/links';
import { SoonTag } from '@/components/Founding';
import { Alert, Progress, Tag } from '@/ui';
import type { Loaded } from '@/lib/api';
import type { load } from '@api/loaders/settings';

// Settings › Benefits (S2 · Figma FND09 · FND10): Founding · 이번 달 쓴 양 · Lefa가 준 것 · 무료 한도 · 기록.
// 상태: 살아 있음 · 곧 끝남(14일 전) · 끝남 · Lefa가 거둠 · 한도 다 씀 · 혜택 없음
type B = Extract<Loaded<typeof load>, { section: 'benefits' }>;
const long = { month: 'short', day: 'numeric', year: 'numeric' } as const;
const KIND: Record<string, [string, string, typeof Video]> = {
  media_video_monthly: ['Media Lab videos', 'Turntable videos you make in Studio › Media.', Video],
  media_image_monthly: ['Media Lab images', 'Still images in any of the 4 sizes.', Image],
  founding_badge: ['Founding Creator badge', 'On your profile and next to your name on your works.', Award],
  invite_links: ['Invite links', 'How many invite links you can have running at a time (Analytics › Invites).', Link2],
};
/** 이번 달 막대 값 옆에 붙는 단위. 값("3/5")과 따로 둬서 언어마다 단위를 제 말로 쓴다 */
const METER_UNIT: Record<string, string> = { media_video_monthly: 'videos', media_image_monthly: 'images', invite_links: 'links' };
const isMedia = (kind: string) => kind === 'media_video_monthly' || kind === 'media_image_monthly';
const STATE: Record<string, [string, 'success' | 'warning' | 'neutral' | 'danger']> = { active: ['Active', 'success'], ends_soon: ['Ends soon', 'warning'], scheduled: ['Starts soon', 'neutral'], expired: ['Ended', 'neutral'], revoked: ['Removed by Lefa', 'danger'] };
const stateTag = (t: T, s: string) => { const [l, c] = STATE[s] ?? STATE.active!; return <Tag color={c} dot>{t.ctx(l, 'benefit')}</Tag>; };

export function Benefits({ d }: { d: B }) {
  const t = useT(); const { mediaLab } = useRoot(); const b = d.benefits; const f = b.founding;
  const live = f && (f.media === 'active' || f.media === 'ends_soon');
  return (
    <>
      {f ? (
        <section className="lf-panel lf-stack" style={{ gap: 4 }} aria-labelledby="ben-founding">
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
            <h3 id="ben-founding" className="lf-h2">{t('Founding Creator')}</h3>
            <span className="lf-row" style={{ gap: 12 }}>{stateTag(t, f.badge === 'revoked' ? 'revoked' : f.media ?? f.badge)}<Link href="/founding-creators" className="lf-link lf-row lf-ben-more" style={{ gap: 4, fontSize: 13 }}>{t('What you get')}<ArrowRight size={14} aria-hidden /></Link></span>
          </div>
          <p className="lf-caption">{f.endsAt ? t('Since {since} · ends {date}', { since: t.date(f.since), date: t.date(f.endsAt, long) }) : t('Since {since}', { since: t.date(f.since) })}</p>
          {f.removed && <Alert tone="danger" title={t('Your Founding Creator badge was removed')} actions={<LinkButton href={CONTACT_URL} size="sm" trailing={<ArrowRight size={14} />}>{t('Contact Lefa')}</LinkButton>}>{f.removed.message ? <>{t('From Lefa:')} “{f.removed.message}” </> : null}{t('Media Lab is back to the free plan.')}</Alert>}
          {!f.removed && f.media === 'ends_soon' && f.endsAt && <Alert tone="warning" title={t('Your Founding benefits end on {date}', { date: t.date(f.endsAt, long) })}>{t('After that, Media Lab goes back to the free plan. Files you made stay.')}</Alert>}
          {!f.removed && f.media === 'expired' && <p className="lf-caption">{t('Your limits are back to the free plan.')}</p>}
          <ul className="lf-ben-rows">
            <li><span className="lf-ben-icon lf-fnd__brand"><Award size={16} aria-hidden /></span><span className="lf-grow lf-stack" style={{ gap: 2 }}><b>{t('Founding Creator badge')}</b><span className="lf-caption">{t('On your profile and next to your name on your works.')}</span></span><span className="lf-caption">{f.badge === 'active' || f.badge === 'ends_soon' ? t('Showing') : t('Not showing')}</span></li>
            {live && b.meters.filter((m) => m.source === 'founding').map((m) => <Meter key={m.kind} m={m} />)}
          </ul>
        </section>
      ) : (
        <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="ben-none">
          <h3 id="ben-none" className="lf-h2">{t('You’re on the free plan')}</h3>
          <p className="lf-caption" style={{ fontSize: 14 }}>{mediaLab ? t('No benefits yet. Founding Creators get a badge and more Media Lab while Lefa is young.') : t('No benefits yet. Founding Creators get a badge, and more Media Lab once it opens.')}</p>
          <div><LinkButton href="/founding-creators" size="sm" trailing={<ArrowRight size={14} />}>{t('See Founding Creators')}</LinkButton></div>
        </section>
      )}

      {b.grants.length > 0 && (
        <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="ben-grants">
          <h3 id="ben-grants" className="lf-h2">{t('Granted by Lefa')}</h3>
          <ul className="lf-ben-rows">{b.grants.map((g) => {
            const [name] = KIND[g.kind] ?? [g.kind];
            const what = g.limit === null ? t(name) : g.kind === 'invite_links' ? t('Up to {n} links at a time · set by Lefa', { n: g.limit }) : g.period === 'once'
              ? t('{n} more until {date} · from Lefa', { n: g.limit, date: g.endsAt ? t.date(g.endsAt) : '' })
              : g.endsAt ? t('{n} a month until {date} · from Lefa', { n: g.limit, date: t.date(g.endsAt) }) : t('{n} a month · from Lefa', { n: g.limit });
            return <li key={g.id}><span className="lf-ben-icon"><Gift size={16} aria-hidden /></span><span className="lf-grow lf-stack" style={{ gap: 2 }}><b>{t(name)}{!mediaLab && isMedia(g.kind) && <> <SoonTag /></>}</b><span className="lf-caption">{what}</span></span>{stateTag(t, g.state)}</li>;
          })}</ul>
          {b.meters.filter((m) => m.source === 'grant').length > 0 && <ul className="lf-ben-rows">{b.meters.filter((m) => m.source === 'grant').map((m) => <Meter key={m.kind} m={m} />)}</ul>}
        </section>
      )}

      <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="ben-free">
        <h3 id="ben-free" className="lf-h2">{t('Free plan')}</h3>
        <p className="lf-caption">{t('Everyone on Lefa gets this. While a benefit is on, its limit is used instead.')}</p>
        <dl className="lf-fnd-dl">{b.free.map((m) => <FreeRow key={m.kind} kind={m.kind} limit={m.limit} />)}</dl>
        {mediaLab && b.meters.filter((m) => m.source === 'free').length > 0 && <ul className="lf-ben-rows">{b.meters.filter((m) => m.source === 'free').map((m) => <Meter key={m.kind} m={m} />)}</ul>}
      </section>

      <History d={d} />
    </>
  );
}

function FreeRow({ kind, limit }: { kind: string; limit: number }) {
  const t = useT(); const { mediaLab } = useRoot();
  return <><dt>{t(KIND[kind]?.[0] ?? kind)}</dt><dd>{t('{n} a month', { n: limit })}{!mediaLab && isMedia(kind) && <> <SoonTag /></>}</dd></>;
}

/** 한 종류의 이번 달: n of N, 막대, 다시 차는 날. 다 쓰면 빨간 막대와 안내 (FND10 "Monthly limit reached") */
function Meter({ m }: { m: B['benefits']['meters'][number] }) {
  const t = useT(); const { mediaLab } = useRoot(); const [name, sub, Icon] = KIND[m.kind] ?? [m.kind, '', Video];
  const full = m.used !== null && m.used >= m.limit;
  // Media Lab이 꺼져 있으면(MEDIA_LAB=0) 쓸 수 없는 한도라 이번 달 막대 없이 한도와 "Coming soon"만
  if (!mediaLab && isMedia(m.kind)) return (
    <li className="lf-ben-meter">
      <span className="lf-ben-icon"><Icon size={16} aria-hidden /></span>
      <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}><b>{t(name)}</b><span className="lf-caption">{t(sub)}</span></span>
      <span className="lf-row" style={{ gap: 8 }}><b>{t('{n} a month', { n: m.limit })}</b><SoonTag /></span>
    </li>
  );
  return (
    <li className="lf-ben-meter">
      <span className="lf-ben-icon"><Icon size={16} aria-hidden /></span>
      <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}><b>{t(name)}</b><span className="lf-caption">{t(sub)}</span></span>
      <span className="lf-ben-meter__bar">
        <span className="lf-row lf-row--between"><span className="lf-caption">{m.period === 'month' ? t('This month') : t('Until it ends')}</span>{m.used !== null
          ? <span><b className={full ? 'lf-ben-full' : undefined}>{t.ctx('{n} of {total}', 'meter', { n: t.num(m.used), total: t.num(m.limit) })}</b>{METER_UNIT[m.kind] && <span className="lf-caption"> {t.ctx(METER_UNIT[m.kind]!, 'meter unit')}</span>}</span>
          : <b>{t('{n} a month', { n: m.limit })}</b>}</span>
        {m.used !== null && <Progress value={Math.min(m.used, m.limit)} max={Math.max(m.limit, 1)} tone={full ? 'danger' : 'neutral'} label={t(name)} />}
        {m.resetsAt && <span className="lf-caption">{t('Resets {date}', { date: t.date(m.resetsAt) })}</span>}
        {full && <span className="lf-caption">{t('Images and downloads of videos you already made still work.')}{mediaLab && m.kind === 'media_video_monthly' && <> <Link href={MEDIA_LAB_URL} className="lf-link">{t('Make an image instead')}</Link></>}</span>}
      </span>
    </li>
  );
}

/** 기록 (FND09 History): 신청 · 승인 · 혜택 시작 · 거둠 · 끝남 — 새것 먼저 */
function History({ d }: { d: B }) {
  const t = useT();
  const label: Record<string, string> = { founding_started: 'Founding benefits started', grant_started: 'Benefit from Lefa started', revoked: 'Removed by Lefa', ended: 'Ended' };
  const items = [
    ...d.benefits.history.map((h) => ({ at: h.at, title: t.ctx(label[h.what] ?? h.what, 'benefit'), sub: h.what === 'founding_started' ? null : t(KIND[h.kind]?.[0] ?? h.kind), on: h.what === 'founding_started' || h.what === 'grant_started' })),
    ...(d.application?.decidedAt && d.application.status === 'approved' ? [{ at: d.application.decidedAt, title: t('Application approved'), sub: t('You’re a Founding Creator. Welcome!'), on: false }] : []),
    ...(d.application ? [{ at: d.application.sentAt, title: t('Application sent'), sub: null, on: false }] : []),
  ].sort((a, b) => b.at.localeCompare(a.at));
  // 같은 때 같은 줄(Founding 혜택 세 가지가 함께 끝남 등)은 한 번만
  const seen = new Set<string>(); const list = items.filter((i) => { const k = `${i.at.slice(0, 16)}|${i.title}|${i.sub ?? ''}`; if (seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return null;
  return (
    <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="ben-history">
      <h3 id="ben-history" className="lf-h2">{t('History')}</h3>
      <ol className="lf-ben-history">{list.map((i) => (
        <li key={`${i.at}${i.title}${i.sub}`} data-on={i.on || undefined}><span className="lf-grow lf-stack" style={{ gap: 2 }}><span>{i.title}</span>{i.sub && <span className="lf-caption">{i.sub}</span>}</span><time className="lf-caption" dateTime={i.at}>{t.date(i.at)}</time></li>
      ))}</ol>
    </section>
  );
}
