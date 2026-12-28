import { Award, Check, Clapperboard, Eye, Gift } from 'lucide-react';
import Link from '@/components/Link';
import { FoundingTag } from '@/components/FoundingBadge';
import { useT, type T } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { Tag } from '@/ui';
import { FOUNDING } from '@api/lib/founding-config';

// Founding Creators 화면들이 함께 쓰는 조각 (S2 · FND01 ~ 05). 숫자는 모두 founding-config (TBD — 정해지면 거기만 바꾼다)

/** 기간: 30일 단위면 달로 (180 → 6 months) */
export const periodText = (t: T, days: number) => (days % 30 === 0 ? t.plural(days / 30, 'month') : t.plural(days, 'day'));

/** 혜택 목록의 글 — 공개 페이지 · 신청 화면 · 승인 화면이 같은 말을 쓴다 */
/** Media Lab이 꺼져 있을 때(MEDIA_LAB=0) Media 혜택 줄 옆에 붙는 표시 — Studio 사이드바의 Media와 같은 "Coming soon" */
export function SoonTag() { const t = useT(); return <Tag color="neutral" dot={false}>{t('Coming soon')}</Tag>; }

/** mediaLab: Media Lab이 켜져 있는지(useRoot().mediaLab). 꺼져 있으면 Media 줄은 "곧 열려요"로 말하고 soon을 붙인다 */
export function benefitLines(t: T, mediaLab = true): { icon: typeof Award; title: string; body: string; soon?: boolean }[] {
  const args = { videos: FOUNDING.mediaLimits.media_video_monthly, images: FOUNDING.mediaLimits.media_image_monthly, period: periodText(t, FOUNDING.benefitDays) };
  const media = mediaLab ? t('{videos} videos and {images} images a month, for {period}.', args) : t('Once Media Lab opens: {videos} videos and {images} images a month, for {period}.', args);
  return [
    { icon: Award, title: t('Founding Creator badge'), body: t('On your profile and next to your name on your works. Only approved accounts show it.') },
    { icon: Clapperboard, title: t('More Media Lab'), body: media, soon: !mediaLab },
    ...(FOUNDING.otherBenefit ? [{ icon: Gift, title: FOUNDING.otherBenefit.title, body: FOUNDING.otherBenefit.body }] : []),
  ];
}

/** 조건 (FND01 "What we ask") */
export function conditionLines(t: T) {
  return [
    t('Builds you made yourself, or have the right to share.'),
    t('Publish at least {n} works on Lefa within {days} days of approval.', { n: FOUNDING.publishWorks, days: FOUNDING.publishWithinDays }),
    t('{n} spots in this round.', { n: FOUNDING.spotsPerRound }),
    t('Benefits last {period} from approval.', { period: periodText(t, FOUNDING.benefitDays) }),
    ...(FOUNDING.badgeRemovedIf ? [t('The badge can be removed if {condition}.', { condition: FOUNDING.badgeRemovedIf })] : []),
  ];
}

/** 신청 · 접수 화면 오른쪽 "At a glance" (FND02 · 03) */
export function AtAGlance() {
  const t = useT(); const { mediaLab } = useRoot();
  return (
    <aside className="lf-panel lf-fnd-glance" aria-labelledby="fnd-glance">
      <h2 id="fnd-glance" className="lf-h2">{t('At a glance')}</h2>
      <ul className="lf-fnd-glance__list">{benefitLines(t, mediaLab).map(({ icon: I, title, body, soon }) => (
        <li key={title}><I size={18} aria-hidden className="lf-fnd-glance__icon" /><span><b>{title}</b>{soon && <> <SoonTag /></>}<span className="lf-caption">{body}</span></span></li>
      ))}</ul>
      <div className="lf-fnd-glance__cond">
        <b>{t('Conditions')}</b>
        <p className="lf-caption">{t('Publish {n} works within {days} days. {spots} spots. Benefits last {period}.', { n: FOUNDING.publishWorks, days: FOUNDING.publishWithinDays, spots: FOUNDING.spotsPerRound, period: periodText(t, FOUNDING.benefitDays) })}</p>
        <Link href="/founding-creators#conditions" className="lf-link lf-caption">{t('Read all conditions')}</Link>
      </div>
    </aside>
  );
}

/** Sent → In review → Decision (FND03 · 04) */
export function Stepper({ at }: { at: 1 | 2 | 3 }) {
  const t = useT();
  const steps = [t('Sent'), t('In review'), t('Decision')];
  return (
    <ol className="lf-fnd-steps" aria-label={t('Progress')}>
      {steps.map((s, i) => {
        const done = i + 1 < at || at === 3; const now = i + 1 === at && at !== 3;
        return <li key={s} data-done={done || undefined} aria-current={now ? 'step' : undefined}><span className="lf-fnd-steps__dot" aria-hidden>{done ? <Check size={14} /> : i + 1}</span>{s}</li>;
      })}
    </ol>
  );
}

/** 배지가 보이는 모습: 프로필 카드 (FND01 오른쪽 · FND04 "How your badge shows") */
export type BadgeCard = { handle: string; name: string; location: string; avatarUrl: string | null; coverUrl: string | null; works: { id: string; title: string; coverUrl: string | null }[] };
export function BadgePreview({ c, sample }: { c: BadgeCard; sample?: boolean }) {
  // sample: 보여 줄 실제 Founding Creator가 아직 없을 때의 예시 — 눌리지 않고, 화면 읽기에서는 숨긴다 (설명은 부르는 쪽이 카드 밖에 둔다)
  const t = useT();
  return (
    <figure className="lf-fnd-card" data-sample={sample || undefined} aria-hidden={sample || undefined}>
      <div className="lf-fnd-card__cover">{c.coverUrl && <img src={c.coverUrl} alt="" />}{sample && <span className="lf-fnd-card__example"><Eye size={14} />{t('Example profile')}</span>}</div>
      <figcaption className="lf-fnd-card__body">
        <div className="lf-row" style={{ gap: 12, minWidth: 0 }}>
          <span className="lf-fnd-card__avatar" aria-hidden>{c.avatarUrl ? <img src={c.avatarUrl} alt="" /> : c.name.slice(0, 1).toUpperCase()}</span>
          <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
            <span className="lf-row lf-row--wrap" style={{ gap: 8 }}>{sample ? <b className="lf-fnd-card__name">{c.name}</b> : <Link href={`/@${c.handle}`} className="lf-fnd-card__name">{c.name}</Link>}<FoundingTag /></span>
            <span className="lf-caption">@{c.handle}{c.location && ` · ${c.location}`}</span>
          </span>
        </div>
        {c.works.length > 0 && <div className="lf-fnd-card__works">{c.works.map((w) => sample ? <span key={w.id}>{w.coverUrl && <img src={w.coverUrl} alt="" loading="lazy" />}</span> : <Link key={w.id} href={`/projects/${w.id}`} aria-label={w.title}>{w.coverUrl && <img src={w.coverUrl} alt="" loading="lazy" />}</Link>)}</div>}
      </figcaption>
    </figure>
  );
}
