// Media Lab 미리보기 (MED04 "Preview = file"): 뷰어가 그린 3D를 파일과 같은 compose()로 작은 캔버스에 합성해 보인다.
// 보이는 것은 합성한 캔버스, 그 위에 투명한 뷰어 캔버스가 끌기 · 휠 · 핀치를 받는다. 상자는 출력과 같은 비율이라 구도가 파일과 같다
import { Loader2, Rotate3d } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import type { CameraState } from '@lefa/viewer';
import type { MediaBackground } from '@api/lib/media-config';
import { fitInside, type Size } from '@api/lib/media-layout';
import { useT } from '@/lib/i18n';
import { loadModel, type LoadedModel } from '@/lib/media/model';
import { BACKGROUNDS } from '@/lib/media/labels';
import type { Labels, TextSettings } from '@/lib/media/render';

type Render = typeof import('@/lib/media/render');

export type StageHandle = { model: LoadedModel | null; redraw: () => void };
type Props = {
  revisionId: string; camera: CameraState | null; output: Size; background: MediaBackground; text: TextSettings; labels: Labels;
  /** 상자 위 왼쪽 · 오른쪽에 얹는 것 (안내 · 크기) */
  badge?: ReactNode; hint?: ReactNode; title: string;
  onLoaded?: (m: LoadedModel) => void; onError?: (message: string) => void;
};

export const Stage = forwardRef<StageHandle, Props>(function Stage({ revisionId, camera, output, background, text, labels, badge, hint, title, onLoaded, onError }, ref) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null); const host = useRef<HTMLDivElement>(null); const shown = useRef<HTMLCanvasElement>(null);
  const model = useRef<LoadedModel | null>(null);
  // 합성 코드(three)는 모델과 함께 import()로 — 소개 · 목록 화면의 번들에 들지 않게
  const render = useRef<Render | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'); const [pct, setPct] = useState(0); const [error, setError] = useState('');
  const [box, setBox] = useState<Size>({ width: 1, height: 1 });
  // 그릴 때 쓰는 값은 ref로 — onFrame이 매번 새로 묶이지 않게
  const look = useRef({ output, background, text, labels }); look.current = { output, background, text, labels };

  const draw = () => {
    const m = model.current; const c = shown.current; const r = render.current; if (!m || !c || !r) return;
    const gl = m.viewer.renderer.domElement; if (!gl.width || !gl.height) return;
    if (c.width !== gl.width || c.height !== gl.height) { c.width = gl.width; c.height = gl.height; }
    const s = { width: gl.width, height: gl.height }; const l = look.current;
    // 글자 · 그림자는 출력 크기 기준 값을 미리보기 크기로 줄인 것 — textLayout이 짧은 변에 비례하므로 같은 구도
    r.compose(c.getContext('2d')!, s, gl, l.background, r.floorEllipse(m.viewer, m.bounds, s), l.text, l.labels);
  };
  const redraw = () => model.current?.viewer.controls.dispatchEvent({ type: 'change' });
  useImperativeHandle(ref, () => ({ get model() { return model.current; }, redraw }), []);

  // 상자 크기: 쓸 수 있는 칸 안에서 출력 비율 그대로
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    // 안쪽 칸(여백 뺀 것). 휴대폰은 화면 높이의 4할 남짓까지만 — 아래 설정 줄이 보이게
    const fit = () => {
      const cs = getComputedStyle(el); const px = (v: string) => parseFloat(v) || 0;
      const w = el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
      const h = matchMedia('(max-width: 760px)').matches ? innerHeight * 0.42 : el.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom);
      setBox(fitInside(output, { width: Math.max(120, w), height: Math.max(220, h) }));
    };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, [output.width, output.height]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let gone = false; const ac = new AbortController();
    setState('loading'); setPct(0);
    (async () => {
      try {
        const rp = import('@/lib/media/render');
        const m = await loadModel(host.current!, revisionId, { camera, signal: ac.signal, onProgress: (f) => !gone && setPct(Math.round(f * 100)) });
        const r = await rp.catch((e) => { m.viewer.dispose(); throw e; });
        if (gone) { m.viewer.dispose(); return; }
        model.current = m; render.current = r;
        m.viewer.onFrame = () => draw();
        await r.loadFonts(look.current.labels);
        r.applyViewShift(m.viewer, look.current.output, look.current.text);
        setState('ready'); onLoaded?.(m);
      } catch (e) {
        if (gone) return;
        const msg = e instanceof Error ? e.message : String(e); setError(msg); setState('error'); onError?.(msg);
      }
    })();
    return () => { gone = true; ac.abort(); model.current?.viewer.dispose(); model.current = null; };
  }, [revisionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 설정이 바뀌면 다시 합성 · 글자 쪽을 비우도록 다시 민다
  useEffect(() => { const m = model.current; if (m) render.current?.applyViewShift(m.viewer, output, text); redraw(); }, [output.width, output.height, text.title, text.byline, text.credit, text.position]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void render.current?.loadFonts(labels).then(redraw); }, [background, labels.title, labels.byline, labels.credit]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="lf-mstage" ref={wrap}>
      {badge && <span className="lf-mstage__badge">{badge}</span>}
      {hint && state === 'ready' && <span className="lf-mstage__hint"><Rotate3d size={14} aria-hidden />{hint}</span>}
      <div className="lf-mstage__box" style={{ width: box.width, height: box.height, background: BACKGROUNDS[background].swatch }}>
        <canvas ref={shown} className="lf-mstage__shown" role="img" aria-label={t('Preview of {title}', { title })} />
        <div ref={host} className="lf-mstage__gl" data-testid="media-stage" tabIndex={-1} />
        {state === 'loading' && <div className="lf-mstage__cover" role="status"><Loader2 size={20} className="lf-spin" aria-hidden /><span>{t('Loading {title} · 3D model…', { title })} {pct > 0 && pct < 100 ? `${pct}%` : ''}</span></div>}
        {state === 'error' && <div className="lf-mstage__cover" role="alert"><span>{t(error)}</span></div>}
      </div>
    </div>
  );
});
