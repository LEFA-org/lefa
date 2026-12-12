// 글자 한 개를 캔버스에 칠한다 (슬라이스 C): 배경 상자 → 외곽선 → 그림자 · 채움, evaluate()의 움직임(OverlayState.motion)으로 옮기고 · 키우고 · 기울이고 · 글자별로 보인다.
// 줄 나누기 · 줄 자리 · 배경 상자는 미리보기와 같은 layoutText() (@api/lib/media-scene/text-look). 내보내기(scene-render paintOverlay)가 이것을 부른다
import { LINE_HEIGHT, textPx, type Rect } from '@api/lib/media-export/render-plan';
import type { Size } from '@api/lib/media-layout';
import { canvasFont, cssColor, layoutText, letterAlpha, lineTextY, lookPx, shadowOffset, typedCount, type OverlayState, type TextStyle } from '@api/lib/media-scene';

export const DEFAULT_TEXT_STYLE: TextStyle = { size: 48, weight: 700, color: '#ffffff', align: 'left' };

/** 글자 하나(o.text)를 상자 r(출력 px)에 칠한다. 투명도는 부르는 쪽이 c.globalAlpha에 이미 걸어 두었다 */
export function paintText(c: CanvasRenderingContext2D, size: Size, r: Rect, o: OverlayState): void {
  if (!o.text) return;
  const st = o.textStyle ?? DEFAULT_TEXT_STYLE; const px = textPx(st, size); const short = Math.min(size.width, size.height);
  c.font = canvasFont(st, px); c.textAlign = 'left';
  // 줄 상자(1.3em) 안의 글자 자리: CSS는 글꼴의 ascent + descent를 줄 높이 가운데에 놓는다. 캔버스도 같은 글꼴 높이로 기준선(alphabetic)을 정해야
  // 글꼴마다 달라지는 위아래 자리(Noto Serif처럼 ascent + descent가 1em보다 큰 글꼴)가 미리보기와 같다. 글꼴 높이를 모르는 브라우저는 예전처럼 위(top) 기준
  const fm = c.measureText('Hg'); const A = fm.fontBoundingBoxAscent, D = fm.fontBoundingBoxDescent;
  const byMetrics = Number.isFinite(A) && Number.isFinite(D) && A + D > 0;
  c.textBaseline = byMetrics ? 'alphabetic' : 'top';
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
    const y = byMetrics ? l.y + (px * LINE_HEIGHT - (A + D)) / 2 + A : lineTextY(l, px);
    if (!m?.reveal || !l.text) { if (l.text) runs.push({ text: l.text, x: l.x, y, alpha: 1 }); continue; }
    const cs = Array.from(l.text);
    cs.forEach((ch, i) => {
      const k = l.first + i;
      const alpha = m.reveal!.kind === 'type' ? (k < typedCount(m.reveal!.progress, lay.chars) ? 1 : 0) : letterAlpha(m.reveal!.progress, k, lay.chars);
      if (alpha > 0 && ch.trim()) runs.push({ text: ch, x: l.x + c.measureText(cs.slice(0, i).join('')).width, y, alpha });
    });
  }
  const sh = st.shadow;
  // 캔버스의 그림자 거리 · 흐림은 변환을 따르지 않는다 — CSS text-shadow처럼 글자와 함께 돌고 커지도록 직접 돌려 곱한다 (돌린 글자의 그림자 방향 = 미리보기)
  const turn = (o.rotationDeg ?? 0) + (m?.rotate ?? 0); const grow = m?.scale ?? 1;
  const shadowOn = () => {
    if (!sh) return;
    const off = shadowOffset(lookPx(sh.dx, short), lookPx(sh.dy, short), turn, grow);
    c.shadowColor = cssColor(sh.color); c.shadowBlur = lookPx(sh.blur, short) * grow; c.shadowOffsetX = off.x; c.shadowOffsetY = off.y;
  };
  const shadowOff = () => { c.shadowColor = 'rgba(0,0,0,0)'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; };
  c.fillStyle = st.color; c.lineJoin = 'round'; c.miterLimit = 2;
  if (st.stroke) {
    // 바깥으로 stroke.width만큼 (안쪽 절반은 아래 채움이 덮는다) — 그림자는 외곽선에도, 아래 채움에도 건다
    c.strokeStyle = st.stroke.color; c.lineWidth = lookPx(st.stroke.width, short) * 2;
    shadowOn();
    for (const run of runs) { c.globalAlpha = base * run.alpha; c.strokeText(run.text, run.x, run.y); }
  }
  shadowOn(); // 외곽선이 있어도 채움에도 그림자 (CSS text-shadow가 외곽선 · 채움 모두에 걸리는 것과 같다)
  for (const run of runs) { c.globalAlpha = base * run.alpha; c.fillText(run.text, run.x, run.y); }
  shadowOff();
  c.restore(); c.globalAlpha = base;
}
