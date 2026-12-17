// Template(Quick) 미리보기에서 글자 고르기 · 옮기기 · 지우기 (슬라이스 TM — 가이드는 가이드로만): 멈춰 있을 때 이 프레임에 보이는 글자를 눌러 고르고,
// 끌어 옮긴다(안전영역 밖도 된다 — 화면 밖으로만 사라지지 않게, moveTextTo). 화살표 키 1% (Shift 5%) · Delete/Backspace 지우기 · Esc 고르기 풀기.
// 고른 글자 옆의 작은 도구 줄: 원래 자리로(resetTextPosition) · 지우기(removeText — 작품 정보는 Words 스위치를 끈 것과 같다). 크기 조절은 Fine-tune에서.
// 폰: 탭으로 고르고, 고른 글자만 끌기(touch-action: none) — 고르지 않은 글자 위에서는 화면이 그대로 스크롤된다
// 영상의 끝 글(Closing line — 템플릿 통합 C · 설계 TPL04)은 도구 줄에 이름 · 고치기(Words의 그 칸으로) · 위로 · 아래로가 더 있다 (한 줄 높이씩 — moveTextLine)
import { ArrowDown, ArrowUp, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { IconButton, Tooltip, useToast } from '@/ui';
import { useT } from '@/lib/i18n';
import { DIRECT_CONFIG } from '@api/lib/media-direct-config';
import { TEXT_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import { removeText } from '@api/lib/media-quick';
import type { Size } from '@api/lib/media-layout';
import { boxPx, hitBox, hugBox, safeZoneRect, settleText, type Box, type EvalContext, type OpResult, type OverlayState, type ProjectSnapshot, type TextExtent } from '@api/lib/media-scene';
import { CTA_TRACK } from '@api/lib/media-scene/ending';
import { moveTextLine, moveTextTo, resetTextPosition } from '@api/lib/media-scene/text-move';
import { textExtentIn, useFontRemeasure } from '../editor/TextLayer';
import '@/styles/media-textmove.css';

export type QuickTextEditProps = {
  /** 편집 하나 (되돌리기 이력 — 같은 key는 한 단계로) */
  apply: (op: (s: ProjectSnapshot) => OpResult, key?: string) => OpResult;
  /** 지운 뒤 (껍데기가 "Text removed · Undo" 토스트를 띄운다). off = 작품 정보 글자를 끈 것 */
  onRemoved: (r: { off: boolean; before: ProjectSnapshot; after: ProjectSnapshot }) => void;
  /** 끝 글의 "고치기": Words의 Closing line 칸으로 (없으면 단추를 보이지 않는다) */
  onEditClosing?: () => void;
  /**
   * 고른 글자를 밖에서 정한다 (이미지 모드 — Layers 목록과 캔버스가 같은 선택 하나를 쓴다). onSelect를 주면 이 컴포넌트는 고른 글자를 따로 갖지 않는다:
   * 눌러 고르기 · Esc · 빈 곳 누르기가 모두 onSelect로 가고, 고른 글자는 selected가 정한다. 안 주면 지금처럼 안에서 (영상 Template)
   */
  selected?: string | null;
  onSelect?: (clipId: string | null) => void;
};
type Drag = { id: string; x0: number; y0: number; box: Box; key: string; moved: boolean };
/** 누르는 곳은 44px 이상 (선택 테두리는 그려진 글자 그대로) */
const MIN_TARGET = 44;
/** 선택 테두리는 그려진 글자보다 사방 3px 바깥 (css .lf-mtm__frame의 +6px) */
const FRAME_PAD = 3;

export function QuickTextEdit({ snapshot: s, overlays, box, apply, onRemoved, onEditClosing, selected, onSelect }: QuickTextEditProps & { snapshot: ProjectSnapshot; frame: number; overlays: OverlayState[]; box: Size; ctx: EvalContext }) {
  const t = useT(); const { toast } = useToast();
  const [own, setOwn] = useState<string | null>(null);
  const controlled = !!onSelect;
  const sel = controlled ? selected ?? null : own;
  const setSel = (id: string | null) => { if (onSelect) onSelect(id); else setOwn(id); };
  const layer = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const texts = overlays.filter((o) => o.kind === 'text' && o.box && o.text && o.opacity > 0);
  const picked = texts.find((o) => o.clipId === sel) ?? null;
  useFontRemeasure();
  // 선택 테두리 · 누르는 자리 · 옮기기 한계는 그려진 글자에 맞춘다 (저장한 상자는 줄바꿈 폭이라 왼쪽 정렬 글자보다 훨씬 넓다 — 그대로 쓰면 오른쪽으로 옮길 때 테두리만 미리보기 밖으로 나간다)
  const frameOf = (o: OverlayState) => {
    const rot = o.rotationDeg ?? 0; const ext = textExtentIn(o, o.box!, box); const hug = hugBox(o.box!, box, rot, ext);
    const p = boxPx(hug, box); const bw = Math.max(MIN_TARGET, p.w), bh = Math.max(MIN_TARGET, p.h);
    return { rot, hug, p, bw, bh, hit: { x: hug.x - (bw - p.w) / 2 / box.width, y: hug.y - (bh - p.h) / 2 / box.height, w: bw / box.width, h: bh / box.height } as Box };
  };
  /** 상자를 b로 옮긴 결과: 그려진 글자가 미리보기 안에 남고, 안전영역을 넘는 줄바꿈 폭만 좁힌다 (글자 자리 그대로) */
  const settle = (o: OverlayState, b: Box): { box: Box; raw: boolean } => {
    const rot = o.rotationDeg ?? 0; const ext = textExtentIn(o, b, box); if (!ext) return { box: b, raw: false };
    const z = safeZoneRect(s.aspect);
    const pad = (e: TextExtent | null) => (e ? { x: e.x - FRAME_PAD, y: e.y - FRAME_PAD, w: e.w + 2 * FRAME_PAD, h: e.h + 2 * FRAME_PAD } : null); // 테두리(글자보다 바깥 3px)까지 미리보기 안에
    return { box: settleText(b, box, rot, pad(ext), (x) => pad(textExtentIn(o, x, box)), DIRECT_CONFIG.text.fitMarginPx, { x0: z.x * box.width, x1: (z.x + z.w) * box.width }), raw: true };
  };
  const clipOf = (id: string) => s.tracks.flatMap((tr) => tr.clips).find((c) => c.id === id) ?? null;

  // 고른 글자가 이 프레임에 없으면 고르기를 푼다 · 미리보기 밖을 누르면 푼다
  // (밖에서 정하는 선택은 글자가 이 프레임에 안 그려져도 — 글자를 비웠을 때 — 그대로 둔다: Layers에서 골라 패널을 여는 길이 끊기지 않게)
  useEffect(() => { if (!controlled && sel && !picked) setSel(null); }, [sel, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sel) return;
    // 밖에서 정하는 선택(이미지)은 미리보기 판의 빈 곳을 누를 때만 푼다 — 오른쪽 글자 패널 · Layers · 위 막대를 눌러도 고른 글자는 그대로
    const out = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (layer.current?.contains(el as Node)) return;
      if (controlled && !el?.closest?.('.lf-mq-preview__wrap')) return;
      setSel(null);
    };
    document.addEventListener('pointerdown', out); return () => document.removeEventListener('pointerdown', out);
  }, [sel, controlled]); // eslint-disable-line react-hooks/exhaustive-deps

  const place = (o: OverlayState, b: Box, key: string) => { const f = settle(o, b); return apply((x) => moveTextTo(x, o.clipId, x.aspect, f.box, { raw: f.raw }), key); };
  const down = (e: RPointerEvent, o: OverlayState) => {
    if (e.button !== 0) return;
    const r = layer.current!.getBoundingClientRect();
    // 겹친 글자는 위에 그려진 것 (미리보기와 같은 evaluate 순서)
    const at = { x: e.clientX - r.left, y: e.clientY - r.top };
    const hit = [...texts].reverse().find((x) => { const f = frameOf(x); return hitBox(at, f.hit, box, f.rot); });
    const id = hit ? hit.clipId : o.clipId;
    const fresh = id !== sel;
    setSel(id);
    (e.currentTarget as HTMLElement).focus({ preventScroll: true }); // 끌기의 preventDefault가 누른 곳의 포커스를 막는다 — 키(Delete · 화살표)가 이 글자로 가게
    if (fresh && e.pointerType === 'touch') return; // 폰: 첫 탭은 고르기만 (스크롤과 다투지 않게)
    const c = clipOf(id); if (!c?.box || c.locked) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id, x0: e.clientX, y0: e.clientY, box: c.box, key: `quick-text-drag:${id}:${Date.now()}`, moved: false };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return;
    d.moved = true;
    const o = texts.find((x) => x.clipId === d.id); if (!o) return;
    place(o, { ...d.box, x: d.box.x + (e.clientX - d.x0) / box.width, y: d.box.y + (e.clientY - d.y0) / box.height }, d.key);
  };
  const up = () => { drag.current = null; };

  const remove = (id: string) => {
    let off = false;
    const r = apply((x) => { const q = removeText(x, id); off = !!(q.ok && q.off); return q; });
    if (!r.ok) { toast({ title: t('Couldn’t remove that text.'), tone: 'danger' }); return; }
    setSel(null); layer.current?.focus();
    onRemoved({ off, before: s, after: r.snapshot });
  };
  // 되돌리면 "원래 자리로"가 흐려져 포커스를 잃는다 — 고른 글자로 돌려준다 (Esc · 화살표가 계속 된다)
  const reset = (id: string) => { if (apply((x) => resetTextPosition(x, id)).ok) layer.current?.querySelector<HTMLElement>(`[data-clip="${CSS.escape(id)}"]`)?.focus(); };
  const key = (e: KeyboardEvent, focused: string) => {
    if (e.key === 'Escape' && sel) { e.preventDefault(); e.stopPropagation(); setSel(null); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); e.stopPropagation(); remove(sel); return; }
    const id = sel ?? focused;
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!dir) return;
    e.preventDefault(); e.stopPropagation(); // 재생 헤드를 옮기지 않는다
    setSel(id);
    const c = clipOf(id); if (!c?.box || c.locked) return;
    const k = (TEXT_EDIT_CONFIG.nudgePct / 100) * (e.shiftKey ? 5 : 1);
    const o = texts.find((x) => x.clipId === id); if (!o) return;
    place(o, { ...c.box, x: c.box.x + dir[0] * k, y: c.box.y + dir[1] * k }, `quick-text-nudge:${id}`);
  };

  // 도구 줄: 고른 글자 위 (위가 좁으면 아래), 가로는 미리보기 안
  const closing = !!picked && s.tracks.some((tr) => tr.id === CTA_TRACK && tr.clips.some((c) => c.id === picked.clipId));
  // 끝 글 도구 줄의 위로 · 아래로 · 이름표는 미리보기 폭에 들어갈 때만 — 폰 미리보기는 좁아서 위로 · 아래로는 Words 시트의 그 칸 아래에 있다 (TPLM03)
  const base = 104 + (closing && onEditClosing ? 48 : 0);
  const roomy = closing && box.width >= base + 96;
  const named = roomy && box.width >= base + 96 + 96;
  const bar = picked?.box ? (() => {
    const b = frameOf(picked).hug; const h = 52; const w = base + (roomy ? 96 : 0) + (named ? 96 : 0);
    const top = b.y * box.height - h - 6 >= 0 ? b.y * box.height - h - 6 : Math.min(box.height - h, (b.y + b.h) * box.height + 6);
    return { top, left: Math.max(0, Math.min(box.width - w, b.x * box.width)) };
  })() : null;
  const moved = picked ? !!clipOf(picked.clipId)?.moved : false;

  return (
    <div ref={layer} className="lf-mtm" tabIndex={-1} aria-label={t('Click text in the preview to move or remove it.')} role="group" data-testid="quick-text-layer">
      {texts.map((o) => {
        const on = o.clipId === sel; const f = frameOf(o);
        return (
          <button key={o.clipId} type="button" className="lf-mtm__hit" data-selected={on || undefined} data-testid="quick-text" data-clip={o.clipId}
            aria-label={t('Text: {text}', { text: o.text ?? '' })} aria-pressed={on} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Delete Escape"
            style={{ left: f.p.cx - f.bw / 2, width: f.bw, top: f.p.cy, height: f.bh, ['--lf-mtm-w' as string]: `${f.p.w}px`, ['--lf-mtm-h' as string]: `${f.p.h}px`, ...(f.rot ? { transform: `translateY(-50%) rotate(${f.rot}deg)` } : {}) }}
            onPointerDown={(e) => down(e, o)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => key(e, o.clipId)}
            onClick={(e) => { if (e.detail === 0) setSel(o.clipId); }}><i className="lf-mtm__frame" aria-hidden data-testid="quick-text-frame" /></button>
        );
      })}
      {picked && bar && (
        <div className="lf-mtm__bar" role="toolbar" aria-label={t('Text tools')} style={{ top: bar.top, left: bar.left }} data-testid="quick-text-tools"
          onKeyDown={(e) => { if (e.key === 'Escape' || e.key === 'Delete' || e.key === 'Backspace') key(e, picked.clipId); }}>
          {named && <span className="lf-mtm__name" data-testid="quick-text-name">{t('Closing line')}</span>}
          {closing && onEditClosing && (
            <Tooltip content={t('Edit')}>
              <IconButton size="lg" variant="ghost" aria-label={t('Edit the closing line')} icon={<Pencil size={18} />} onClick={() => { setSel(null); onEditClosing(); }} data-testid="quick-text-edit" />
            </Tooltip>
          )}
          {roomy && (['up', 'down'] as const).map((d) => (
            <Tooltip key={d} content={d === 'up' ? t('Move up') : t('Move down')}>
              <IconButton size="lg" variant="ghost" aria-label={d === 'up' ? t('Move up') : t('Move down')} icon={d === 'up' ? <ArrowUp size={18} /> : <ArrowDown size={18} />}
                onClick={() => apply((x) => moveTextLine(x, picked.clipId, d === 'up' ? -1 : 1), `quick-text-line:${picked.clipId}`)} data-testid={`quick-text-${d}`} />
            </Tooltip>
          ))}
          <Tooltip content={t('Back to its place')}>
            <IconButton size="lg" variant="ghost" aria-label={t('Back to its place')} icon={<RotateCcw size={18} />} disabled={!moved} onClick={() => reset(picked.clipId)} data-testid="quick-text-reset" />
          </Tooltip>
          <Tooltip content={t('Remove text')}>
            <IconButton size="lg" variant="ghost" aria-label={t('Remove text')} aria-keyshortcuts="Delete" icon={<Trash2 size={18} />} onClick={() => remove(picked.clipId)} data-testid="quick-text-remove" />
          </Tooltip>
        </div>
      )}
    </div>
  );
}
