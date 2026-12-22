// 템플릿 미리보기 (고르기 전에 보는 짧은 반복 재생): 공개 템플릿 목록 · 상세와 편집기 갤러리가 같이 쓰는 것.
// 영상 파일이 아니라 미리보기 · 내보내기와 같은 evaluate() + paintFrame으로 프레임을 계속 그린다 (lib/media/thumbs openTemplateLoop) — 거짓 미리보기가 아니다.
// 규칙: 보이는 카드만 움직이고 · 동시에 움직이는 수는 설정(media-tplpreview-config)만큼 · WebGL 컨텍스트는 모델마다 하나(화면 밖 뷰어)를 같이 쓴다 · 탭이 숨겨지면 멈춘다 ·
// 움직임 줄이기면 저절로 움직이지 않고 재생 단추를 누르면 한 바퀴 · 그리지 못하면(모델 · 템플릿 문제) 정지 그림 그대로 · 사람이 멈춤 · 재생을 고를 수 있다
import { Pause, Play } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useT } from '@/lib/i18n';
import { frameAt, LoopGroup, loopSize, loopMsOf, fadeAlpha, nextIntervalMs, pickLoopWindow } from '@/lib/media/tplpreview-core';
import type { TemplateThumbInput } from '@/lib/media/thumbs';
import { TPLPREVIEW_CONFIG, type LoopSurface } from '@/lib/media-tplpreview-config';
import { isLoopTemplate } from '@api/lib/media-scene';
import '@/styles/media-tplpreview.css';

function useMedia(query: string): boolean {
  return useSyncExternalStore((cb) => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, () => window.matchMedia(query).matches, () => false);
}
/** 움직임 줄이기: 저절로 움직이지 않는다 */
export const useReducedMotion = (): boolean => useMedia('(prefers-reduced-motion: reduce)');

const GroupCtx = createContext<LoopGroup | null>(null);
/** 이 화면에서 연 모델들 (공개 화면을 떠날 때 이것만 닫는다) */
const opened = new Set<string>();

/**
 * 한 화면의 미리보기 묶음. surface = 'public'(여러 장이 보이고 차례로 움직인다) · 'editor'(호버 · 고른 카드 한 장).
 * 마지막 미리보기가 사라지면 모델 뷰어(WebGL)를 닫는다 (목록 ↔ 상세를 오가는 동안은 그대로 — releaseDelayMs)
 */
export function LoopGroupProvider({ surface, children }: { surface: LoopSurface; children: ReactNode }) {
  const phone = useMedia(TPLPREVIEW_CONFIG.phoneQuery);
  const max = TPLPREVIEW_CONFIG.maxConcurrent[surface][phone ? 'phone' : 'desktop'];
  const ref = useRef<LoopGroup | null>(null);
  if (!ref.current) ref.current = new LoopGroup({ max, rotate: surface === 'public' });
  useEffect(() => { ref.current!.setMax(max); }, [max]); // 렌더 중에 구독자를 깨우지 않는다
  useEffect(() => {
    const g = ref.current!;
    const vis = () => g.setTabHidden(document.hidden);
    vis(); document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      // 편집기는 자기 화면을 떠날 때 뷰어를 직접 닫는다 (EditorShell). 공개 화면만 여기서
      if (surface === 'public') setTimeout(() => {
        // 아직 화면에 그 모델을 쓰는 캔버스가 있으면(목록 → 상세, 편집기가 같은 모델) 남기고, 없는 것만 닫는다 — 편집기로 넘어가도 샘플 모델이 남지 않는다
        const ids = [...opened].filter((x) => !document.querySelector(`[data-tpl-revision="${x}"]`));
        for (const x of ids) opened.delete(x);
        if (ids.length) void import('@/lib/media/thumbs').then((m) => Promise.all(ids.map((x) => m.releaseThumbModel(x))));
      }, TPLPREVIEW_CONFIG.releaseDelayMs);
    };
  }, [surface]);
  return <GroupCtx.Provider value={ref.current}>{children}</GroupCtx.Provider>;
}

export type LoopStatus = 'idle' | 'loading' | 'playing' | 'failed';
export type TemplateLoopState = {
  /** 감싸는 칸에 단다 (보이는지 본다) */ shotRef: React.RefObject<HTMLElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  status: LoopStatus; surface: LoopSurface; revisionId: string | null; seen: boolean; /** 지금 그리고 있다(자리를 받았다) */ active: boolean; reduced: boolean;
  /** 사람이 멈췄다 */ paused: boolean; /** 0..barSegments-1: 이번 바퀴의 위치 (진행 막대) */ barIdx: number;
  toggle: () => void;
  /** 카드 전체에 펼친다: 호버 · 포커스로 우선권을 준다 */
  hover: { onPointerEnter: (e: React.PointerEvent) => void; onPointerLeave: () => void; onFocusCapture: () => void; onBlurCapture: (e: React.FocusEvent) => void };
};

/**
 * 카드 한 장의 미리보기. input = 그릴 템플릿 · 모델 (없으면 정지 — 모델이 없다). pinned = 우선 카드(편집기에서 고른 템플릿), hovered = 바깥에서 호버를 알려 주는 편집기(지연 호버)
 */
export function useTemplateLoop(o: { id: string; /** 어느 화면의 카드인지 — 공개 화면만 떠날 때 모델을 닫는다 (기본 editor) */ surface?: LoopSurface; input: TemplateThumbInput | null; pinned?: boolean; hovered?: boolean; /** 캔버스의 짧은 변(px) — 큰 자리(카드 자세히)는 키운다 */ short?: number }): TemplateLoopState {
  const { id, input } = o; const surface = o.surface ?? 'editor';
  const own = useRef<LoopGroup | null>(null);
  const ctx = useContext(GroupCtx);
  if (!ctx && !own.current) own.current = new LoopGroup({ max: 1, rotate: false });
  const group = ctx ?? own.current!;
  const reduced = useReducedMotion();
  const phone = useMedia(TPLPREVIEW_CONFIG.phoneQuery);
  const shotRef = useRef<HTMLElement | null>(null); const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [asked, setAsked] = useState(false); // 사람이 재생을 눌렀다 — 차례 돌리기에 밀리지 않는다 (멈추기 전까지)
  const [status, setStatus] = useState<LoopStatus>('idle');
  const [barIdx, setBarIdx] = useState(0);
  const [hoverSelf, setHoverSelf] = useState(false);
  const [seen, setSeen] = useState(false); // 한 번이라도 화면에 들어왔다 (정지 그림을 그리기 시작해도 되는 때)
  const has = !!input;
  const inputKey = input ? `${input.model.revisionId}|${input.slug}|${input.aspect}|${JSON.stringify(input.work ?? {})}` : '';
  // 등록: 모델이 있는 카드만 자리를 다툰다
  useEffect(() => {
    if (!has) { group.remove(id); return; }
    group.set(id, { reduced, pinned: !!o.pinned, asked, hovered: o.hovered ?? hoverSelf, paused: reduced ? false : paused });
  }, [group, id, has, reduced, o.pinned, o.hovered, hoverSelf, paused, asked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => group.remove(id), [group, id]);
  // 다른 모델 · 템플릿 · 비율로 바뀌면 실패 표시를 풀고 다시 시도한다
  useEffect(() => { if (has) group.set(id, { failed: false }); setStatus((s) => (s === 'failed' ? 'idle' : s)); }, [group, id, inputKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // 보이는지 (카드가 threshold만큼 화면에 있다)
  useEffect(() => {
    const el = shotRef.current; if (!el || !has) return;
    const io = new IntersectionObserver((es) => { const e = es[es.length - 1]; if (e?.isIntersecting) setSeen(true); if (e) group.set(id, { visible: e.isIntersecting && e.intersectionRatio >= Math.min(TPLPREVIEW_CONFIG.visibleRatio, 0.99) }); }, { threshold: [0, TPLPREVIEW_CONFIG.visibleRatio, 1] });
    io.observe(el); return () => io.disconnect();
  }, [group, id, has]);
  const active = useSyncExternalStore(group.subscribe, () => group.isActive(id), () => false);

  // 그리기: 자리를 받으면 모델을 열고 프레임을 계속 그린다 (한 번에 한 프레임, 그리는 동안 다음 프레임은 건너뛴다)
  useEffect(() => {
    if (!active || !input) return;
    const canvas = canvasRef.current; if (!canvas) return;
    let dead = false; let raf = 0; let first = true;
    setStatus((s) => (s === 'playing' ? s : 'loading'));
    (async () => {
      try {
        const m = await import('@/lib/media/thumbs');
        if (surface === 'public') opened.add(input.model.revisionId);
        const loop = await m.openTemplateLoop(input);
        if (dead) return;
        const win = pickLoopWindow(loop, { seamless: isLoopTemplate(input.slug) });
        const fps = TPLPREVIEW_CONFIG.fps[phone ? 'phone' : 'desktop'];
        const size = loopSize(input.aspect, o.short ?? TPLPREVIEW_CONFIG.short[phone ? 'phone' : 'desktop']);
        canvas.width = size.width; canvas.height = size.height;
        const work = document.createElement('canvas'); work.width = size.width; work.height = size.height;
        const c2 = canvas.getContext('2d'); if (!c2) throw new Error('no 2d');
        const t0 = performance.now(); let avg = 0; let busy = false; let next = 0; let lastLoop = 0; let lastBar = -1;
        const loopMs = loopMsOf(win);
        const tick = (now: number) => {
          if (dead) return;
          raf = requestAnimationFrame(tick);
          if (busy || now < next) return;
          busy = true; const started = performance.now();
          const at = frameAt(win, now - t0);
          void loop.paint(at.frame, work).then(() => {
            if (dead) return;
            c2.clearRect(0, 0, size.width, size.height); c2.globalAlpha = fadeAlpha(win, at.inMs); c2.drawImage(work, 0, 0); c2.globalAlpha = 1;
            if (first) { first = false; setStatus('playing'); }
            const bar = Math.min(TPLPREVIEW_CONFIG.barSegments - 1, Math.floor((at.inMs / loopMs) * TPLPREVIEW_CONFIG.barSegments));
            if (bar !== lastBar) { lastBar = bar; setBarIdx(bar); canvas.dataset.paintMs = String(Math.round(avg || performance.now() - started)); } // 평균 그리기 시간(ms) — 확인용 (진행 막대가 바뀔 때만 적는다)
            if (at.loop > lastLoop) { lastLoop = at.loop; if (at.loop % TPLPREVIEW_CONFIG.rotateAfterLoops === 0) group.loopDone(id); }
          }, () => { if (!dead) { dead = true; cancelAnimationFrame(raf); group.set(id, { failed: true }); setStatus('failed'); } }).finally(() => {
            busy = false; const dur = performance.now() - started; avg = avg ? avg * 0.8 + dur * 0.2 : dur;
            next = performance.now() + Math.max(0, nextIntervalMs(avg, fps) - dur);
          });
        };
        raf = requestAnimationFrame(tick);
      } catch { if (!dead) { group.set(id, { failed: true }); setStatus('failed'); } }
    })();
    return () => { dead = true; cancelAnimationFrame(raf); setStatus((s) => (s === 'failed' ? s : 'idle')); setBarIdx(0); };
  }, [active, inputKey, phone]); // eslint-disable-line react-hooks/exhaustive-deps -- input의 바뀜은 inputKey에 담긴다

  const toggle = () => {
    if (reduced) { if (!active) group.set(id, { once: true }); return; }
    if (active && !paused) { setPaused(true); setAsked(false); } else { setPaused(false); setAsked(true); }
  };
  const hover = {
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') setHoverSelf(true); }, onPointerLeave: () => setHoverSelf(false),
    onFocusCapture: () => setHoverSelf(true), onBlurCapture: (e: React.FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHoverSelf(false); },
  };
  return { shotRef, canvasRef, status, surface, revisionId: input?.model.revisionId ?? null, seen, active, reduced, paused, barIdx, toggle, hover };
}

/** 캔버스: 그릴 때만 보인다 (아니면 아래의 정지 그림). 화면 읽기 프로그램에는 숨긴다 — 정지 그림 · 이름이 이미 있다 */
export function LoopCanvas({ loop, slug }: { loop: TemplateLoopState; slug: string }) {
  return <canvas ref={loop.canvasRef} className="lf-tpl-loop__canvas" aria-hidden data-tpl-loop={slug} data-tpl-surface={loop.surface} data-tpl-revision={loop.revisionId ?? undefined} data-state={loop.status} data-testid={`tpl-loop-${slug}`} />;
}

/** 재생 · 멈춤 단추 (44px): 움직임 줄이기에서는 "재생"이 한 바퀴. 모델이 없으면 그리지 않는다 */
export function LoopButton({ loop, name, slug, className, testid }: { loop: TemplateLoopState; name: string; slug: string; className?: string; testid?: string }) {
  const t = useT();
  const moving = loop.active && !loop.paused && !loop.reduced;
  const Icon = moving ? Pause : Play;
  return (
    <button type="button" className={`lf-tpl-loop__btn${className ? ` ${className}` : ''}`} data-testid={testid ?? `tpl-loop-btn-${slug}`} data-playing={moving || undefined} aria-disabled={(loop.reduced && loop.active) || undefined} onClick={loop.toggle}
      aria-label={moving ? t('Pause the preview of {name}', { name }) : t('Play the preview of {name}', { name })}><Icon size={16} aria-hidden /></button>
  );
}

/** 공개 화면의 정지 그림: 같은 모델 · 같은 그리기로 그린 한 장 (반복 미리보기와 같은 모습 — 옛 정지 그림은 다른 모델이라 바뀌면 튄다). 그릴 수 없으면 null — 옛 그림을 그대로 둔다 */
export function useStillPoster(input: TemplateThumbInput | null, on: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const key = input ? `${input.model.revisionId}|${input.slug}|${input.aspect}` : '';
  useEffect(() => {
    if (!input || !on) return;
    let dead = false; let unpin: (() => void) | undefined;
    void import('@/lib/media/thumbs').then(async (m) => {
      if (dead) return;
      unpin = m.pinThumb(m.templateThumbKey(input)); // 보이는 동안은 캐시가 버리지 않는다 (revoke되면 깨진 그림)
      try { const u = await m.renderTemplateThumb(input); if (!dead) setUrl(u); } catch { /* 실패 — 옛 정지 그림 그대로 */ }
    });
    return () => { dead = true; unpin?.(); };
  }, [key, on]); // eslint-disable-line react-hooks/exhaustive-deps -- input의 바뀜은 key에 담긴다
  return url;
}
