import { ArchiveRestore, ArrowRight, Box, Download, Heart, Link2, MessageSquare, Play, RotateCw, Share2, Upload } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { apiLoader } from '@/lib/api.server';
import { sendEvent, withUtm } from '@/lib/events';
import { useT } from '@/lib/i18n';
import { CONTACT_URL, FOUNDING_CREATORS_URL } from '@/lib/links';
import { originOf, share, title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { profileHref } from '@api/lib/view';
import type { load } from '@api/loaders/home';

// 랜딩 (S1 · Figma D1 LND01 · LNDM01): 처음 온 사람에게 무엇을 하는 곳인지 · 실제 작품 · 사진 대 3D · 시작하기. 로그인했으면 loader가 Explore로 보낸다.
// 작품은 목록에 나오는 실제 작품만 — 실제 데이터가 없는 섹션은 숨긴다. 3D 보기는 누를 때만 불러온다 (첫 화면을 가볍게)
export const loader = apiLoader<typeof load>('home');
const ModelStage = lazy(() => import('@/components/ModelStage').then((m) => ({ default: m.ModelStage })));

const HEADLINE = 'Show your build the way you built it.';
const DESCRIPTION = 'Turn a LEGO build into a page people can rotate in 3D, share as a card or a video, and build from. Start with a photo or a model file — no audience needed.';
export const meta = ({ matches }: { matches: Parameters<typeof originOf>[0] }) => [
  ...title(HEADLINE, { template: 'Lefa — %s', description: DESCRIPTION }),
  ...share({ origin: originOf(matches), path: '/', title: `Lefa — ${HEADLINE}`, description: DESCRIPTION }),
];

type Data = Awaited<ReturnType<typeof load>>;
type Hero = NonNullable<Data['hero']>;

export default function Landing() {
  const { works, hero } = useLoaderData<typeof loader>(); const t = useT();
  const search = useSearchParams();
  const start = withUtm('/signup?next=/studio', `?${search.toString()}`);
  useEffect(() => { sendEvent({ kind: 'landing_view' }); }, []); // 하루 한 사람 한 번은 서버가 거른다
  const both = !!hero?.photo && !!hero.revisionId;
  return (
    <main className="lf-land">
      <section className="lf-land-hero" aria-labelledby="land-title">
        <div className="lf-land-hero__text">
          <span className="lf-land-badge"><Box size={14} aria-hidden />{t('For LEGO builders')}</span>
          <h1 id="land-title" className="lf-land-hero__title">{t(HEADLINE)}</h1>
          <p className="lf-land-hero__lead">{t(DESCRIPTION)}</p>
          <div className="lf-land-cta">
            <LinkButton href={start} variant="primary" size="lg" trailing={<ArrowRight size={16} />}>{t('Create your showcase')}</LinkButton>
            <LinkButton href="/explore" variant="secondary" size="lg">{t('Explore builds')}</LinkButton>
          </div>
          <p className="lf-caption lf-land-hero__note">{t('Free to start · Keep posting on Instagram and Rebrickable — link them from your page.')}</p>
        </div>
        {hero && <div className="lf-land-hero__art"><ModelCard hero={hero} /></div>}
      </section>

      <section className="lf-land-sec" aria-labelledby="land-how">
        <Head id="land-how" eyebrow={t('How it works')} title={t('From files and photos to a page you can share.')} sub={t('Three steps. Everything stays a private draft until you publish.')} />
        <ol className="lf-land-cards">
          {([[Upload, 'Add your build', 'Upload a 3D file (.io, .ldr, .mpd), add photos, or import what you already posted.'],
            [Box, 'Check the preview', 'See what visitors see: 3D, photos, your parts list and your links, before anything is public.'],
            [Share2, 'Share it', 'Send a link, a share card, or a turntable video made from your model.']] as const).map(([Icon, h, p], i) => (
            <li key={h} className="lf-land-card">
              <span className="lf-land-card__top"><span className="lf-land-card__icon"><Icon size={18} aria-hidden /></span><span className="lf-land-card__n" aria-hidden>{i + 1}</span></span>
              <h3>{t(h)}</h3><p>{t(p)}</p>
            </li>
          ))}
        </ol>
      </section>

      {both && hero && (
        <section className="lf-land-sec" aria-labelledby="land-vs">
          <Head id="land-vs" eyebrow={t('Before and after')} title={t('From a flat photo to something people can explore.')} sub={t('The same build: a photo on a feed, then a page with 3D and a short video.')} />
          <div className="lf-land-vs">
            <figure>
              <figcaption>{t('Before · a photo in a feed')}</figcaption>
              <div className="lf-land-feed">
                <div className="lf-land-feed__who"><span className="lf-land-feed__av" aria-hidden>{[...hero.project.owner.displayName][0]}</span>{hero.project.owner.handle ?? hero.project.owner.displayName}</div>
                <img src={hero.project.cover!.url} alt={t('Photo of {title}', { title: hero.project.title })} loading="lazy" />
                <div className="lf-land-feed__bar" aria-hidden><Heart size={16} /><MessageSquare size={16} /><Share2 size={16} /></div>
              </div>
            </figure>
            <figure>
              <figcaption>{t('After · a page on Lefa')}</figcaption>
              <ModelCard hero={hero} compact />
            </figure>
            <figure className="lf-land-vs__video">
              <figcaption>{t('And a video · coming soon')}</figcaption>
              <div className="lf-land-video"><span className="lf-land-video__play" aria-hidden><Play size={18} /></span><span>{t('Turntable videos made from your model are coming soon.')}</span></div>
            </figure>
          </div>
        </section>
      )}

      {works.length > 0 && (
        <section className="lf-land-sec" aria-labelledby="land-works">
          <Head id="land-works" eyebrow={t('Builds on Lefa')} title={t('Real builds from the Lefa gallery.')} sub={t('Samples from the gallery. Each opens the full page with 3D, parts and the creator’s links.')} />
          <ul className="lf-land-gallery">
            {works.map((w) => (
              <li key={w.id}>
                <Link href={`/projects/${w.id}`} className="lf-land-gallery__img"><img src={w.cover!.url} alt="" loading="lazy" /><span className="lf-visually-hidden">{w.title}</span></Link>
                <Link href={`/projects/${w.id}`} className="lf-land-gallery__title">{w.title}</Link>
                <Link href={profileHref(w.owner)} className="lf-caption">{w.owner.displayName}</Link>
              </li>
            ))}
          </ul>
          <div><LinkButton href="/explore?view=gallery" variant="secondary" size="sm" trailing={<ArrowRight size={14} />}>{t('Explore all builds')}</LinkButton></div>
        </section>
      )}

      <section className="lf-land-sec lf-land-keep" aria-labelledby="land-keep">
        <Head id="land-keep" eyebrow={t('Keep what you already do')} title={t('Lefa works next to Instagram, Rebrickable and your own store.')} sub={t('Lefa doesn’t sell anything and takes no commission. Links on your page go where you point them.')} />
        <ul className="lf-land-cards">
          {([[Link2, 'One page for your links', 'Your store, Rebrickable and socials in one place, with a clear “free, paid or not for sale” label.'],
            [Download, 'Parts lists that travel', 'Export a BrickLink Wanted List or a CSV from your model, with prices clearly marked as estimates.'],
            [ArchiveRestore, 'Bring your posts', 'Import an Instagram archive or paste a link. Your posts come over; your works stay drafts until you publish.']] as const).map(([Icon, h, p]) => (
            <li key={h} className="lf-land-card"><span className="lf-land-card__icon"><Icon size={18} aria-hidden /></span><h3>{t(h)}</h3><p>{t(p)}</p></li>
          ))}
        </ul>
      </section>

      <section className="lf-land-founding" aria-labelledby="land-founding">
        <div className="lf-stack" style={{ gap: 8 }}>
          <h2 id="land-founding" className="lf-land-founding__title">{t('Founding Creators')}</h2>
          <p>{t('We’re inviting the first builders to shape Lefa with us. Benefits and conditions are listed on the application page, so you can decide before you apply.')}</p>
        </div>
        <div className="lf-land-cta">
          <LinkButton href={FOUNDING_CREATORS_URL} variant="primary" trailing={<ArrowRight size={16} />}>{t('Apply as a Founding Creator')}</LinkButton>
          <LinkButton href={FOUNDING_CREATORS_URL} variant="ghost">{t('See the details')}</LinkButton>
        </div>
      </section>

      <section className="lf-land-end" aria-labelledby="land-end">
        <h2 id="land-end" className="lf-land-end__title">{t('Create your showcase')}</h2>
        <p>{t('A photo or a 3D file is enough to start.')}</p>
        <LinkButton href={start} variant="primary" size="lg" trailing={<ArrowRight size={16} />}>{t('Create your showcase')}</LinkButton>
      </section>

      <footer className="lf-land-foot">
        <nav aria-label={t('Footer')} className="lf-land-foot__links">
          <Link href="/about">{t('About')}</Link><Link href="/help">{t('Help')}</Link><Link href="/terms">{t('Terms')}</Link>
          <Link href="/privacy">{t('Privacy')}</Link><Link href="/copyright">{t('Copyright')}</Link><Link href={CONTACT_URL}>{t('Contact')}</Link>
        </nav>
        <p className="lf-caption">{t('LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.')}</p>
      </footer>
    </main>
  );
}

function Head({ id, eyebrow, title: h, sub }: { id: string; eyebrow: string; title: string; sub: string }) {
  return (
    <div className="lf-land-head">
      <p className="lf-land-eyebrow">{eyebrow}</p>
      <h2 id={id} className="lf-land-h2">{h}</h2>
      <p className="lf-land-sub">{sub}</p>
    </div>
  );
}

/** 실제 작품의 카드: 3D가 있으면 사진(없으면 빈 무대) 위에 "Drag to rotate" — 누르면 그 자리에서 3D를 불러온다. 3D가 없으면 작품으로 가는 사진 */
function ModelCard({ hero, compact }: { hero: Hero; compact?: boolean }) {
  const t = useT(); const [on, setOn] = useState(false);
  const p = hero.project; const cover = hero.photo ? p.cover!.url : null;
  const credit = <Link href={`/projects/${p.id}`} className="lf-caption lf-land-model__by">{t('{title} by {name}', { title: p.title, name: p.owner.displayName })}</Link>;
  if (!hero.revisionId) return (
    <div className="lf-land-model">
      <Link href={`/projects/${p.id}`} className="lf-land-model__frame" aria-label={t('{title} by {name}', { title: p.title, name: p.owner.displayName })}>{cover && <img src={cover} alt="" />}</Link>
      {!compact && credit}
    </div>
  );
  return (
    <div className="lf-land-model">
      {on
        ? <Suspense fallback={<div className="lf-land-model__frame" />}><div className="lf-land-model__stage"><ModelStage revisionId={hero.revisionId} target={{ kind: 'project', id: p.id }} pins={[]} signedIn={false} canAnnotate={false} poster={cover} onExit={() => setOn(false)} /></div></Suspense>
        : (
          <button type="button" className="lf-land-model__frame" onPointerDown={() => setOn(true)} onClick={() => setOn(true)} aria-label={t('Turn {title} around in 3D', { title: p.title })}>
            {cover ? <img src={cover} alt="" /> : <span className="lf-land-model__empty"><Box size={36} aria-hidden /></span>}
            <span className="lf-land-chip" aria-hidden><RotateCw size={14} />{t('Drag to rotate')}</span>
          </button>
        )}
      {!compact && credit}
    </div>
  );
}
