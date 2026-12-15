import { ArrowDown, ArrowRight, Box, Check, Camera, Download, ExternalLink, Lightbulb, Pause, Play, RotateCw, Store, Upload, Video } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import type { ModelViewer } from '@lefa/viewer';
import { benefitLines, SoonTag } from '@/components/Founding';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { apiLoader } from '@/lib/api.server';
import { sendEvent, withUtm } from '@/lib/events';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { CONTACT_URL, FOUNDING_CREATORS_URL } from '@/lib/links';
import { BACKGROUNDS } from '@/lib/media/labels';
import { originOf, share, title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { Accordion, AccordionItem, Tag } from '@/ui';
import type { MediaBackground } from '@api/lib/media-config';
import type { load } from '@api/loaders/for-creators';

// /for-creators: 창작자 모집 페이지 (해외 창작자에게 DM으로 보낸다 · 영어 먼저). 어디에 걸지는 아직 정하지 않았다 — 어디서도 링크하지 않고, noindex, sitemap에 없다.
// 순서: 머리(샘플 3D) → 받는 것 4칸 → 지금 vs Lefa → 이렇게 써요 → 하던 것은 그대로 → Founding Creators → 질문 → 시작하기.
// 지금 되는 것만 말한다 (docs/promotion-checklist.md): 숫자 · 후기 · 사용자 수 · 만든 창작자 없음. 그림은 샘플 작품과 실제 화면 조각으로 만든다 (다른 앱 화면 · 데모 계정 작품을 쓰지 않는다)
export const loader = apiLoader<typeof load>('for-creators');

const HEADLINE = 'Show your build in 3D. Share it everywhere.';
const DESCRIPTION = 'One model file becomes a page people can turn around, images and turntable videos for your posts, visitor stats, and a portfolio that links to your store.';
// Media Lab이 꺼져 있으면(MEDIA_LAB=0) 이미지 · 영상 약속은 "곧"으로 — 머리말 · 공유 카드가 같은 말을 쓴다
const DESCRIPTION_SOON = 'One model file becomes a page people can turn around, visitor stats, and a portfolio that links to your store. Images and turntable videos for your posts are coming soon.';
const mediaLabOf = (matches: Parameters<typeof originOf>[0]) => (matches.find((m) => m?.id === 'root')?.loaderData as { mediaLab?: boolean } | undefined)?.mediaLab !== false;
export const meta = ({ matches }: { matches: Parameters<typeof originOf>[0] }) => [
  ...title(HEADLINE, { template: 'Lefa for creators — %s', description: mediaLabOf(matches) ? DESCRIPTION : DESCRIPTION_SOON }),
  { name: 'robots', content: 'noindex' }, // 어디에 걸지 정할 때까지 검색엔진에 올리지 않는다
  ...share({ origin: originOf(matches), path: '/for-creators', title: `Lefa for creators — ${HEADLINE}`, description: mediaLabOf(matches) ? DESCRIPTION : DESCRIPTION_SOON }),
];

type Sample = NonNullable<Awaited<ReturnType<typeof load>>['sample']>;

export default function ForCreators() {
  const { sample } = useLoaderData<typeof loader>(); const t = useT(); const { mediaLab } = useRoot();
  const search = useSearchParams(); const q = `?${search.toString()}`;
  const start = withUtm('/signup?next=/studio', q); const founding = withUtm(FOUNDING_CREATORS_URL, q);
  // 머리의 3D가 뜨면 그 장면을 한 장 찍어 아래 그림들(포트폴리오 · Media Lab · 3D 칸)에 쓴다 — 같은 샘플을 브라우저에서 그린 것
  const [shot, setShot] = useState<string | null>(null);
  const still = shot ?? sample?.cover ?? null;
  useEffect(() => { sendEvent({ kind: 'landing_view' }); }, []); // 하루 한 사람 한 번은 서버가 거른다
  const cta = (
    <div className="lf-fc-cta">
      <LinkButton href={founding} variant="primary" size="lg" trailing={<ArrowRight size={16} />}>{t('Become a Founding Creator')}</LinkButton>
      <LinkButton href={start} variant="secondary" size="lg">{t('Create your showcase')}</LinkButton>
    </div>
  );
  return (
    <main className="lf-fc">
      <section className="lf-fc-hero" aria-labelledby="fc-title">
        <div className="lf-fc-hero__text">
          <span className="lf-fc-badge"><Box size={14} aria-hidden />{t('For LEGO builders')}</span>
          <h1 id="fc-title" className="lf-fc-hero__title"><span>{t('Show your build in 3D.')}</span> <span>{t('Share it everywhere.')}</span></h1>
          <p className="lf-fc-hero__lead">{t(mediaLab ? DESCRIPTION : DESCRIPTION_SOON)}</p>
          {cta}
          <p className="lf-fc-hero__note">{t('Free to start · Keep posting on Instagram and Rebrickable — link them from your page.')}</p>
        </div>
        {sample && (
          <figure className="lf-fc-hero__art">
            <SampleStage sample={sample} onShot={setShot} />
            <figcaption className="lf-fc-hero__cap">{t('Sample model: {title}', { title: sample.title })} <Link href={`/projects/${sample.id}`} className="lf-fc-link">{t('Source and license')}</Link></figcaption>
          </figure>
        )}
      </section>

      <section className="lf-fc-sec" aria-labelledby="fc-get">
        <Head id="fc-get" eyebrow={t('What you get')} title={t('One build, four ways to use it.')} />
        <ul className="lf-fc-bento">
          <li className="lf-fc-tile lf-fc-tile--wide">
            <TileText title={t('One portfolio. One link.')} body={t('Your works, your links and your store on one page with your @handle. Send one link instead of five.')} />
            <PortfolioArt still={still} />
          </li>
          <li className="lf-fc-tile">
            <TileText title={t('Create once. Share everywhere.')} soon={!mediaLab} body={t('Media Lab turns your 3D model into still images and turntable videos in your browser, sized for each app.')}
              more={sample && mediaLab ? <Link href="/tools/media/try" className="lf-fc-link">{t('Try it free with a sample')}<ArrowRight size={14} aria-hidden /></Link> : undefined} />
            <FramesArt still={still} title={sample?.title ?? ''} />
          </li>
          <li className="lf-fc-tile">
            <TileText title={t('Beyond static images.')} body={t('Visitors turn the model around, zoom in and open the parts list, instead of seeing one angle in a feed.')} />
            <ViewerArt still={still} parts={sample?.parts ?? null} />
          </li>
          <li className="lf-fc-tile lf-fc-tile--wide">
            <TileText title={t('Your work. Your store.')} body={t('Link Rebrickable or your own shop with a clear free, paid or sold-out label. Lefa doesn’t sell anything and takes no commission.')} />
            <StoreArt />
          </li>
        </ul>
      </section>

      <section className="lf-fc-sec" aria-labelledby="fc-vs">
        <Head id="fc-vs" eyebrow={t('Today and with Lefa')} title={t('One work instead of a pile of tools.')} />
        <div className="lf-fc-vs">
          <div className="lf-fc-vs__col">
            <h3 className="lf-fc-vs__h">{t.ctx('Today', 'landing')}</h3>
            <ul className="lf-fc-vs__list">
              {['Render the model yourself', 'Edit a promo video by hand', 'Make each social post', 'Guess where your visitors come from', 'Update sale links one by one', 'Keep a portfolio somewhere else'].map((s) => <li key={s}>{t(s)}</li>)}
            </ul>
            <p className="lf-fc-vs__foot">{t('Several tools, all by hand.')}</p>
          </div>
          <div className="lf-fc-vs__col lf-fc-vs__col--lefa">
            <h3 className="lf-fc-vs__h">{t('With Lefa')}</h3>
            <p className="lf-fc-vs__in"><Upload size={18} aria-hidden />{t('Upload one model file')}</p>
            <ArrowDown size={18} aria-hidden className="lf-fc-vs__arrow" />
            <ul className="lf-fc-vs__list lf-fc-vs__list--out">
              {['A 3D page people can turn around', 'Images and turntable videos for social posts', 'Stats: views, where visitors come from and link clicks', 'Sale links and your portfolio'].map((s) => <li key={s}><Check size={16} aria-hidden />{t(s)}{!mediaLab && s.startsWith('Images and') && <> <SoonTag /></>}</li>)}
            </ul>
            <p className="lf-fc-vs__foot">{t('All from one work.')}</p>
          </div>
        </div>
      </section>

      <section className="lf-fc-sec" aria-labelledby="fc-how">
        <Head id="fc-how" eyebrow={t('How it works')} title={t('From files and photos to a page you can share.')} sub={t('Three steps. Your work stays a private draft until you publish.')} />
        <ol className="lf-fc-steps">
          {([['Add your build', 'Upload a 3D file (.io, .ldr, .mpd), add photos, or import what you already posted.'],
            ['Check the preview', 'See what visitors see: 3D, photos, your parts list and your links, before anything is public.'],
            ['Share it', 'Send a link or a share card that shows your build.']] as const).map(([h, p], i) => (
            <li key={h}><span className="lf-fc-steps__n" aria-hidden>{i + 1}</span><h3>{t(h)}</h3><p>{t(p)}</p></li>
          ))}
        </ol>
      </section>

      <section className="lf-fc-sec" aria-labelledby="fc-keep">
        <Head id="fc-keep" eyebrow={t('Keep what you already do')} title={t('Keep your accounts. Lefa connects your work.')} sub={t('Lefa doesn’t sell anything and takes no commission. Links on your page go where you point them.')} />
        <ul className="lf-fc-keep">
          {([[Camera, 'Instagram', 'Import an Instagram archive or paste a link. Your posts come over; your works stay drafts until you publish.'],
            [ExternalLink, 'Rebrickable', 'Keep selling instructions there. Link the page from your work with a clear free, paid or sold-out label.'],
            [Store, 'Your own store', 'Link your shop from your works and your portfolio. Visitors go straight there.'],
            [Video, 'YouTube and Vimeo', 'Link a video you already posted. It plays on your work page and isn’t copied.']] as const).map(([Icon, h, p]) => (
            <li key={h}><Icon size={20} aria-hidden className="lf-fc-keep__icon" /><h3>{t(h)}</h3><p>{t(p)}</p></li>
          ))}
        </ul>
      </section>

      <section className="lf-fc-founding" aria-labelledby="fc-founding">
        <div className="lf-fc-founding__text">
          <p className="lf-fc-eyebrow">{t('Early creator program')}</p>
          <h2 id="fc-founding" className="lf-fc-founding__title">{t('Founding Creators')}</h2>
          <p className="lf-fc-founding__sub">{t('Keep your existing platforms. Join us from the beginning.')}</p>
          <p className="lf-fc-founding__body">{t('We’re inviting the first builders to shape Lefa with us. Benefits and conditions are listed on the application page, so you can decide before you apply.')}</p>
          <div className="lf-fc-cta"><LinkButton href={founding} variant="primary" size="lg" trailing={<ArrowRight size={16} />}>{t('Become a Founding Creator')}</LinkButton></div>
        </div>
        <div className="lf-fc-founding__lists">
          <div className="lf-fc-perks">
            <h3>{t('Free for every creator')}</h3>
            <ul>{['A portfolio page and a page for each work', 'Free images and turntable videos in Media Lab every month', 'A direct line to the team: Settings › Help › Send feedback'].map((s) => <li key={s}><Check size={16} aria-hidden />{t(s)}{!mediaLab && s.includes('Media Lab') && <> <SoonTag /></>}</li>)}</ul>
          </div>
          <div className="lf-fc-perks lf-fc-perks--founding">
            <h3>{t('Founding Creators also get')}</h3>
            <ul>{benefitLines(t, mediaLab).map(({ title: h, body, soon }) => <li key={h}><Check size={16} aria-hidden /><span><b>{h}</b>{soon && <> <SoonTag /></>} {body}</span></li>)}</ul>
          </div>
          <div className="lf-fc-perks lf-fc-perks--maybe">
            <h3>{t('Ideas, not promises yet')}</h3>
            <ul><li><Lightbulb size={16} aria-hidden />{t('We’d like to talk about featuring your work on Lefa’s social accounts — only with your permission.')}</li></ul>
          </div>
        </div>
      </section>

      <section className="lf-fc-sec lf-fc-faq" aria-labelledby="fc-faq">
        <h2 id="fc-faq" className="lf-fc-h2">{t('Questions')}</h2>
        <Accordion>{([
          ['What does it cost?', 'Lefa is free to start. It doesn’t sell anything and takes no commission: links to your store or instructions go straight there.'],
          ['Who owns my work?', 'You do. You keep the copyright, and each work’s License & use settings say what others may do: view the 3D model, download the file, build it. Only post builds you made or have permission to share.'],
          ['Can people download my original file?', 'Only if you allow it. The original file isn’t shared unless you choose “Anyone can download”. A model that can be viewed in a browser can’t be fully protected from copying, so you also choose who can view it in 3D.'],
          ['Do I need a 3D model?', mediaLab ? 'No. A photo is enough to start. Add a model file later for the 3D view, the parts list and Media Lab.' : 'No. A photo is enough to start. Add a model file later for the 3D view and the parts list.'],
          ['What if I want to leave?', 'Download your data as a .zip and delete your account in Settings › Account & privacy. Deleting removes your login, profile, works, posts, photos and parts lists right away. Comments you left on other people’s work show “Deleted account”.'],
        ] as const).map(([qq, a], i) => <AccordionItem key={qq} value={String(i)} title={t(qq)} headingLevel={3}><p className="lf-fc-faq__a">{t(a)}</p></AccordionItem>)}</Accordion>
      </section>

      <section className="lf-fc-end" aria-labelledby="fc-end">
        <h2 id="fc-end" className="lf-fc-end__title">{t('Start with one build.')}</h2>
        <p>{t('A photo or a 3D file is enough to start.')}</p>
        {cta}
      </section>

      <footer className="lf-fc-foot">
        <nav aria-label={t('Footer')} className="lf-fc-foot__links">
          <Link href="/about">{t('About')}</Link><Link href="/help">{t('Help')}</Link><Link href="/terms">{t('Terms')}</Link>
          <Link href="/privacy">{t('Privacy')}</Link><Link href="/copyright">{t('Copyright')}</Link><Link href="/licenses">{t('Open-source notices')}</Link><Link href={CONTACT_URL}>{t('Contact')}</Link>
        </nav>
        <p className="lf-caption">{t('LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.')}</p>
      </footer>
    </main>
  );
}

function Head({ id, eyebrow, title: h, sub }: { id: string; eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="lf-fc-head">
      <p className="lf-fc-eyebrow">{eyebrow}</p>
      <h2 id={id} className="lf-fc-h2">{h}</h2>
      {sub && <p className="lf-fc-sub">{sub}</p>}
    </div>
  );
}

function TileText({ title: h, body, more, soon }: { title: string; body: string; more?: ReactNode; soon?: boolean }) {
  return <div className="lf-fc-tile__text"><h3>{h}{soon && <> <SoonTag /></>}</h3><p>{body}</p>{more}</div>;
}

/**
 * 머리의 샘플 3D: 화면에 들어오면 그때 불러와(Media Lab과 같은 loadModel) 천천히 돈다. 끌면 멈추고 손으로 돌린다.
 * 휠은 페이지 스크롤로 두고(확대 안 함), 휴대폰은 세로로 밀면 스크롤 · 가로로 밀면 회전. 움직임 줄이기면 돌지 않는다 · 화면 밖이면 멈춘다. 돌기는 버튼으로 켜고 끈다 (WCAG 2.2.2)
 */
function SampleStage({ sample, onShot }: { sample: Sample; onShot: (png: string) => void }) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null); const host = useRef<HTMLDivElement>(null); const viewer = useRef<ModelViewer | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle'); const [pct, setPct] = useState(0);
  const [spin, setSpin] = useState(false); const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = host.current; const box = wrap.current; if (!el || !box) return;
    const abort = new AbortController(); let v: ModelViewer | null = null; let started = false;
    const stopWheel = (e: WheelEvent) => e.stopPropagation();
    box.addEventListener('wheel', stopWheel, { capture: true });
    const io = new IntersectionObserver(([e]) => {
      setSeen(!!e?.isIntersecting);
      if (!e?.isIntersecting || started) return;
      started = true; setState('loading');
      import('@/lib/media/model').then(({ loadModel }) => loadModel(el, sample.revisionId, { camera: sample.camera, onProgress: setPct, signal: abort.signal })).then((m) => {
        if (abort.signal.aborted) { m.viewer.dispose(); return; }
        v = m.viewer; viewer.current = v; v.rotateSpeed = 'slow';
        const canvas = el.querySelector('canvas'); if (canvas) canvas.style.touchAction = 'pan-y';
        setState('ready'); onShot(v.snapshot());
        setSpin(!matchMedia('(prefers-reduced-motion: reduce)').matches);
      }).catch(() => { if (!abort.signal.aborted) setState('error'); });
    }, { rootMargin: '120px' });
    io.observe(box);
    return () => { io.disconnect(); abort.abort(); box.removeEventListener('wheel', stopWheel, { capture: true }); v?.dispose(); viewer.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sample.revisionId]);
  useEffect(() => { if (viewer.current) viewer.current.autoRotate = spin && seen; }, [spin, seen, state]);
  return (
    <div ref={wrap} className="lf-fc-stage" data-state={state} onPointerDown={(e) => { if (!(e.target as Element).closest('button')) setSpin(false); }}>
      {sample.cover && state !== 'ready' && <img src={sample.cover} alt="" className="lf-fc-stage__poster" />}
      <div ref={host} className="lf-fc-stage__canvas" role="img" aria-label={t('{title}, a sample 3D model. Drag to rotate it.', { title: sample.title })} />
      <span className="lf-fc-stage__tag">{t('Sample')}</span>
      {state === 'ready' && <span className="lf-fc-stage__hint" aria-hidden><RotateCw size={14} />{t('Drag to rotate')}</span>}
      {(state === 'loading' || state === 'idle') && <span className="lf-fc-stage__state" role="status">{state === 'loading' && t('Loading the 3D view… {pct}%', { pct: Math.round(pct * 100) })}</span>}
      {state === 'error' && <span className="lf-fc-stage__state">{t('Couldn’t load the 3D model.')}</span>}
      {state === 'ready' && (
        <button type="button" className="lf-fc-stage__spin" aria-pressed={spin} aria-label={t('Auto-rotate')} title={t('Auto-rotate')} onClick={() => setSpin(!spin)}>
          {spin ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
        </button>
      )}
    </div>
  );
}

/* 받는 것 4칸의 그림 — 실제 화면 조각을 줄여 만든 것 (꾸민 작품 · 사람 없음: 이름은 "Your name", 그림은 머리의 샘플). 화면 읽기에는 칸의 글이 있어 숨긴다 */
const Still = ({ src }: { src: string | null }) => (src ? <img src={src} alt="" loading="lazy" /> : <Box size={28} aria-hidden />);

function PortfolioArt({ still }: { still: string | null }) {
  const t = useT();
  return (
    <div className="lf-fc-art lf-fc-pf" aria-hidden>
      <div className="lf-fc-pf__banner" />
      <div className="lf-fc-pf__who"><span className="lf-fc-pf__av">Y</span><span><b>{t('Your name')}</b><small>@yourname</small></span></div>
      <div className="lf-fc-pf__links"><span><Camera size={14} />Instagram</span><span><ExternalLink size={14} />Rebrickable</span><span><Store size={14} />{t('Your own store')}</span></div>
      <div className="lf-fc-pf__works"><span className="lf-fc-pf__work"><Still src={still} /></span><span className="lf-fc-pf__work" /><span className="lf-fc-pf__work" /></div>
    </div>
  );
}

function FramesArt({ still, title: name }: { still: string | null; title: string }) {
  const t = useT();
  // 배경은 Media Lab이 실제로 그리는 것 (lib/media/labels)
  const frames: [string, MediaBackground, boolean][] = [['4:5', 'studio_light', false], ['9:16', 'brick_red', true], ['1:1', 'studio_dark', false]];
  return (
    <div className="lf-fc-art lf-fc-frames" aria-hidden>
      {frames.map(([ar, bg, video]) => (
        <span key={ar} className="lf-fc-frame" data-ar={ar} data-dark={BACKGROUNDS[bg].dark || undefined} style={{ background: BACKGROUNDS[bg].swatch }}>
          {video && <span className="lf-fc-frame__pill"><Video size={12} />{t('Video')}</span>}<Still src={still} /><b>{name}</b>
        </span>
      ))}
    </div>
  );
}

function ViewerArt({ still, parts }: { still: string | null; parts: number | null }) {
  const t = useT();
  return (
    <div className="lf-fc-art lf-fc-view" aria-hidden>
      <div className="lf-fc-view__stage"><Still src={still} /><span className="lf-fc-view__hint"><RotateCw size={12} />{t('Drag to rotate')}</span></div>
      <div className="lf-fc-view__tabs"><span data-on>{t('3D model')}</span><span>{t('Photos')}</span><span>{t('Parts')}{parts ? ` · ${t.num(parts)}` : ''}</span></div>
    </div>
  );
}

function StoreArt() {
  const t = useT();
  const rows: [string, string, 'success' | 'warning' | 'neutral'][] = [
    [t('Instructions on Rebrickable'), t('Paid'), 'warning'], [t('Free building guide (PDF)'), t('Free'), 'success'], [t('Instructions in your own store'), t('Sold out'), 'neutral']];
  return (
    <div className="lf-fc-art lf-fc-store" aria-hidden>
      <b className="lf-fc-store__title">{t('Elsewhere')}</b>
      <ul>{rows.map(([name, label, tone]) => <li key={name}><ExternalLink size={14} /><span>{name}</span><Tag color={tone} dot={false}>{label}</Tag></li>)}</ul>
      <small>{t('Opens another site. Lefa doesn’t sell this — price and files are the seller’s.')}</small>
    </div>
  );
}
