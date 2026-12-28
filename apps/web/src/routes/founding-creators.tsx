import { ArrowRight, Award, CircleCheck } from 'lucide-react';
import { Fragment, useState, useTransition, type CSSProperties } from 'react';
import { useLoaderData } from 'react-router';
import { watchFoundingRound } from '@/actions/founding';
import { BadgePreview, benefitLines, conditionLines, SoonTag } from '@/components/Founding';
import { LinkButton } from '@/components/LinkButton';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { originOf, share, title } from '@/lib/meta';
import { Accordion, AccordionItem, Alert, Switch } from '@/ui';
import { FOUNDING } from '@api/lib/founding-config';
import { STOCK_SHOWCASE } from '@api/lib/showcase-stock';
import type { load } from '@api/loaders/founding-creators';

// /founding-creators (S2 · Figma FND01 · FNDM01 · FND05): 혜택 · 조건 · 진행 · 질문 — 숫자는 founding-config (TBD). 신청 버튼은 내 상태에 따라
// (신청함 → 내 신청, 이미 Founding → Settings › Benefits, 라운드 마감 → 다음 라운드 알림)
export const loader = apiLoader<typeof load>('founding-creators');
const HEADLINE = 'Help shape Lefa from the start.';
const LEAD = 'We’re inviting a small group of builders to put their work on Lefa early, tell us what’s missing, and get more out of it while we grow. Benefits and conditions are all on this page, so you can decide before you apply.';
export const meta = ({ matches }: { matches: Parameters<typeof originOf>[0] }) => [
  ...title('Founding Creators', { description: LEAD }),
  ...share({ origin: originOf(matches), path: '/founding-creators', title: `Founding Creators · Lefa — ${HEADLINE}`, description: LEAD }),
];

export default function FoundingCreators() {
  const { round, viewer, example } = useLoaderData<typeof loader>(); const t = useT(); const { mediaLab } = useRoot();
  const benefits = benefitLines(t, mediaLab);
  const faq = [
    ['Do I need a 3D model to apply?', 'No. Photos are enough. Show us your builds with links to Instagram, Rebrickable or your own site, or with works already on Lefa.'],
    ['Can I keep posting on Instagram and Rebrickable?', 'Yes. Keep posting wherever you post now and link to it from your Lefa page.'],
    ['What happens when the program ends?', mediaLab ? (FOUNDING.badgeEndsWithBenefits ? 'Media Lab goes back to the free plan and the badge goes away. Files you made stay.' : 'Media Lab goes back to the free plan. Files you made stay, and so does the badge.')
      : (FOUNDING.badgeEndsWithBenefits ? 'The extra Media Lab limits end and the badge goes away. Files you made stay.' : 'The extra Media Lab limits end. Files you made stay, and so does the badge.')],
    ['Can I apply again if I’m not accepted?', 'Yes. We tell you from which date you can apply again.'],
    ['Does Lefa take anything from my sales?', 'No. Lefa doesn’t sell for you. Links to your shop or instructions go straight there.'],
  ] as const;
  return (
    <main className="lf-land lf-fnd">
      <section className="lf-land-hero" aria-labelledby="fnd-title">
        <div className="lf-land-hero__text">
          <span className="lf-land-badge"><Award size={14} aria-hidden className="lf-fnd__brand" />{t('Founding Creators')}</span>
          <h1 id="fnd-title" className="lf-land-hero__title">{t(HEADLINE)}</h1>
          <p className="lf-land-hero__lead">{t(LEAD)}</p>
          <ApplyActions round={round} viewer={viewer} />
          <p className="lf-caption">{t('Free to apply. Reviewed by the Lefa team within {n} days.', { n: FOUNDING.reviewDays })}</p>
        </div>
        <div className="lf-land-hero__art">{example ? <BadgePreview c={example} /> : <SampleProfile />}</div>
      </section>

      <section className="lf-land-sec" aria-labelledby="fnd-benefits">
        <div className="lf-land-head"><span className="lf-land-eyebrow">{t('What you get')}</span><h2 id="fnd-benefits" className="lf-land-h2">{t('Benefits')}</h2></div>
        <ul className="lf-land-cards" style={{ '--cols': benefits.length } as CSSProperties}>{benefits.map(({ icon: I, title: h, body, soon }) => (
          <li key={h} className="lf-land-card"><span className="lf-land-card__icon"><I size={18} aria-hidden /></span><h3>{h}{soon && <> <SoonTag /></>}</h3><p>{body}</p></li>
        ))}</ul>
      </section>

      <section className="lf-fnd-cond" aria-labelledby="conditions-title" id="conditions">
        <div className="lf-land-head"><span className="lf-land-eyebrow">{t('What we ask')}</span><h2 id="conditions-title" className="lf-land-h2">{t('Conditions')}</h2><p className="lf-land-sub">{t('Short on purpose. If something here doesn’t fit you, tell us in your application.')}</p></div>
        <ul className="lf-fnd-cond__list">{conditionLines(t).map((c) => <li key={c}><CircleCheck size={16} aria-hidden />{c}</li>)}</ul>
      </section>

      <section className="lf-land-sec lf-fnd-howsec" aria-labelledby="fnd-how">
        <div className="lf-land-head"><span className="lf-land-eyebrow">{t('How it works')}</span><h2 id="fnd-how" className="lf-land-h2">{t('From applying to your first benefits.')}</h2></div>
        <ol className="lf-land-cards lf-fnd-how">
          {[['Apply', t('About 2 minutes. Tell us where we can see your builds.')], ['We review', t('The Lefa team reads every application. {n} days or less.', { n: FOUNDING.reviewDays })],
            ['You hear back', t('By email and in Notifications — accepted or not.')], ['Benefits start', mediaLab ? t('The badge shows and your Media Lab limits go up right away.') : t('The badge shows right away. Your Media Lab limits go up when Media Lab opens.')]].map(([h, p], i) => (
            <li key={h} className="lf-land-card"><span className="lf-land-card__n" aria-hidden>{i + 1}</span><h3>{t(h!)}</h3><p>{p}</p></li>
          ))}
        </ol>
      </section>

      <section className="lf-fnd-faq" aria-labelledby="fnd-faq">
        <h2 id="fnd-faq" className="lf-land-h2">{t('Questions')}</h2>
        <Accordion className="lf-fnd-faq__list" defaultValue="0">{faq.map(([q, a], i) => <AccordionItem key={q} value={String(i)} title={t(q)} headingLevel={3}><p className="lf-fnd-faq__a">{t(a)}</p></AccordionItem>)}</Accordion>
      </section>

      <section className="lf-land-founding lf-fnd-end" aria-labelledby="fnd-ready">
        <div className="lf-stack" style={{ gap: 4 }}>
          <h2 id="fnd-ready" className="lf-land-founding__title">{t('Ready to apply?')}</h2>
          <p>{t('You need a free Lefa account. It takes about 2 minutes.')}</p>
        </div>
        <ApplyActions round={round} viewer={viewer} compact />
      </section>
    </main>
  );
}

// 예시 프로필의 사진: 저장소에 있는 CC BY 2.0 자유 이용 사진(apps/worker/seed/CREDITS.md · lib/showcase-stock)과 원본 주소
const SAMPLE_LICENSE = 'https://creativecommons.org/licenses/by/2.0/';
const SAMPLE_SHOTS = ([
  ['06', 'https://commons.wikimedia.org/wiki/File:Alterians_await_the_Return_of_the_King,_Lego_diorama_by_Dorothy_Whitman_-_Bricks_Cascade_2017.jpg'],
  ['00', 'https://commons.wikimedia.org/wiki/File:Lego_steampunk_elephant_by_Foxdufutur.jpg'],
  ['08', 'https://commons.wikimedia.org/wiki/File:Lego_Dragon.jpg'],
  ['11', 'https://commons.wikimedia.org/wiki/File:Nomad_(8571734309).jpg'],
] as const).map(([n, source]) => ({ ...STOCK_SHOWCASE.find((s) => s.photo === `/showcase/${n}.jpg`)!, source }));

/** 보여 줄 Founding Creator가 아직 없을 때: 예시 프로필 + 설명 + 사진 출처 */
function SampleProfile() {
  const t = useT(); const [cover, ...works] = SAMPLE_SHOTS;
  return (
    <div className="lf-stack" style={{ gap: 8 }}>
      <BadgePreview sample c={{ handle: 'yourhandle', name: t('Your name'), location: '', avatarUrl: null, coverUrl: cover!.photo, works: works.map((w) => ({ id: w.photo, title: w.title, coverUrl: w.photo })) }} />
      <p className="lf-caption lf-fnd-sample__note">{t('This is an example. Once you’re accepted, your profile looks like this.')}</p>
      <p className="lf-caption lf-fnd-sample__note">
        {t('Photos (cropped):')} {SAMPLE_SHOTS.map((s, i) => <Fragment key={s.photo}>{i > 0 && ', '}<a className="lf-link" href={s.source} target="_blank" rel="noopener noreferrer">{s.title} ({s.by})</a></Fragment>)}
        {' · '}<a className="lf-link" href={SAMPLE_LICENSE} target="_blank" rel="license noopener noreferrer">CC BY 2.0</a>{' · Wikimedia Commons'}
      </p>
    </div>
  );
}

type Data = Awaited<ReturnType<typeof load>>;
/** 신청 버튼 자리: 내 상태에 따라 (FND05) */
function ApplyActions({ round, viewer, compact }: { round: Data['round']; viewer: Data['viewer']; compact?: boolean }) {
  const t = useT();
  if (viewer?.founding) return <div className="lf-land-cta"><LinkButton href="/settings/benefits" variant="primary" trailing={<ArrowRight size={16} />}>{t('Open Benefits')}</LinkButton></div>;
  if (viewer?.status === 'received') return <div className="lf-land-cta"><LinkButton href="/founding-creators/application" variant="primary" trailing={<ArrowRight size={16} />}>{t('See your application')}</LinkButton></div>;
  if (round.closed) return <Closed watching={!!viewer?.watching} signedIn={!!viewer} compact={compact} />;
  return (
    <div className="lf-land-cta">
      <LinkButton href="/founding-creators/apply" variant="primary" trailing={<ArrowRight size={16} />}>{t('Apply')}</LinkButton>
      {!compact && <LinkButton href="#conditions" variant="ghost">{t('Read the conditions')}</LinkButton>}
    </div>
  );
}

/** 라운드 마감 (FND05 "Closed · no open round") — 다음 라운드 알림은 로그인한 사람만 */
function Closed({ watching, signedIn, compact }: { watching: boolean; signedIn: boolean; compact?: boolean }) {
  const t = useT(); const [on, setOn] = useState(watching); const [pending, start] = useTransition();
  if (compact) return null;
  return (
    <div className="lf-stack" style={{ gap: 12, alignSelf: 'stretch' }}>
      <Alert tone="warning" title={t('Applications are closed for now')}>{t('This round is full. The benefits and conditions stay on this page.')}</Alert>
      {signedIn
        ? <Switch label={t('Tell me when the next round opens')} checked={on} disabled={pending} onChange={(e) => { const v = e.target.checked; setOn(v); start(async () => { await watchFoundingRound(v); }); }} />
        : <div className="lf-land-cta"><LinkButton href="/login?next=/founding-creators" variant="secondary">{t('Log in')}</LinkButton></div>}
    </div>
  );
}
