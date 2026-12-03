import { ArrowRight, Box, Camera, Link2, Rotate3d, Upload } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLoaderData } from 'react-router';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ProjectCard } from '@/components/ProjectCard';
import { apiLoader } from '@/lib/api.server';
import { sendEvent, withUtm } from '@/lib/events';
import { useT } from '@/lib/i18n';
import { originOf, share, title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { Button, EmptyState } from '@/ui';
import type { load } from '@api/loaders/home';

// 랜딩 (S1 · LND01 · GLB-01): 처음 온 사람에게 무엇을 하는 곳인지, 실제 작품, 사진 대 3D, 시작하기. 로그인했으면 loader가 Explore로 보낸다
// 작품은 목록에 나오는 실제 작품만 — 없으면 없다고 말한다. 3D 보기는 누를 때만 불러온다 (첫 화면을 가볍게)
export const loader = apiLoader<typeof load>('home');
const ModelStage = lazy(() => import('@/components/ModelStage').then((m) => ({ default: m.ModelStage })));

const DESCRIPTION = 'Put your LEGO builds online with photos and a 3D model people can turn around, comment on part by part, and build from the parts list.';
export const meta = ({ matches }: { matches: Parameters<typeof originOf>[0] }) => [
  ...title('Share your LEGO builds in 3D', { template: 'Lefa — %s', description: DESCRIPTION }),
  ...share({ origin: originOf(matches), path: '/', title: 'Lefa — Share your LEGO builds in 3D', description: DESCRIPTION }),
];

export default function Landing() {
  const { works, pair } = useLoaderData<typeof loader>(); const t = useT();
  const search = useSearchParams();
  const start = withUtm('/signup?next=/studio', `?${search.toString()}`);
  useEffect(() => { sendEvent({ kind: 'landing_view' }); }, []); // 하루 한 사람 한 번은 서버가 거른다
  const hero = works.slice(0, 3);
  return (
    <main className="lf-land">
      <section className="lf-land-hero" aria-labelledby="land-title">
        <div className="lf-land-hero__text">
          <h1 id="land-title" className="lf-land-hero__title">{t('Your LEGO builds, in 3D, on one page')}</h1>
          <p className="lf-land-hero__lead">{t('Put up photos and the model file of a build. People can turn it around, comment on a single part, and get the parts list to build it themselves.')}</p>
          <div className="lf-land-cta">
            <LinkButton href={start} variant="primary" size="lg" icon={<Upload size={18} />}>{t('Share your first build')}</LinkButton>
            <LinkButton href="/explore" variant="secondary" size="lg" trailing={<ArrowRight size={18} />}>{t('Browse builds')}</LinkButton>
          </div>
          <p className="lf-caption">{t('Already posting on Instagram? Import your posts instead of starting over.')}</p>
        </div>
        {hero.length > 0 && (
          <div className="lf-land-hero__art" data-count={hero.length}>
            {hero.map((w) => (
              <Link key={w.id} href={`/projects/${w.id}`} className="lf-land-hero__tile" aria-label={t('{title} by {name}', { title: w.title, name: w.owner.displayName })}>
                <img src={w.cover!.url} alt="" />
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="lf-land-sec" aria-labelledby="land-works">
        <div className="lf-land-sec__head">
          <h2 id="land-works" className="lf-land-h2">{t('Made by creators on Lefa')}</h2>
          {works.length > 0 && <Link href="/explore?view=gallery" className="lf-link lf-caption">{t('See all builds')}</Link>}
        </div>
        {works.length
          ? <div className="lf-grid lf-land-works">{works.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
          : <EmptyState icon={<Box size={20} />} title={t('No public builds yet')} description={t('When creators publish, their builds show up here. Yours could be the first.')}
            actions={<LinkButton href={start} variant="primary">{t('Share your first build')}</LinkButton>} />}
      </section>

      {pair && <PhotoVs3d pair={pair} />}

      <section className="lf-land-sec" aria-labelledby="land-how">
        <h2 id="land-how" className="lf-land-h2">{t('How it works')}</h2>
        <ol className="lf-land-steps">
          <li><Camera size={20} aria-hidden /><h3>{t('Bring what you have')}</h3><p>{t('Photos from your phone, an Instagram export, or a model file from BrickLink Studio or LDraw.')}</p></li>
          <li><Box size={20} aria-hidden /><h3>{t('Get one page for the build')}</h3><p>{t('Photos, the 3D model, the parts list and a build log, together.')}</p></li>
          <li><Link2 size={20} aria-hidden /><h3>{t('Share the link')}</h3><p>{t('It shows a preview card wherever you paste it, and Studio tells you how many people looked.')}</p></li>
        </ol>
      </section>

      <section className="lf-land-end" aria-labelledby="land-end">
        <h2 id="land-end" className="lf-land-h2">{t('Ready to show your build?')}</h2>
        <div className="lf-land-cta">
          <LinkButton href={start} variant="primary" size="lg">{t('Share your first build')}</LinkButton>
          <LinkButton href="/explore" variant="ghost" size="lg">{t('Browse builds')}</LinkButton>
        </div>
      </section>

      <p className="lf-caption lf-land-foot"><Link href="/about">{t('About')}</Link> · <Link href="/help">{t('Help')}</Link> · <Link href="/terms">{t('Terms')}</Link> · <Link href="/privacy">{t('Privacy')}</Link> · <Link href="/copyright">{t('Copyright')}</Link></p>
    </main>
  );
}

type Pair = NonNullable<Awaited<ReturnType<typeof load>>['pair']>;
/** 같은 작품의 사진과 3D 모델을 나란히. 3D는 누르면 불러온다 */
function PhotoVs3d({ pair }: { pair: Pair }) {
  const t = useT(); const [on, setOn] = useState(false);
  const p = pair.project;
  return (
    <section className="lf-land-sec" aria-labelledby="land-vs">
      <h2 id="land-vs" className="lf-land-h2">{t('A photo shows one side. The model shows all of them.')}</h2>
      <div className="lf-land-vs">
        <figure>
          <div className="lf-land-vs__frame"><img src={p.cover!.url} alt={t('Photo of {title}', { title: p.title })} loading="lazy" /></div>
          <figcaption><Camera size={14} aria-hidden />{t('Photo')}</figcaption>
        </figure>
        <figure>
          {on
            ? <Suspense fallback={<div className="lf-land-vs__frame" />}><ModelStage revisionId={pair.revisionId} target={{ kind: 'project', id: p.id }} pins={[]} signedIn={false} canAnnotate={false} poster={p.cover!.url} onExit={() => setOn(false)} /></Suspense>
            : (
              <div className="lf-land-vs__frame lf-land-vs__frame--off">
                <img src={p.cover!.url} alt="" loading="lazy" />
                <Button variant="primary" leadingIcon={<Rotate3d size={16} />} onClick={() => setOn(true)}>{t('Turn it around in 3D')}</Button>
              </div>
            )}
          <figcaption><Box size={14} aria-hidden />{t('3D model')}</figcaption>
        </figure>
      </div>
      <Link href={`/projects/${p.id}`} className="lf-land-vs__by">
        <CreatorAvatar c={p.owner} size="sm" />
        <span>{t('{title} by {name}', { title: p.title, name: p.owner.displayName })}</span>
        <ArrowRight size={14} aria-hidden />
      </Link>
    </section>
  );
}
