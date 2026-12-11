// 글자 한 개를 캔버스에 칠한다 (슬라이스 C): 배경 상자 → 외곽선 → 그림자 · 채움, evaluate()의 움직임(OverlayState.motion)으로 옮기고 · 키우고 · 기울이고 · 글자별로 보인다.
// 줄 나누기 · 줄 자리 · 배경 상자는 미리보기와 같은 layoutText() (@api/lib/media-scene/text-look). 내보내기(scene-render paintOverlay)가 이것을 부른다
import { textPx, type Rect } from '@api/lib/media-export/render-plan';
import type { Size } from '@api/lib/media-layout';
import { canvasFont, cssColor, layoutText, letterAlpha, lineTextY, lookPx, typedCount, type OverlayState, type TextStyle } from '@api/lib/media-scene';

export const DEFAULT_TEXT_STYLE: TextStyle = { size: 48, weight: 700, color: '#ffffff', align: 'left' };

/** 글자 하나(o.text)를 상자 r(출력 px)에 칠한다. 투명도는 부르는 쪽이 c.globalAlpha에 이미 걸어 두었다 */
export function paintText(c: CanvasRenderingContext2D, size: Size, r: Rect, o: OverlayState): void {
  if (!o.text) return;
  const st = o.textStyle ?? DEFAULT_TEXT_STYLE; const px = textPx(st, size); const short = Math.min(size.width, size.height);
  c.font = canvasFont(st, px); c.textAlign = 'left'; c.textBaseline = 'top';
  const lay = layoutText(o.text, { w: r.w, h: r.h }, st, px, (s) => c.measureText(s).width);
  const m = o.motion; const base = c.globalAlpha;
  c.save();
  c.translate(r.x, r.y);
  if (m) {
    c.translate(m.dx * px, m.dy * px); c.translate(lay.origin.x, lay.origin.y); c.rotate((m.rotate * Math.PI) / 180); c.scale(m.scale, m.scale); c.translate(-lay.origin.x, -lay.origin.y);
  }
  if (lay.bg && st.background) {
    const b = lay.bg; c.fillStyle = cssColor(st.background.color, st.background.opacity);
    c.beginPath();
    if (b.r > 0) c.roundRect(b.x, b.y, b.w, b.h, b.r); else c.rect(b.x, b.y, b.w, b.h);
    c.fill();
  }
  // 글자: [줄 · 글자 · 투명도] 조각들. 글자별로 보이는 중(reveal)이면 한 글자씩 (앞 글자의 넓이로 x를 정한다), 아니면 줄째
  type Run = { text: string; x: number; y: number; alpha: number };
  const runs: Run[] = [];
  for (const l of lay.lines) {
    const y = lineTextY(l, px);
    if (!m?.reveal || !l.text) { if (l.text) runs.push({ text: l.text, x: l.x, y, alpha: 1 }); continue; }
    const cs = Array.from(l.text);
    cs.forEach((ch, i) => {
      const k = l.first + i;
      const alpha = m.reveal!.kind === 'type' ? (k < typedCount(m.reveal!.progress, lay.chars) ? 1 : 0) : letterAlpha(m.reveal!.progress, k, lay.chars);
      if (alpha > 0 && ch.trim()) runs.push({ text: ch, x: l.x + c.measureText(cs.slice(0, i).join('')).width, y, alpha });
    });
  }
  const sh = st.shadow;
  const shadowOn = () => { if (sh) { c.shadowColor = cssColor(sh.color); c.shadowBlur = lookPx(sh.blur, short); c.shadowOffsetX = lookPx(sh.dx, short); c.shadowOffsetY = lookPx(sh.dy, short); } };
  const shadowOff = () => { c.shadowColor = 'rgba(0,0,0,0)'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; };
  c.fillStyle = st.color; c.lineJoin = 'round'; c.miterLimit = 2;
  if (st.stroke) {
    // 바깥으로 stroke.width만큼 (안쪽 절반은 아래 채움이 덮는다) — 그림자는 외곽선까지 포함한 모양으로 한 번만
    c.strokeStyle = st.stroke.color; c.lineWidth = lookPx(st.stroke.width, short) * 2;
    shadowOn();
    for (const run of runs) { c.globalAlpha = base * run.alpha; c.strokeText(run.text, run.x, run.y); }
    shadowOff();
  } else shadowOn();
  for (const run of runs) { c.globalAlpha = base * run.alpha; c.fillText(run.text, run.x, run.y); }
  shadowOff();
  c.restore(); c.globalAlpha = base;
}
