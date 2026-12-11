// 미리보기의 글자 (MLE04): 내보내기(scene-render paintOverlay)와 같은 줄 나누기(wrapText) · 줄 높이 · 최대 줄 수 · 위 정렬로 그린다.
// TextHandles: 글자 상자를 끌어 옮기는 손잡이 (안전영역 밖도 된다 — 화면 안에만, moveTextBox · 옮긴 글자로 표시 Clip.moved). 화살표 키로도 옮긴다 (Shift = 5배). 끄는 동안은 되돌리기 한 단계
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { TEXT_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import { LINE_HEIGHT, wrapText } from '@api/lib/media-export/render-plan';
import type { Size } from '@api/lib/media-layout';
import type { Box, OverlayState, ProjectSnapshot } from '@api/lib/media-scene';
import { moveTextBox } from '@api/lib/media-scene/text-edit';
import { useT } from '@/lib/i18n';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';
import '@/styles/media-editor-text.css';

/** 내보내기와 같은 글꼴 (lib/media/scene-render FONT) */
const FONT = '"Wanted Sans Variable", "Wanted Sans", system-ui, -apple-system, sans-serif';
let measurer: CanvasRenderingContext2D | null = null;

/** 글꼴을 다 받으면 다시 잰다 (처음에는 대체 글꼴로 잰다) */
function useFontsReady() {
  const [n, setN] = useState(0);
  useEffect(() => { let gone = false; void document.fonts?.ready.then(() => { if (!gone) setN((x) => x + 1); }); return () => { gone = true; }; }, []);
  return n;
}

/** 글자 줄 (내보내기의 paintOverlay와 같은 계산 — 크기만 미리보기 상자에 맞춘다) */
export function PreviewText({ ov, box }: { ov: OverlayState; box: Size }) {
  const fonts = useFontsReady();
  const st = ov.textStyle ?? { size: 48, weight: 700 as const, color: '#ffffff', align: 'left' as const };
  const px = (st.size * Math.min(box.width, box.height)) / 1080;
  const w = (ov.box?.w ?? 1) * box.width, h = (ov.box?.h ?? 1) * box.height;
  const lines = useMemo(() => {
    if (!ov.text) return [];
    measurer ??= document.createElement('canvas').getContext('2d');
    if (!measurer) return [ov.text];
    measurer.font = `${st.weight} ${px}px ${FONT}`;
    return wrapText(ov.text, w, (s) => measurer!.measureText(s).width, Math.max(1, Math.floor(h / (px * LINE_HEIGHT) + 0.5)) || 1);
  }, [ov.text, st.weight, px, w, h, fonts]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="lf-mle-txt-lines" style={{ lineHeight: LINE_HEIGHT, fontFamily: FONT }}>
      {lines.map((l, i) => <div key={i}>{l || ' '}</div>)}
    </div>
  );
}

export type PreviewEdit = { selection: EditorSelection; select: (s: EditorSelection) => void; dispatch: (op: EditorOp) => OpOutcome };

type Drag = { id: string; x0: number; y0: number; box: Box; key: string; moved: boolean };

export function TextHandles({ snapshot: s, overlays, box, edit }: { snapshot: ProjectSnapshot; overlays: OverlayState[]; box: Size; edit: PreviewEdit }) {
  const t = useT();
  const drag = useRef<Drag | null>(null);
  const clipOf = (id: string) => s.tracks.flatMap((tr) => tr.clips.map((c) => ({ c, tr }))).find((x) => x.c.id === id);
  const texts = overlays.filter((o) => o.kind === 'text' && o.box);
  const pct = (n: number) => `${n * 100}%`;
  const place = (id: string, b: Box, x: number, y: number, key?: string) =>
    edit.dispatch({ type: 'update-clip', clipId: id, patch: { box: moveTextBox(s.aspect, b, x, y), moved: true }, ...(key ? { coalesceKey: key } : {}) });

  const down = (e: RPointerEvent, o: OverlayState) => {
    if (e.button !== 0) return;
    const hit = clipOf(o.clipId); if (!hit) return;
    edit.select({ kind: 'clip', id: o.clipId, trackId: hit.tr.id });
    if (hit.tr.locked || hit.c.locked || !hit.c.box) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: o.clipId, x0: e.clientX, y0: e.clientY, box: hit.c.box, key: `text-drag:${o.clipId}:${Date.now()}`, moved: false };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return;
    d.moved = true;
    place(d.id, d.box, d.box.x + (e.clientX - d.x0) / box.width, d.box.y + (e.clientY - d.y0) / box.height, d.key);
  };
  const up = () => { drag.current = null; };
  const key = (e: KeyboardEvent, o: OverlayState) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir) return;
    e.preventDefault(); e.stopPropagation(); // 재생 헤드를 옮기지 않는다
    const hit = clipOf(o.clipId); if (!hit?.c.box || hit.tr.locked || hit.c.locked) return;
    const k = (TEXT_EDIT_CONFIG.nudgePct / 100) * (e.shiftKey ? 5 : 1);
    place(o.clipId, hit.c.box, hit.c.box.x + dir[0]! * k, hit.c.box.y + dir[1]! * k, `text-nudge:${o.clipId}`);
  };

  if (!texts.length) return null;
  return (
    <div className="lf-mle-txt-handles" style={{ width: box.width, height: box.height }}>
      {texts.map((o) => {
        const sel = edit.selection?.kind === 'clip' && edit.selection.id === o.clipId;
        return (
          <button key={o.clipId} type="button" className="lf-mle-txt-handle" data-selected={sel || undefined} data-testid="text-handle" data-clip={o.clipId}
            aria-label={t('Move text: {text}', { text: o.text ?? '' })} aria-pressed={sel} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
            style={{ left: pct(o.box!.x), top: pct(o.box!.y), width: pct(o.box!.w), height: pct(o.box!.h) }}
            onPointerDown={(e) => down(e, o)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => key(e, o)}
            onClick={() => { const hit = clipOf(o.clipId); if (hit) edit.select({ kind: 'clip', id: o.clipId, trackId: hit.tr.id }); }} />
        );
      })}
    </div>
  );
}
