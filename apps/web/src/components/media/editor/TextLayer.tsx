// 미리보기의 글자 (MLE04 · 슬라이스 C): 내보내기(scene-render paintOverlay → text-paint)와 같은 layoutText()로 줄 나누기 · 줄 높이 · 최대 줄 수 · 배경 상자를 정하고,
// 같은 evaluate() 값(투명도 · 움직임 motion)을 CSS로 그린다 (외곽선 · 그림자 · 배경 상자 · 글꼴 · 움직임 · 글자별 보이기).
// 글자 · 요소를 눌러 고르고 끌어 편집하는 선택 층은 ./SelectionLayer (슬라이스 B) — 여기는 미리보기에 글자를 그리는 PreviewText와 PreviewEdit 계약만
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { LINE_HEIGHT } from '@api/lib/media-export/render-plan';
import type { Size } from '@api/lib/media-layout';
import { canvasFont, cssColor, drawWeight, fontStack, layoutExtent, layoutText, letterAlpha, lookPx, typedCount, type Box, type OverlayState, type TextExtent } from '@api/lib/media-scene';
import { useTextFont } from '@/lib/media/fonts';
import { DEFAULT_TEXT_STYLE } from '@/lib/media/text-paint';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';
import '@/styles/media-editor-text.css';

let measurer: CanvasRenderingContext2D | null = null;

/** 글꼴을 새로 받으면 다시 그리게 한다 (글자 자리를 재는 쪽 — 처음에는 대체 글꼴로 잰다) */
export function useFontRemeasure(): void {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = typeof document === 'undefined' ? undefined : document.fonts; if (!f) return;
    const on = () => bump((n) => n + 1); f.addEventListener('loadingdone', on); return () => f.removeEventListener('loadingdone', on);
  }, []);
}

/** 글자가 상자(box · 0..1)의 어디에 그려지는가 — PreviewText와 같은 layoutText. 선택 상자가 글자에 맞는다 (SelectionLayer). 글자가 아니거나 비었으면 null */
export function textExtentIn(ov: Pick<OverlayState, 'kind' | 'text' | 'textStyle'>, box: Box, size: Size): TextExtent | null {
  if (ov.kind !== 'text' || !ov.text) return null;
  const st = ov.textStyle ?? DEFAULT_TEXT_STYLE; const px = (st.size * Math.min(size.width, size.height)) / 1080;
  measurer ??= document.createElement('canvas').getContext('2d');
  const m = measurer; if (m) m.font = canvasFont(st, px);
  const lay = layoutText(ov.text, { w: box.w * size.width, h: box.h * size.height }, { align: st.align, ...(st.background ? { background: st.background } : {}) }, px, (s) => (m ? m.measureText(s).width : s.length * px * 0.6));
  return layoutExtent(lay, px);
}

/** 글자 줄 (내보내기의 paintText와 같은 layoutText — 크기만 미리보기 상자에 맞춘다) */
export function PreviewText({ ov, box }: { ov: OverlayState; box: Size }) {
  const st = ov.textStyle ?? DEFAULT_TEXT_STYLE;
  const { stamp } = useTextFont(st, ov.text); // 글꼴(조각)을 받으면 다시 잰다 (처음에는 대체 글꼴로 잰다)
  const short = Math.min(box.width, box.height);
  const px = (st.size * short) / 1080;
  const w = (ov.box?.w ?? 1) * box.width, h = (ov.box?.h ?? 1) * box.height;
  const hasBg = !!st.background; const corners = st.background?.corners;
  const lay = useMemo(() => {
    if (!ov.text) return null;
    measurer ??= document.createElement('canvas').getContext('2d');
    const m = measurer; if (m) m.font = canvasFont(st, px);
    return layoutText(ov.text, { w, h }, { align: st.align, ...(st.background ? { background: st.background } : {}) }, px, (s) => (m ? m.measureText(s).width : s.length * px * 0.6));
  }, [ov.text, st.weight, st.family, st.align, hasBg, corners, px, w, h, stamp]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lay) return null;
  const m = ov.motion;
  const style: CSSProperties = {
    position: 'relative', height: lay.lines.length * px * LINE_HEIGHT, lineHeight: LINE_HEIGHT, fontFamily: fontStack(st.family), fontWeight: drawWeight(st), fontSize: px, color: st.color,
    ...(m ? { transform: `translate(${m.dx * px}px, ${m.dy * px}px) rotate(${m.rotate}deg) scale(${m.scale})`, transformOrigin: `${lay.origin.x}px ${lay.origin.y}px` } : {}),
  };
  const lineStyle: CSSProperties = {
    ...(st.stroke ? { WebkitTextStroke: `${lookPx(st.stroke.width, short) * 2}px ${st.stroke.color}`, paintOrder: 'stroke fill' } : {}),
    ...(st.shadow ? { textShadow: `${lookPx(st.shadow.dx, short)}px ${lookPx(st.shadow.dy, short)}px ${lookPx(st.shadow.blur, short)}px ${cssColor(st.shadow.color)}` } : {}),
  };
  return (
    <div className="lf-mle-txt-lines" style={style} data-moving={m ? '' : undefined}>
      {lay.bg && st.background && (
        <span className="lf-mle-txt-bg" aria-hidden data-testid="text-bg"
          style={{ left: lay.bg.x, top: lay.bg.y, width: lay.bg.w, height: lay.bg.h, borderRadius: lay.bg.r, background: cssColor(st.background.color, st.background.opacity) }} />
      )}
      {lay.lines.map((l, i) => (
        <div key={i} className="lf-mle-txt-line" style={{ left: l.x, top: l.y, height: px * LINE_HEIGHT, ...lineStyle }}>
          {m?.reveal && l.text
            ? Array.from(l.text).map((ch, j) => {
              const k = l.first + j; const r = m.reveal!;
              const a = r.kind === 'type' ? (k < typedCount(r.progress, lay.chars) ? 1 : 0) : letterAlpha(r.progress, k, lay.chars);
              return <span key={j} style={{ opacity: a }}>{ch}</span>;
            })
            : l.text || ' '}
        </div>
      ))}
    </div>
  );
}

/** 미리보기에서 편집하는 쪽이 받는 것 (SelectionLayer): 고른 것 · 고르기 · 편집 하나(되돌리기 한 단계) · 거절됐을 때 알리기 */
export type PreviewEdit = { selection: EditorSelection; select: (s: EditorSelection) => void; dispatch: (op: EditorOp) => OpOutcome; report?: (r: OpOutcome) => void };
