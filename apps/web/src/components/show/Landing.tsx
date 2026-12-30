// 작품 전용 랜딩: 큰 작품명 → 작가가 정한 장면(스크롤에 따라 카메라 · 강조 · 글) → 조립 → 직접 돌려 보기 → 작가 · 다음 작품.
// 3D가 없으면(캡처만 공개 · 볼 수 없음 · 실패) 같은 순서의 캡처와 글. 장면이 없으면 첫 화면 · 직접 돌려 보기 · 작가만.
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Box, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, IconButton, Progress } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { useSearchParams } from '@/lib/navigation';
import { belowTitle, mixColor, mixPose, mixRect, orbit, sceneAt, scrollAt, SHOW_CONFIG, stepAt, type Pose, type Rect, type ShowScene } from '@api/lib/story-show';
import { Author, Bar } from './parts';
import { NARROW_QUERY, reducedMotion, restPose, useShowViewer, type ShowData, type Stage } from './useShowViewer';

type Stop =
  | { key: 'hero' | 'build' | 'free'; scene?: undefined }
  | { key: string; scene: ShowScene; index: number };

const bgOf = (s: Stop) => (s.scene ? SHOW_CONFIG.bg.scenes[s.index % SHOW_CONFIG.bg.scenes.length]! : SHOW_CONFIG.bg[s.key as 'hero' | 'build' | 'free']);
function rectOf(s: Stop, narrow: boolean): Rect {
  const f = SHOW_CONFIG.frames[narrow ? 'narrow' : 'wide'];
  if (s.scene) return s.index % 2 ? f.sceneRight : f.sceneLeft;
  return f[s.key as 'hero' | 'build' | 'free'];
}
/** 그 자리의 카메라. 시야각은 틀의 화면비에 맞춰 저장한 화면이 다 담기게 */
function poseOf(s: Stop, stage: Stage, aspect: number): Pose {
  const view = s.scene?.live?.view;
  if (view) {
    const image = s.scene!.image;
    return { position: view.position, target: view.target, fov: Math.min(100, stage.lib.viewFov(view.fov, aspect, image ? image.width / image.height : 4 / 3)), roll: view.roll, zoom: view.ortho };
  }
  // 첫 화면 · 조립 · 직접 보기 · 3D를 못 보는 장면
  return restPose(stage, s.key === 'hero' ? 'start' : 'home', aspect);
}

export function SceneText({ scene, n, total }: { scene: ShowScene; n: number; total: number }) {
  const t = useT();
  const lit = scene.live && scene.live.style.dim > 0 ? scene.live.partIds.length : 0;
  return (
    <>
      <p className="lf-showp__num">{n} / {total}</p>
      <h2>{scene.title || t('Scene {n}', { n })}</h2>
      {/* 긴 글은 칸 안에서 넘겨 읽는다 (키보드로도) */}
      {scene.description && <p className="lf-showp__desc" tabIndex={scene.description.length > 160 ? 0 : undefined}>{scene.description}</p>}
      {lit > 0 && <p className="lf-showp__fact">{lit === 1 ? t('1 part stands out here') : t('{n} parts stand out here', { n: lit })}</p>}
    </>
  );
}

export function Landing({ data }: { data: ShowData }) {
  const t = useT(); const sp = useSearchParams();
  const { work, author, scenes, model, next } = data;
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const { status, stage } = useShowViewer(model, host);
  const threeD = !!model && status !== 'failed';
  // 조립은 장면이 있는 작품만 (장면이 없으면 첫 화면 · 직접 보기 · 작가)
  const build = threeD && scenes.length && data.build ? data.build : null;
  const stops = useMemo<Stop[]>(() => [
    { key: 'hero' },
    ...scenes.map((scene, index) => ({ key: scene.id, scene, index })),
    ...(build ? [{ key: 'build' as const }] : []),
    ...(threeD ? [{ key: 'free' as const }] : []),
  ], [scenes, build, threeD]);
  const [current, setCurrent] = useState(0);
  const [built, setBuilt] = useState(0);
  const [manual, setManualState] = useState(false);
  const manualAt = useRef<number | null>(null);
  const setManual = useCallback((on: boolean) => { manualAt.current = on ? window.scrollY : null; setManualState(on); }, []);
  /** 지금 화면을 다시 맞춘다 (ms > 0 = 천천히) */
  const redraw = useRef<(ms?: number) => void>(() => {});
  const currentRef = useRef(0);

  const stopElement = useCallback((i: number) => root.current?.querySelector<HTMLElement>(`[data-stop="${i}"]`) ?? null, []);
  const goTo = useCallback((i: number, instant = false) => {
    const el = stopElement(i); if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    // 조립은 처음부터, 나머지는 머무는 범위의 가운데
    const y = stops[i]?.key === 'build' || el.offsetHeight < window.innerHeight ? top : top + (el.offsetHeight - window.innerHeight) / 2;
    setManual(false);
    window.scrollTo({ top: y, behavior: instant || reducedMotion() ? 'instant' : 'smooth' });
  }, [stops, stopElement, setManual]);

  // ?point=<id>: 그 장면에서 시작. 없는 id면 처음부터.
  // 3D가 중간에 실패하면 화면 높이가 바뀌므로 보고 있던 장면으로 다시 간다
  const point = sp.get('point');
  const watching = useRef<string | null>(null);
  if (threeD) watching.current = stops[current]?.scene?.id ?? null;
  useEffect(() => {
    const i = sceneAt(scenes, threeD ? point : watching.current ?? point);
    if (i < 0) return;
    const id = requestAnimationFrame(() => goTo(i + 1, true));
    return () => cancelAnimationFrame(id);
  }, [point, scenes, threeD]); // eslint-disable-line react-hooks/exhaustive-deps

  // 스크롤 → 배경색 · 지금 구역 (3D가 있으면 카메라 · 강조 · 조립까지)
  useEffect(() => {
    const el = root.current!;
    let raf = 0; let at = Number.NaN; let last = 0; let applied = ''; let step = -1;
    const still = reducedMotion();
    /** 구역이 바뀔 때만: 장면 강조 · 조립 단계를 건다 */
    const look = (s: Stop) => {
      if (!stage || applied === s.key) return;
      const { viewer } = stage;
      applied = s.key; step = -1;
      viewer.restoreScene();
      viewer.setStep(null);
      const live = s.scene?.live;
      if (live) viewer.applyScene({ camera: { position: live.view.position, target: live.view.target, fov: live.view.fov }, highlight: live.partIds, outline: live.style.outline, color: live.style.color ?? undefined, othersOpacity: 1 - live.style.dim });
    };
    const draw = (ms: number) => {
      const vh = window.innerHeight;
      const boxes = [...el.querySelectorAll<HTMLElement>('[data-stop]')].map((x) => { const r = x.getBoundingClientRect(); return { top: r.top + window.scrollY, height: r.height }; });
      if (!boxes.length) return false;
      const where = scrollAt(boxes, window.scrollY, vh);
      // 움직임 줄이기: 구역 사이를 흘러가지 않고 가까운 구역으로 바로
      const target = still ? Math.round(where.from + where.t) : where.from + where.t;
      const now = performance.now(); const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
      at = Number.isNaN(at) || still ? target : at + (target - at) * (1 - Math.exp(-dt * 9));
      if (Math.abs(target - at) < 0.002) at = target;
      const i = Math.min(stops.length - 1, Math.floor(at)); const j = Math.min(stops.length - 1, i + 1); const f = at - i;
      const a = stops[i]!; const b = stops[j]!;
      const cur = f < 0.5 ? i : j; const s = stops[cur]!;
      if (cur !== currentRef.current) {
        currentRef.current = cur; setCurrent(cur);
        // 다른 구역으로 넘어가면 다시 연출이 잡는다
        if (manualAt.current !== null) setManual(false);
      }
      // 직접 보는 중에 더 넘기면 연출로 (직접 보기 구역에서는 그대로)
      if (manualAt.current !== null && s.key !== 'free' && Math.abs(window.scrollY - manualAt.current) > SHOW_CONFIG.resumeScrollPx) setManual(false);
      el.style.setProperty('--showp-bg', mixColor(bgOf(a), bgOf(b), f));
      el.style.setProperty('--showp-hero', String(Math.max(0, 1 - window.scrollY / (vh * 0.55))));
      const light = s.key === 'free';
      el.dataset.theme = light ? 'light' : 'dark';
      el.dataset.past = String(boxes.at(-1)!.top + boxes.at(-1)!.height - window.scrollY < vh * 0.6);
      // 화면을 떠나는 사이에는 무대(host)가 먼저 사라진다
      const box = host.current;
      if (!stage || !box) return at !== target;
      const { viewer } = stage;
      const W = box.clientWidth; const H = box.clientHeight;
      const narrow = window.matchMedia(NARROW_QUERY).matches;
      // 첫 화면의 틀은 작품명 아래 (제목 길이 · 글꼴에 따라 달라진다)
      const title = el.querySelector<HTMLElement>('.lf-showp__stage .lf-showp__title');
      const under = title ? (title.offsetTop + title.offsetHeight) / Math.max(1, H) : 0;
      const frameOf = (x: Stop) => (x.key === 'hero' && title ? belowTitle(rectOf(x, narrow), under) : rectOf(x, narrow));
      const ra = frameOf(a); const rb = frameOf(b);
      const aspect = (r: Rect) => (r.w * W) / Math.max(1, r.h * H);
      const pose = mixPose(poseOf(a, stage, aspect(ra)), poseOf(b, stage, aspect(rb)), f);
      look(s);
      viewer.setFrame(mixRect(ra, rb, f));
      if (s.key === 'build' && build) {
        const box = boxes[cur]!;
        const k = stepAt((window.scrollY - box.top) / Math.max(1, box.height - vh), build.steps.length);
        if (k !== step) { step = k; viewer.setStep(build.steps[k]!.index); setBuilt(k); }
      }
      if (manualAt.current === null) {
        viewer.setOrthographic(pose.zoom !== null);
        viewer.setCamera({ position: pose.position, target: pose.target, fov: pose.fov }, ms, { roll: pose.roll, zoom: pose.zoom ?? undefined });
        el.dataset.camera = pose.position.map((n) => n.toFixed(1)).join(',');
      }
      return at !== target;
    };
    const tick = () => { raf = 0; if (draw(0)) schedule(); else last = 0; };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(tick); };
    redraw.current = (ms = 0) => { draw(ms); };
    draw(0);
    // 글꼴이 늦게 오면 작품명 높이가 달라진다
    let gone = false;
    void document.fonts.ready.then(() => { if (!gone) schedule(); });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => { gone = true; cancelAnimationFrame(raf); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); };
  }, [stops, stage, build, setManual]);

  // 사람이 직접 끌면 멈춘다. 손가락은 가로로 끈 것만 (세로는 화면 넘기기)
  useEffect(() => {
    if (!stage) return;
    const { viewer } = stage; const canvas = host.current!.querySelector('canvas')!;
    let from: { x: number; y: number } | null = null; let touch = false;
    const down = (e: PointerEvent) => { touch = e.pointerType === 'touch'; from = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!from || !touch) return;
      const dx = Math.abs(e.clientX - from.x);
      if (dx > SHOW_CONFIG.dragPx && dx > Math.abs(e.clientY - from.y)) { from = null; setManual(true); }
    };
    const up = () => { from = null; };
    canvas.addEventListener('pointerdown', down, true); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    viewer.onNavigateStart = () => { if (!touch) setManual(true); };
    return () => {
      canvas.removeEventListener('pointerdown', down, true); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      viewer.onNavigateStart = null;
    };
  }, [stage, setManual]);

  const turn = useCallback((yaw: number, pitch: number) => {
    if (!stage) return;
    setManual(true);
    stage.viewer.setCamera(orbit(stage.viewer.getCamera(), yaw, pitch), 220);
  }, [stage, setManual]);
  const zoom = (factor: number) => { if (!stage) return; setManual(true); stage.viewer.zoomBy(factor); };
  const home = () => { setManual(false); redraw.current(300); };
  const backToStory = () => { setManual(false); redraw.current(400); };

  // 좌우 화살표로 돌린다 (위아래 화살표는 화면 넘기기)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || (e.target as HTMLElement).closest('input, textarea, select, [role="dialog"]')) return;
      // 돌릴 것이 보이는 구역에서만 (첫 화면 · 조립 · 작가에서는 그대로 둔다)
      const s = stops[currentRef.current];
      if (!stage || !(s?.scene || s?.key === 'free')) return;
      if (e.key === 'ArrowLeft') turn(-15, 0); else if (e.key === 'ArrowRight') turn(15, 0); else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [turn, stage, stops]);

  const label = (s: Stop) => (s.scene ? s.scene.title || t('Scene {n}', { n: s.index + 1 }) : s.key === 'hero' ? t.ctx('Start', 'rail') : s.key === 'build' ? t('Assembly') : t('Turn it yourself'));
  const now = stops[current];
  const still = threeD && now?.scene && (!now.scene.live || status === 'loading') ? now.scene.image : null;
  const count = work.partCount !== null ? t.plural(work.partCount, 'part') : null;
  const freeAt = stops.findIndex((s) => s.key === 'free');

  return (
    <div ref={root} className="lf-showp" data-theme="dark" data-testid="show-page" data-view={threeD ? '3d' : 'captures'} data-ready={status === 'ready' || status === 'none' || status === 'failed' ? '1' : undefined}
      data-current={now?.scene ? now.scene.id : now?.key} data-manual={manual || undefined} data-long={work.title.length > 18 || undefined}>
      <Bar workId={work.id} exhibit>
        {threeD && freeAt > 0 && <Button variant="secondary" leadingIcon={<Box size={16} />} onClick={() => goTo(freeAt)}>{t('Turn it yourself')}</Button>}
      </Bar>
      <main>
        {threeD && (
          <div className="lf-showp__stage">
            <h1 className="lf-showp__title">{work.title}</h1>
            <div ref={host} className="lf-showp__canvas" />
            {still && <img className="lf-showp__still" key={still.url} src={still.url} alt={now!.scene!.alt || now!.scene!.title} data-side={now!.scene && now!.index % 2 ? 'right' : 'left'} />}
          </div>
        )}

        <section className="lf-showp__hero" data-stop="0">
          {!threeD && (
            <>
              <h1 className="lf-showp__title">{work.title}</h1>
              {work.cover && <img className="lf-showp__cover" src={work.cover} alt={work.title} />}
            </>
          )}
          <div className="lf-showp__meta">
            <p><b>{author.displayName}</b>{count && <span>{count}</span>}</p>
            {stops.length > 1 && <p className="lf-showp__hint">{scenes.length ? t('Scroll down slowly. The scenes the artist chose appear in order.') : t('Scroll down to turn it yourself.')}<ArrowDown size={16} aria-hidden /></p>}
          </div>
          {status === 'loading' && <Progress className="lf-showp__loading" aria-label={t('Loading 3D model')} />}
        </section>

        {stops.map((s, i) => s.scene && (
          <section key={s.key} className="lf-showp__scene" data-stop={i} data-scene-id={s.scene.id} data-side={s.index % 2 ? 'left' : 'right'} data-live={!!s.scene.live || undefined}>
            <article className="lf-showp__card">
              {!threeD && s.scene.image && <img src={s.scene.image.url} width={s.scene.image.width} height={s.scene.image.height} alt={s.scene.alt || s.scene.title} loading="lazy" />}
              <div><SceneText scene={s.scene} n={s.index + 1} total={scenes.length} /></div>
            </article>
          </section>
        ))}

        {build && (
          <section className="lf-showp__build" data-stop={stops.findIndex((s) => s.key === 'build')}>
            <article className="lf-showp__card">
              <h2>{t('Piece by piece')}</h2>
              <p className="lf-showp__desc">{t('Scroll down to put it together. Scroll back up to take it apart.')}</p>
              <p className="lf-showp__count" data-testid="show-build-count"><b>{t.num(build.steps[built]!.count)}</b><span>/ {t.plural(build.total, 'part')}</span></p>
              <div className="lf-showp__bar" role="progressbar" aria-label={t('Assembly')} aria-valuemin={0} aria-valuemax={build.total} aria-valuenow={build.steps[built]!.count}><i style={{ width: `${(build.steps[built]!.count / build.total) * 100}%` }} /></div>
            </article>
          </section>
        )}

        {threeD && (
          <section className="lf-showp__free" data-stop={freeAt}>
            <div className="lf-showp__freehead">
              <h2>{t('Now turn it yourself')}</h2>
              <p>{t('Drag sideways to turn it. Use the buttons to move closer.')}</p>
            </div>
            <div className="lf-showp__tools" role="toolbar" aria-label={t('Turn it yourself')}>
              <IconButton variant="ghost" icon={<RotateCcw size={18} />} aria-label={t('Turn left')} onClick={() => turn(-30, 0)} />
              <IconButton variant="ghost" icon={<RotateCw size={18} />} aria-label={t('Turn right')} onClick={() => turn(30, 0)} />
              <IconButton variant="ghost" icon={<ArrowUp size={18} />} aria-label={t('See from above')} onClick={() => turn(0, 20)} />
              <IconButton variant="ghost" icon={<ArrowDown size={18} />} aria-label={t('See from below')} onClick={() => turn(0, -20)} />
              <IconButton variant="ghost" icon={<Plus size={18} />} aria-label={t('Zoom in')} onClick={() => zoom(0.8)} />
              <IconButton variant="ghost" icon={<Minus size={18} />} aria-label={t('Zoom out')} onClick={() => zoom(1.25)} />
              <Button variant="ghost" onClick={home}>{t('First view')}</Button>
            </div>
          </section>
        )}

        <Author author={author} work={work} next={next} />
      </main>

      {threeD && manual && now?.key !== 'free' && (
        <Button className="lf-showp__manual" variant="secondary" leadingIcon={<ArrowLeft size={16} />} onClick={backToStory}>{t('You’re turning it. Back to the story')}</Button>
      )}
      {threeD && stops.length > 2 && (
        <nav className="lf-showp__rail" aria-label={t('Jump to')}>
          {stops.map((s, i) => (
            <button key={s.key} type="button" aria-current={i === current ? 'step' : undefined} aria-label={label(s)} title={label(s)} onClick={() => goTo(i)}>
              <i aria-hidden /><span aria-hidden>{label(s)}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
