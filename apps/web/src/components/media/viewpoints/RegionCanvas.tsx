// 사진 위의 관람 영역 (시안 01 · M01): 빈 곳을 끌면 새 영역, 고른 영역은 안을 끌어 옮기고 모서리를 끌면 크기가 바뀐다.
// 저장하는 값은 가운데 · 확대뿐이라 상자의 모양은 결과 비율에 맞는다. 규칙은 media-scene/viewpoint-ops (cropRect · focusFromRegion)
import { useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { useT } from '@/lib/i18n';
import { VIEWPOINT_ZOOM, cropRect, focusFromRegion, type PhotoViewpoint, type Region } from '@api/lib/media-scene';
import type { Dims } from './shared';

type Focus = { cx: number; cy: number; zoom: number };
type Props = {
  url: string; dims: Dims | null; ratio: number; points: { point: PhotoViewpoint; n: number }[]; selected: string | null;
  /** 다음에 그리는 영역이 고른 포인트의 새 자리 */
  relocating: boolean; canAdd: boolean;
  onSelect: (id: string) => void; onDraw: (focus: Focus | { cx: number; cy: number }) => void; onChange: (id: string, focus: Partial<Focus>, key?: string) => void;
};
/** 모서리 · 변 손잡이: [x, y] = 영역 안 0 · 0.5 · 1 */
const HANDLES = [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]] as const;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const box = (a: { x: number; y: number }, b: { x: number; y: number }): Region => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
const pct = (r: Region) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

export function RegionCanvas({ url, dims, ratio, points, selected, relocating, canAdd, onSelect, onDraw, onChange }: Props) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<{ id: string; focus: Focus } | null>(null);
  const [drawing, setDrawing] = useState<Region | null>(null);
  const at = (e: { clientX: number; clientY: number }) => { const r = wrap.current!.getBoundingClientRect(); return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) }; };

  /** 포인터를 따라간다: 4px 넘게 움직였으면 끌기 */
  const track = (e: RPointerEvent<Element>, move: (p: { x: number; y: number }) => void, up: (p: { x: number; y: number }, moved: boolean) => void) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY; let moved = false;
    const onMove = (m: PointerEvent) => { if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; moved = true; move(at(m)); };
    const end = (m: PointerEvent) => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); up(at(m), moved && m.type !== 'pointercancel'); };
    addEventListener('pointermove', onMove); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };

  const draw = (e: RPointerEvent<HTMLImageElement>) => {
    if (!dims) return;
    const a = at(e);
    track(e, (p) => { if (relocating || canAdd) setDrawing(box(a, p)); }, (p, moved) => {
      setDrawing(null);
      if (moved && (relocating || canAdd)) onDraw(focusFromRegion(dims, ratio, box(a, p)));
      else if (!moved && relocating) onDraw({ cx: p.x, cy: p.y });
    });
  };

  const move = (point: PhotoViewpoint, r: Region) => (e: RPointerEvent<HTMLElement>) => {
    const a = at(e); const f = point.source; onSelect(point.id);
    // 가장자리에 밀려 있던 영역은 보이는 자리에서부터 옮긴다
    const from = { cx: r.x + r.w / 2, cy: r.y + r.h / 2 };
    const next = (p: { x: number; y: number }): Focus => ({ cx: clamp01(from.cx + p.x - a.x), cy: clamp01(from.cy + p.y - a.y), zoom: f.zoom });
    track(e, (p) => setLive({ id: point.id, focus: next(p) }), (p, moved) => { setLive(null); if (moved) onChange(point.id, { cx: next(p).cx, cy: next(p).cy }); });
  };

  const resize = (point: PhotoViewpoint, r: Region, hx: number, hy: number) => (e: RPointerEvent<HTMLElement>) => {
    if (!dims) return;
    const next = (p: { x: number; y: number }): Focus => {
      const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      // 변: 가운데를 두고 그 방향의 크기만 · 모서리: 맞은편 모서리를 고정
      if (hx === 0.5 || hy === 0.5) {
        const dx = hx === 0.5 ? 0 : Math.abs(p.x - mid.x), dy = hy === 0.5 ? 0 : Math.abs(p.y - mid.y);
        return { cx: mid.x, cy: mid.y, zoom: focusFromRegion(dims, ratio, { x: 0, y: 0, w: dx * 2, h: dy * 2 }).zoom };
      }
      const anchor = { x: hx === 0 ? r.x + r.w : r.x, y: hy === 0 ? r.y + r.h : r.y };
      const zoom = focusFromRegion(dims, ratio, box(anchor, p)).zoom;
      const size = cropRect(dims, ratio, { cx: 0.5, cy: 0.5, zoom });
      return { cx: clamp01(anchor.x + (hx === 0 ? -size.w : size.w) / 2), cy: clamp01(anchor.y + (hy === 0 ? -size.h : size.h) / 2), zoom };
    };
    track(e, (p) => setLive({ id: point.id, focus: next(p) }), (p, moved) => { setLive(null); if (moved) onChange(point.id, next(p)); });
  };

  const keys = (point: PhotoViewpoint) => (e: RKeyboardEvent) => {
    const f = point.source; const step = e.shiftKey ? 0.1 : 0.02;
    const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0; const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
    const dz = e.key === '+' || e.key === '=' ? VIEWPOINT_ZOOM.step : e.key === '-' ? -VIEWPOINT_ZOOM.step : 0;
    if (!dx && !dy && !dz) return;
    e.preventDefault(); e.stopPropagation(); onChange(point.id, dz ? { zoom: f.zoom + dz } : { cx: f.cx + dx, cy: f.cy + dy }, `vp-key:${point.id}`);
  };

  return (
    <div ref={wrap} className="lf-vp-photo" data-testid="vp-photo">
      <img src={url} alt="" draggable={false} onPointerDown={draw} />
      {dims && [...points].sort((a) => (a.point.id === selected ? 1 : -1)).map(({ point, n }) => {
        const focus = live?.id === point.id ? live.focus : point.source;
        const r = 'whole' in focus && focus.whole ? { x: 0, y: 0, w: 1, h: 1 } : cropRect(dims, ratio, focus); const on = point.id === selected;
        return (
          <div key={point.id} className="lf-vp-region" data-on={on || undefined} style={pct(r)} data-testid={`vp-region-${n}`} onPointerDown={on ? move(point, r) : undefined}>
            <button type="button" className="lf-vp-badge" data-testid={`vp-pin-${n}`} aria-pressed={on} aria-label={t('Viewing point {n}. Arrow keys move it, plus and minus resize it.', { n })}
              onClick={() => onSelect(point.id)} onFocus={() => onSelect(point.id)} onKeyDown={keys(point)} onPointerDown={move(point, r)}><span aria-hidden>{n}</span></button>
            {on && HANDLES.map(([hx, hy]) => <span key={`${hx}-${hy}`} className="lf-vp-handle" aria-hidden data-testid={`vp-handle-${hx}-${hy}`} style={{ left: `${hx * 100}%`, top: `${hy * 100}%` }} onPointerDown={resize(point, r, hx, hy)} />)}
          </div>
        );
      })}
      {drawing && <div className="lf-vp-region" data-on="" style={pct(drawing)} aria-hidden />}
    </div>
  );
}
