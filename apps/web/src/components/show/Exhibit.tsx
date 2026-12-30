// 전시 모드 (?mode=exhibit): 공개한 장면만 차례로 되풀이한다. 일시 정지 · 이전 · 다음 · 전체 화면 · 끝내기.
// 직접 끌면 멈추고 '이어서 보기'. 장면이 없으면 천천히 돌기만 한다 (다시 시도를 되풀이하지 않는다). 움직임 줄이기면 자동 넘김 · 돌기를 끈다
import { ChevronLeft, ChevronRight, Expand, Pause, Play, Shrink, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, IconButton, Progress } from 'ultima-ds';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { sceneAt, SHOW_CONFIG } from '@api/lib/story-show';
import { SceneText } from './Landing';
import { Credit } from './parts';
import { NARROW_QUERY, reducedMotion, restPose, useShowViewer, type ShowData } from './useShowViewer';

export function Exhibit({ data }: { data: ShowData }) {
  const t = useT(); const router = useRouter(); const sp = useSearchParams();
  const { work, author, scenes, model } = data;
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const { status, stage } = useShowViewer(model, host);
  const threeD = !!model && status !== 'failed';
  const start = sceneAt(scenes, sp.get('point'));
  const [index, setIndex] = useState(Math.max(0, start));
  // ?point=로 들어오면 그 장면에 멈춰 선다
  const [playing, setPlaying] = useState(start < 0);
  const [manual, setManual] = useState(false);
  const [calm, setCalm] = useState(false);
  const [full, setFull] = useState<boolean | null>(null); // null = 전체 화면을 못 쓰는 곳 (단추를 두지 않는다)
  const [shown, setShown] = useState(0); // '이어서 보기'가 지금 장면을 다시 맞추게
  const scene = scenes[index];
  const auto = playing && !manual && !calm && scenes.length > 1 && (status !== 'loading');

  useEffect(() => { setCalm(reducedMotion()); }, []);
  // 오래 틀어 두는 화면이 꺼지지 않게 (다른 탭에 갔다 오면 다시 잡는다)
  useEffect(() => {
    let lock: WakeLockSentinel | null = null; let gone = false;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {});
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { gone = true; document.removeEventListener('visibilitychange', hold); void lock?.release().catch(() => {}); };
  }, []);
  // 창 크기 · 전체 화면이 바뀌면 지금 장면을 새 화면비로 다시 건다 (직접 돌리는 중에는 그대로)
  const [sized, setSized] = useState(0);
  const turning = useRef(false);
  turning.current = manual;
  useEffect(() => {
    let id = 0;
    const resized = () => { window.clearTimeout(id); id = window.setTimeout(() => { if (!turning.current) setSized((n) => n + 1); }, 150); };
    window.addEventListener('resize', resized);
    return () => { window.clearTimeout(id); window.removeEventListener('resize', resized); };
  }, []);
  useEffect(() => {
    if (!document.fullscreenEnabled) return;
    const changed = () => setFull(!!document.fullscreenElement);
    changed();
    document.addEventListener('fullscreenchange', changed);
    return () => { document.removeEventListener('fullscreenchange', changed); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, []);

  const go = useCallback((d: number) => { if (!scenes.length) return; setManual(false); setIndex((i) => (i + d + scenes.length) % scenes.length); }, [scenes.length]);
  const toggle = useCallback(() => {
    if (manual) { setManual(false); setPlaying(true); setShown((n) => n + 1); } else setPlaying((p) => !p);
  }, [manual]);
  const resume = () => { setManual(false); setPlaying(true); setShown((n) => n + 1); };

  useEffect(() => {
    if (!auto || !scene) return;
    const id = window.setTimeout(() => go(1), scene.holdMs + scene.transitionMs);
    return () => window.clearTimeout(id);
  }, [auto, index, shown]); // eslint-disable-line react-hooks/exhaustive-deps

  // 무대의 틀: 글과 조작 줄을 피한다
  useEffect(() => {
    if (!stage) return;
    const media = window.matchMedia(NARROW_QUERY);
    const frame = () => stage.viewer.setFrame(SHOW_CONFIG.frames[media.matches ? 'narrow' : 'wide'].exhibit);
    frame();
    media.addEventListener('change', frame);
    return () => media.removeEventListener('change', frame);
  }, [stage]);

  // 지금 장면을 건다
  useEffect(() => {
    if (!stage || !host.current) return;
    const { viewer, lib, home } = stage;
    const live = scene?.live;
    if (live) {
      const v = live.view;
      const distance = Math.hypot(v.position[0] - v.target[0], v.position[1] - v.target[1], v.position[2] - v.target[2]);
      viewer.applyScene({
        camera: { position: v.position, target: v.target, fov: v.fov, roll: v.roll, ...(v.ortho === null ? {} : { projection: 'orthographic' as const, orthoHalfHeight: lib.orthoHalfHeight(distance, v.fov, v.ortho) }) },
        aspect: scene.image ? scene.image.width / scene.image.height : 4 / 3,
        highlight: live.partIds, outline: live.style.outline, color: live.style.color ?? undefined, othersOpacity: 1 - live.style.dim,
      }, { ms: scene.transitionMs });
    } else {
      viewer.restoreScene();
      viewer.setOrthographic(false);
      const f = SHOW_CONFIG.frames[window.matchMedia(NARROW_QUERY).matches ? 'narrow' : 'wide'].exhibit;
      const rest = restPose(stage, 'home', (f.w * host.current!.clientWidth) / Math.max(1, f.h * host.current!.clientHeight));
      viewer.setCamera({ position: rest.position, target: rest.target, fov: rest.fov }, 600);
    }
    if (root.current) root.current.dataset.camera = (live?.view.position ?? home.position).map((n) => n.toFixed(1)).join(',');
  }, [stage, index, shown, sized]); // eslint-disable-line react-hooks/exhaustive-deps

  // 장면이 없으면 천천히 돌기만
  useEffect(() => {
    if (!stage || scenes.length) return;
    stage.viewer.rotateSpeed = 'slow';
    stage.viewer.autoRotate = playing && !manual && !calm;
    return () => { stage.viewer.autoRotate = false; };
  }, [stage, scenes.length, playing, manual, calm]);

  useEffect(() => {
    if (!stage) return;
    stage.viewer.onNavigateStart = () => setManual(true);
    return () => { stage.viewer.onNavigateStart = null; };
  }, [stage]);

  // 지금 장면의 칸이 보이게
  useEffect(() => {
    const box = strip.current; const el = box?.children[index] as HTMLElement | undefined;
    if (box && el) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.clientWidth) / 2, behavior: reducedMotion() ? 'instant' : 'smooth' });
  }, [index]);

  const exit = `/projects/${work.id}/show`;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (e.altKey || e.metaKey || e.ctrlKey || at.closest('input, textarea, select, [role="dialog"]')) return;
      if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === ' ' && !at.closest('button, a')) toggle();
      else if (e.key === 'Escape' && !document.fullscreenElement) router.push(exit);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [go, toggle, exit, router]);

  const still = scene && (!threeD || !scene.live || status === 'loading') ? scene.image : !scene && !threeD && work.cover ? { url: work.cover } : null;
  return (
    <div ref={root} className="lf-showp lf-showp--exhibit" data-theme="dark" data-testid="show-exhibit" data-view={threeD ? '3d' : 'captures'}
      data-ready={status !== 'loading' ? '1' : undefined} data-current={scene?.id} data-playing={auto || undefined} data-manual={manual || undefined}>
      <header className="lf-showp__top">
        <div className="lf-showp__id"><h1>{work.title}</h1><span>{author.displayName}</span></div>
        <span className="lf-grow" />
        {full !== null && <Button variant="ghost" leadingIcon={full ? <Shrink size={16} /> : <Expand size={16} />} aria-label={t(full ? 'Exit full screen' : 'Full screen')}
          onClick={() => void (full ? document.exitFullscreen() : root.current!.requestFullscreen()).catch(() => {})}><span className="lf-showp__wide">{t(full ? 'Exit full screen' : 'Full screen')}</span></Button>}
        <LinkButton href={exit} variant="secondary" icon={<X size={16} />}>{t('Exit')}</LinkButton>
      </header>
      <main>
        <div className="lf-showp__stage">
          {threeD && <div ref={host} className="lf-showp__canvas" />}
          {still && <img className="lf-showp__still" key={still.url} src={still.url} alt={scene?.alt || scene?.title || work.title} />}
          {status === 'loading' && <Progress className="lf-showp__loading" aria-label={t('Loading 3D model')} />}
        </div>
        {/* 알림 영역은 그대로 두고 안의 글만 갈아 끼운다 (새로 만든 영역은 읽어 주지 않는다) */}
        <div aria-live={auto ? 'off' : 'polite'}>{scene && <div className="lf-showp__story" key={scene.id}><SceneText scene={scene} n={index + 1} total={scenes.length} /></div>}</div>
      </main>
      {manual && (
        <div className="lf-showp__paused">
          <span>{t('You’re turning it')}</span>
          <Button variant="primary" leadingIcon={<Play size={16} />} onClick={resume}>{t('Keep watching')}</Button>
        </div>
      )}
      <footer className="lf-showp__dock">
        {!scenes.length && threeD && !calm && (
          <div className="lf-showp__transport">
            <IconButton variant="secondary" className="lf-showp__play" icon={playing && !manual ? <Pause size={22} /> : <Play size={22} />} aria-label={t(playing && !manual ? 'Pause' : 'Play')} onClick={toggle} />
          </div>
        )}
        {scenes.length > 1 && (
          <>
            <div className="lf-showp__transport">
              <IconButton variant="ghost" icon={<ChevronLeft size={20} />} aria-label={t('Previous scene')} onClick={() => go(-1)} />
              {!calm && <IconButton variant="secondary" className="lf-showp__play" icon={playing && !manual ? <Pause size={22} /> : <Play size={22} />} aria-label={t(playing && !manual ? 'Pause' : 'Play')} onClick={toggle} />}
              <IconButton variant="ghost" icon={<ChevronRight size={20} />} aria-label={t('Next scene')} onClick={() => go(1)} />
            </div>
            <div className="lf-showp__chapters" ref={strip}>
              {scenes.map((s, i) => (
                <button key={s.id} type="button" aria-current={i === index ? 'step' : undefined} aria-label={s.title || t('Scene {n}', { n: i + 1 })} onClick={() => { setManual(false); setIndex(i); setShown((n) => n + 1); }}>
                  {s.image && <img src={s.image.url} alt="" />}
                  <span aria-hidden>{s.title || t('Scene {n}', { n: i + 1 })}</span>
                  {i === index && auto && <i aria-hidden key={`${index}.${shown}`} style={{ animationDuration: `${s.holdMs + s.transitionMs}ms` }} />}
                </button>
              ))}
            </div>
          </>
        )}
        <Credit work={work} />
      </footer>
    </div>
  );
}
