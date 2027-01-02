// CBT의 lefa.pics/ 한 장 (계약 §1.6 · §3.1, 승인 시안): 소개 → Sample Car를 스크롤로 돌려보기 · 조립 · 영상 · 부품 → 실물 작품 · 스토리 → 알림 신청.
// 앱 내비게이션이 없다. 첫 화면은 정지 그림이고 3D(three)는 그 뒤에 받는다. 움직임은 engine.ts, 3D는 car3d.ts
import { Globe, SunMoon } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import { DropdownMenu, IconButton } from 'ultima-ds';
import { useApplyOpen } from '@/components/cbt-apply/useApplyOpen';
import { LanguageMenuItems } from '@/components/LanguageControls';
import Link from '@/components/Link';
import { Logo } from '@/components/Logo';
import { ThemeMenuItems } from '@/components/ThemeControls';
import { WaitlistForm, type WaitlistView } from '@/components/waitlist/WaitlistForm';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { Button } from '@/ui';
import type { load } from '@api/loaders/home';
import { LANDING } from './config';
import { startLanding, type Assets, type Controls } from './engine';
import type { PresetId } from './layout';
import '@/styles/launch.css';

const PartsScene = lazy(() => import('./PartsScene'));

export type Launch = Awaited<ReturnType<typeof load>>['launch'];

const PRESET_NAMES: [PresetId, string][] = [['dark', 'Studio'], ['paper', 'Warm paper'], ['red', 'Brick red']];
const RATIOS: [string, number][] = [['9:16', 9 / 16], ['1:1', 1], ['16:9', 16 / 9]];
const SEGMENTS: [string, number][] = [['Whole', 2], ['Close-up', 3], ['Ending', 2]];
const MARKS = [110, 160, 260, 220, 230, 240, 200, 180, 250];
const CAR_CREDIT = 'Model: James Jessiman · LDraw sample model';

export function LaunchHome({ launch }: { launch: Launch }) {
  const t = useT(); const { theme, now } = useRoot();
  const root = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls>({ preset: 'dark', ratio: 9 / 16, playing: true, clock: 0, dragAz: 0 });
  const [preset, setPreset] = useState<PresetId>('dark');
  const [ratio, setRatio] = useState(9 / 16);
  const [playing, setPlaying] = useState(true);
  const [assets, setAssets] = useState<Assets | null>(null);
  const [view, setView] = useState<WaitlistView>('loading');
  const applyOpen = useApplyOpen(); // CBT 참여 신청으로 들어가는 길 (신청이 닫혀 있으면 보이지 않는다)

  useEffect(() => startLanding(root.current!, controls, setAssets), []);

  const toSignup = (e: MouseEvent) => {
    e.preventDefault();
    root.current?.querySelector('#signup')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    root.current?.querySelector<HTMLElement>('#signup')?.focus({ preventScroll: true });
  };

  return (
    <div className="lc-root" ref={root}>
      <header className="lc-header" data-lc="header">
        <span className="lc-logo"><Logo size={24} /><span aria-hidden>Lefa</span></span>
        <span className="lc-tools">
          <DropdownMenu aria-label={t('Language')} width={180} trigger={<IconButton variant="ghost" icon={<Globe size={18} />} aria-label={t('Language')} />}><LanguageMenuItems /></DropdownMenu>
          <DropdownMenu aria-label={t('Theme')} width={180} trigger={<IconButton variant="ghost" icon={<SunMoon size={18} />} aria-label={t('Theme')} />}><ThemeMenuItems initial={theme} /></DropdownMenu>
        </span>
      </header>

      <main>
        <div className="lc-frame" data-lc="frame" aria-hidden />
        <img className="lc-poster" data-lc="poster" src={LANDING.poster} alt={t('A red LEGO car, the LDraw sample model')} width={1200} height={900} fetchPriority="high" />
        <canvas className="lc-gl" data-lc="gl" role="img" aria-label={t('3D model of the sample car. As you scroll it turns, comes apart, is rebuilt and spreads into a parts list.')} />
        <div className="lc-hud" data-lc="hud" aria-hidden><b>Sample Car</b><div><div className="lc-track"><i data-lc="bar" /></div><span className="lc-time" data-lc="time" /></div></div>

        <section className="lc-layer lc-layer--hero" data-lc="layer"><div className="lc-copy">
          <span className="lc-beta">{t('Closed beta in progress')}</span>
          <h1>{t('See your LEGO\nfrom every side,\nthen film it')}</h1>
          <p>{t('Lefa is a place to show your LEGO creations. You can post works you designed as 3D files and works you built with real bricks.')}</p>
          <div className="lc-row"><a className="ult-button lc-pill" data-variant="primary" data-size="lg" href="#signup" onClick={toSignup}><span className="ult-button__label">{t('Get the open beta notice')}</span></a>
            {applyOpen && <Link className="ult-button lc-pill" data-variant="secondary" data-size="lg" href="/apply?entry=home"><span className="ult-button__label">{t('Apply for the closed beta')}</span></Link>}
          </div>
        </div></section>

        <section className="lc-layer" data-lc="layer" data-off=""><div className="lc-copy">
          <h2>{t('Show it\nfrom every side')}</h2>
          <p>{t('Drag the car sideways to turn it yourself.')}</p>
          <div className="lc-row lc-row--dock">
            <Button className="lc-pill" variant="secondary" size="lg" onClick={() => { controls.current.dragAz += Math.PI / 6; }}>{t('Turn left')}</Button>
            <Button className="lc-pill" variant="secondary" size="lg" onClick={() => { controls.current.dragAz -= Math.PI / 6; }}>{t('Turn right')}</Button>
          </div>
        </div></section>

        <section className="lc-layer" data-lc="layer" data-off=""><div className="lc-copy">
          <h2>{t('Just in the order\nyou built it')}</h2>
          <p>{t('Scattered parts find their places, one build step at a time.')}</p>
          <span className="lc-big"><span data-lc="stepno">0</span><small data-lc="steps" data-label={t('of # steps')} /></span>
        </div></section>

        <section className="lc-layer lc-layer--video" data-lc="layer" data-off=""><div className="lc-copy">
          <h2>{t('And it becomes\na video')}</h2>
          <p>{t('Pick a mood and the camera moves on its own.')}</p>
          <div className="lc-row lc-row--presets" role="group" aria-label={t('Video preset')}>
            {PRESET_NAMES.map(([id, label]) => <Button key={id} className="lc-pill" variant={preset === id ? 'primary' : 'secondary'} size="lg" aria-pressed={preset === id}
              onClick={() => { controls.current.preset = id; controls.current.clock = 0; setPreset(id); }}>{t(label)}</Button>)}
          </div>
          <div className="lc-row lc-row--ratios" role="group" aria-label={t('Aspect ratio')}>
            {RATIOS.map(([label, v]) => <Button key={label} className="lc-pill" variant={ratio === v ? 'primary' : 'secondary'} size="lg" aria-pressed={ratio === v}
              onClick={() => { controls.current.ratio = v; setRatio(v); }}>{label}</Button>)}
            <Button className="lc-pill" variant="secondary" size="lg" onClick={() => { controls.current.playing = !playing; setPlaying(!playing); }}>{playing ? t('Pause') : t('Play')}</Button>
          </div>
        </div></section>

        <section className="lc-layer lc-layer--top" data-lc="layer" data-off=""><div className="lc-copy">
          <h2>{t('The parts you need,\nand about what they cost')}</h2>
          <p>{t('This is the Parts tab from a work page. Pieces are counted by kind and colour, with an estimate of what buying them would cost.')}</p>
        </div></section>

        <section className="lc-layer lc-layer--side" data-lc="layer" data-off=""><div className="lc-copy">
          <h2>{t('No 3D file?\nThat’s fine')}</h2>
          <p>{t('If you built it with real bricks, a few photos are enough. Make a work page and keep a build log.')}</p>
        </div></section>

        <section className="lc-layer" data-lc="layer" data-off=""><div className="lc-copy">
          <h2>{t('Photos become\na video')}</h2>
          <p>{t('Even a single photo makes a video that moves from the whole build into the details. No 3D file needed.')}</p>
          <ol className="lc-segs" aria-label={t('Detail Reveal scenes')}>
            {SEGMENTS.map(([label, sec]) => <li key={label} className="lc-seg" data-lc="seg">{t.ctx(label, 'reveal')}<span>{t('{n}s', { n: sec })}</span></li>)}
          </ol>
        </div></section>

        <section className="lc-layer lc-layer--side" data-lc="layer" data-off=""><div className="lc-copy">
          <h2>{t('We’ll show you\nhow to shoot it')}</h2>
          <p>{t('First time? No problem. The app walks you through the stand, the light and how many photos you need.')}</p>
        </div></section>

        <section className="lc-layer lc-layer--top" data-lc="layer" data-off=""><div className="lc-copy">
          <h2>{t('Tell the story\nof your work')}</h2>
          <p>{t('Stack your own words, close-up scenes and build log as blocks to introduce the work.')}</p>
        </div></section>

        {/* 화면 창: 둘러보는 그림이라 누를 수 없다 (inert). 부품 탭만 실제 컴포넌트 */}
        <div className="lc-screen" data-lc="screen-parts" inert><div className="lc-host">{assets && <Suspense><PartsScene parts={assets.parts} prices={assets.prices} now={now || Date.now()} /></Suspense>}</div></div>
        {([['work', 'Example of a work page made with photos'], ['howto', 'The how-to-shoot guide'], ['story', 'Example of a work story']] as const).map(([name, label]) => (
          <div key={name} className="lc-screen" data-lc={`screen-${name}`}><div className="lc-host"><img alt={t(label)} decoding="async" /></div></div>
        ))}
        <div aria-hidden>{[0, 1, 2, 3].map((n) => <figure key={n} className={`lc-shot lc-shot--${n}`} data-lc="shot"><img src={LANDING.photo} alt="" loading="lazy" /></figure>)}</div>
        <div className="lc-pframe" data-lc="pframe">
          <img src={LANDING.photo} alt={t('Return of the King LEGO diorama, previewed as a video')} loading="lazy" />
          <b aria-hidden>Return of the King</b>
          <div className="lc-pctl" aria-hidden><div className="lc-track"><i data-lc="pbar" /></div><span className="lc-time" data-lc="ptime">0:00 / 0:07</span></div>
        </div>

        <div aria-hidden>{MARKS.map((h, n) => <div key={n} className="lc-mark" data-lc="mark" style={{ height: `${h}vh` }} />)}<div className="lc-gap" /></div>

        <section id="signup" className="lc-signup" data-lc="signup" tabIndex={-1} aria-label={t('Open beta notice')}>
          <div className="lc-signup__in">
            {(view === 'loading' || view === 'form') && (
              <div className="lc-shead">
                <span className="lc-tag"><i />{t('Closed beta in progress')}</span>
                <h2>{t('Open beta notice')}</h2>
                <p>{t('We’ll email you when the open beta that anyone can use is ready.')}</p>
              </div>
            )}
            <WaitlistForm entry="home" onViewChange={setView} />
            {applyOpen && (
              <p className="lc-apply">{t('Want to try it before then?')} <Link href="/apply?entry=home" className="lc-tlink">{t('Apply for the closed beta')}</Link></p>
            )}
          </div>

          {launch.featured.length > 0 && (
            <div className="lc-featured">
              <h2>{t('Approved works')}</h2>
              <ul>
                {launch.featured.map((c) => (
                  <li key={c.href}>
                    <Link href={c.href}>
                      {c.image && <img src={c.image} alt="" loading="lazy" />}
                      <b>{c.title}</b>
                      {c.author && <span>{c.author}</span>}
                      {c.credit && <small>{c.credit}</small>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </main>

      <span className="lc-credit" data-lc="credit" data-car={CAR_CREDIT} data-photo={t('Work by Dorothy Whitman · Photo by Bill Ward · CC BY 2.0 · Wikimedia Commons · cropped')}>{CAR_CREDIT}</span>
      <span className="lc-cue" data-lc="cue">{t('Scroll down')}</span>
      <footer className="lc-footer">
        <nav>
          <Link href="/privacy" className="lc-tlink">{t('Privacy notice')}</Link>
          {launch.contact && <a className="lc-tlink" href={`mailto:${launch.contact}`}>{t('Contact {email}', { email: launch.contact })}</a>}
          <Link href="/waitlist/cancel" className="lc-tlink">{t('Cancel a sign-up')}</Link>
        </nav>
        <p>{CAR_CREDIT}</p>
        <p>Parts: LDraw Parts Library (CC BY 2.0 · 4.0)</p>
        <p>{t('LEGO is a trademark of the LEGO Group, which does not sponsor or endorse Lefa.')}</p>
      </footer>
    </div>
  );
}
