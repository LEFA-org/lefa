import { ArrowLeft, ArrowRight, Award, Clapperboard, Folder, Gift, User } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { withdrawFounding } from '@/actions/founding';
import { AtAGlance, BadgePreview, SoonTag, Stepper } from '@/components/Founding';
import { FoundingTag } from '@/components/FoundingBadge';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { MEDIA_LAB_URL } from '@/lib/links';
import { title } from '@/lib/meta';
import { Alert, Progress, Tag } from '@/ui';
import { FOUNDING } from '@api/lib/founding-config';
import type { load } from '@api/loaders/founding-application';

// /founding-creators/application (S2 · Figma FND03 접수 · FND04 승인 · FND05 반려 · 중복): 내 신청 하나. 누가 정했는지는 보이지 않는다
export const clientLoader = apiClientLoader<typeof load>('founding-application');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Your application · Founding Creators');

type Data = Awaited<ReturnType<typeof load>>;
const long = { month: 'short', day: 'numeric', year: 'numeric' } as const;

export default function FoundingApplication() {
  const d = useLoaderData<typeof clientLoader>(); const t = useT(); const a = d.app;
  return (
    <main className="lf-page lf-fnd-page">
      <nav className="lf-crumbs lf-fnd-crumbs" aria-label={t('Breadcrumb')}>
        <Link href="/founding-creators" className="lf-fnd-back" aria-label={t('Back to Founding Creators')}><ArrowLeft size={18} aria-hidden /></Link>
        <Link href="/founding-creators">{t('Founding Creators')}</Link><span aria-hidden>›</span><span aria-current="page">{t('Your application')}</span>
      </nav>
      {a.status === 'approved' ? <Approved d={d} /> : (
        <div className="lf-fnd-grid">
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            {a.status === 'received' && <Received a={a} />}
            {a.status === 'rejected' && <NotAccepted a={a} />}
            {(a.status === 'duplicate' || a.status === 'withdrawn') && <Closed a={a} />}
            <Sent a={a} />
          </div>
          <AtAGlance />
        </div>
      )}
    </main>
  );
}

/** FND03 */
function Received({ a }: { a: Data['app'] }) {
  const t = useT();
  return (
    <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-labelledby="fnd-status">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}><h1 id="fnd-status" className="lf-title lf-fnd-h1">{t('Application received')}</h1><Tag color="info" dot>{t('In review')}</Tag></div>
      <Stepper at={2} />
      <p style={{ fontSize: 14 }}>{t('Sent {date}. We’ll answer within {n} days, by email and in Notifications.', { date: t.date(a.sentAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), n: FOUNDING.reviewDays })}</p>
      <Alert tone="info" title={t('Nothing else to do for now')}>{t('Keep building and posting as usual. You can update your profile any time — we look at it when we review.')}</Alert>
    </section>
  );
}

/** FND05 "Not accepted" — Lefa가 쓴 말 · 다시 신청할 수 있는 날 */
function NotAccepted({ a }: { a: Data['app'] }) {
  const t = useT();
  const open = !a.applyAgainAfter || new Date(a.applyAgainAfter) <= new Date();
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="fnd-status">
      <div><Tag color="neutral" dot>{t('Not accepted')}</Tag></div>
      <h1 id="fnd-status" className="lf-title lf-fnd-h1">{t('Your application wasn’t accepted this time')}</h1>
      {a.messageToApplicant && <p className="lf-caption" style={{ fontSize: 14 }}>{t('From the Lefa team:')} “{a.messageToApplicant}”</p>}
      {open ? <p style={{ fontSize: 14 }}>{t('You can apply again now.')}</p> : <p style={{ fontSize: 14 }}>{t('You can apply again after {date}.', { date: t.date(a.applyAgainAfter!, long) })}</p>}
      <div className="lf-row" style={{ gap: 8 }}>
        {open ? <LinkButton href="/founding-creators/apply" variant="primary" size="sm">{t('Apply again')}</LinkButton> : <LinkButton href="/studio/projects/new" size="sm">{t('Publish a work')}</LinkButton>}
      </div>
    </section>
  );
}

/** 중복으로 닫힘 · 내가 거둔 신청 */
function Closed({ a }: { a: Data['app'] }) {
  const t = useT();
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="fnd-status">
      <div><Tag color="neutral" dot>{a.status === 'duplicate' ? t('Duplicate') : t('Withdrawn')}</Tag></div>
      <h1 id="fnd-status" className="lf-title lf-fnd-h1">{a.status === 'duplicate' ? t('This application was closed') : t('You withdrew your application')}</h1>
      <p className="lf-caption" style={{ fontSize: 14 }}>{a.status === 'duplicate' ? t('You’d already applied — one application per account. The earlier one stays.') : t('You can apply again while applications are open.')}</p>
      {a.messageToApplicant && <p className="lf-caption" style={{ fontSize: 14 }}>{t('From the Lefa team:')} “{a.messageToApplicant}”</p>}
      {a.status === 'withdrawn' && <div><LinkButton href="/founding-creators/apply" variant="primary" size="sm">{t('Apply again')}</LinkButton></div>}
    </section>
  );
}

/** "What you sent" (FND03) — 받은 상태면 거둘 수 있다 */
function Sent({ a }: { a: Data['app'] }) {
  const t = useT();
  const host = (u: string) => u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="fnd-sent">
      <h2 id="fnd-sent" className="lf-h2">{t('What you sent')}</h2>
      <dl className="lf-fnd-dl">
        <dt>{t('Builds')}</dt><dd>{a.builds.map((b) => t.ctx(b, 'build kind')).join(', ')}</dd>
        <dt>{t('Links')}</dt><dd>{a.links.length ? a.links.map(host).join(' · ') : '—'}</dd>
        <dt>{t('Works on Lefa')}</dt><dd>{a.works.length ? a.works.map((w) => w.title).join(', ') : '—'}</dd>
        <dt>{t('Email news')}</dt><dd>{a.emailNews ? t('Yes') : t('No')}</dd>
      </dl>
      {a.status === 'received' && <div><ActionButton action={withdrawFounding} variant="ghost" size="sm" confirm={t('Withdraw your application? You can apply again while applications are open.')}>{t('Withdraw application')}</ActionButton></div>}
    </section>
  );
}

/** FND04 "You’re a Founding Creator" */
function Approved({ d }: { d: Data }) {
  const t = useT(); const a = d.app; const { mediaLab } = useRoot();
  const until = a.decidedAt ? t.date(new Date(new Date(a.decidedAt).getTime() + FOUNDING.benefitDays * 86_400_000), long) : '';
  return (
    <div className="lf-fnd-grid">
      <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
        <section className="lf-panel lf-stack" style={{ gap: 16 }} aria-labelledby="fnd-status">
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}><h1 id="fnd-status" className="lf-title lf-fnd-h1">{t('You’re a Founding Creator')}</h1>{d.founding && <FoundingTag />}</div>
          <Stepper at={3} />
          <p style={{ fontSize: 14 }}>{t('Approved {date}. Welcome — your benefits are on now.', { date: a.decidedAt ? t.date(a.decidedAt) : '' })}</p>
          {a.messageToApplicant && <p className="lf-caption" style={{ fontSize: 14 }}>{t('From the Lefa team:')} “{a.messageToApplicant}”</p>}
          {!d.founding && <Alert tone="warning" title={t('Your Founding benefits aren’t on right now')}>{t('See Settings › Benefits for what changed.')}</Alert>}
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="fnd-yours">
          <h2 id="fnd-yours" className="lf-h2">{t('Your benefits')}</h2>
          <ul className="lf-fnd-rows">
            <li><Award size={18} aria-hidden className="lf-fnd__brand" /><span className="lf-grow">{t('Founding Creator badge')}</span><span className="lf-caption">{t('On your profile and works')}</span></li>
            <li><Clapperboard size={18} aria-hidden /><span className="lf-grow">{t('Media Lab')}{!mediaLab && <> <SoonTag /></>}</span><span className="lf-caption">{t('{videos} videos · {images} images a month, until {date}', { videos: FOUNDING.mediaLimits.media_video_monthly, images: FOUNDING.mediaLimits.media_image_monthly, date: until })}</span></li>
            {FOUNDING.otherBenefit && <li><Gift size={18} aria-hidden /><span className="lf-grow">{FOUNDING.otherBenefit.title}</span><span className="lf-caption">{FOUNDING.otherBenefit.body}</span></li>}
          </ul>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-labelledby="fnd-part">
          <h2 id="fnd-part" className="lf-h2">{t('Your part')}</h2>
          <div className="lf-row lf-row--between"><span className="lf-row" style={{ gap: 8, fontSize: 14 }}><Folder size={16} aria-hidden />{t('Works published since {date}', { date: a.decidedAt ? t.date(a.decidedAt) : '' })}</span><b>{t.ctx('{n} of {total}', 'count', { n: Math.min(a.published, FOUNDING.publishWorks), total: FOUNDING.publishWorks })}</b></div>
          <Progress value={Math.min(a.published, FOUNDING.publishWorks)} max={FOUNDING.publishWorks} label={t('Works published')} />
          {a.dueBy && <p className="lf-caption">{t('Due by {date}. Works you published before count too.', { date: t.date(a.dueBy, long) })}</p>}
        </section>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          {d.handle && <LinkButton href={`/@${d.handle}`} icon={<User size={16} />}>{t('See your profile')}</LinkButton>}
          {mediaLab && <LinkButton href={MEDIA_LAB_URL} variant="primary" trailing={<ArrowRight size={16} />}>{t('Open Media Lab')}</LinkButton>}
        </div>
      </div>
      {d.card && <aside className="lf-stack" style={{ gap: 12 }} aria-labelledby="fnd-shows"><h2 id="fnd-shows" className="lf-h2">{t('How your badge shows')}</h2><BadgePreview c={d.card} /></aside>}
    </div>
  );
}
