// S03 '설계와 실물' 편집 칸: 쪽마다 사진 · 확대와 위치(끌기 · 화살표 키) · 설명
import { ZoomIn, ZoomOut } from 'lucide-react';
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Button, IconButton, Input, Textarea } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import type { StoryFile, StoryFiles } from '@api/lib/story';
import { compareFocus, STORY_LIMITS, type StoryData, type StoryFocus } from '@api/lib/story-config';
import { compareStyle } from '../CompareShot';
import '@/styles/story-blocks.css';

const ZOOM_STEP = 0.15;

export function ComparePanel({ data, patch, files, photo }: { data: StoryData; patch: (d: Partial<StoryData>) => void; files: StoryFiles; photo: (label: string, value: string | null, onChange: (id: string | null) => void) => ReactNode }) {
  const t = useT();
  const sides = [
    { label: t('First design'), mediaId: data.beforeMediaId ?? null, focus: data.beforeFocus ?? null, text: data.beforeText ?? '', set: (v: Side) => patch({ ...('mediaId' in v ? { beforeMediaId: v.mediaId } : {}), ...('focus' in v ? { beforeFocus: v.focus } : {}), ...('text' in v ? { beforeText: v.text } : {}) }) },
    { label: t('Finished build'), mediaId: data.afterMediaId ?? null, focus: data.afterFocus ?? null, text: data.afterText ?? '', set: (v: Side) => patch({ ...('mediaId' in v ? { afterMediaId: v.mediaId } : {}), ...('focus' in v ? { afterFocus: v.focus } : {}), ...('text' in v ? { afterText: v.text } : {}) }) },
  ];
  return (
    <section className="lf-stack" style={{ gap: 14 }} aria-label={t('Design and real build')}>
      <h2 className="lf-h2">{t('Design and real build')}</h2>
      <p className="lf-caption">{t('Set the framing and description of each side separately. This doesn’t change who can see the originals.')}</p>
      {/* 예전에 적어 둔 제목 · 공통 글이 있을 때만 고치는 칸을 보인다 */}
      {!!data.title && <label className="lf-se-story__field"><span>{t('Block title')}</span><Input value={data.title} maxLength={STORY_LIMITS.title} onChange={(e) => patch({ title: e.target.value })} /></label>}
      {!!data.text && <label className="lf-se-story__field"><span>{t.ctx('Text', 'story')}</span><Textarea rows={3} value={data.text} maxLength={STORY_LIMITS.text} onChange={(e) => patch({ text: e.target.value })} /></label>}
      {sides.map((s) => (
        <div key={s.label} className="lf-stack" style={{ gap: 8 }} role="group" aria-label={s.label}>
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
            <h3 className="lf-cmpedit__h">{s.label}</h3>
            {photo(s.label, s.mediaId, (mediaId) => s.set({ mediaId, focus: null }))}
          </div>
          {s.mediaId && files[s.mediaId] && <Framing file={files[s.mediaId]!} focus={s.focus} label={s.label} onChange={(focus) => s.set({ focus })} />}
          <label className="lf-se-story__field">
            <span className="lf-row lf-row--between">{t('Description')}<span className="lf-caption">{s.text.length} / {STORY_LIMITS.compareText}</span></span>
            <Textarea rows={3} aria-label={`${t('Description')}: ${s.label}`} value={s.text} maxLength={STORY_LIMITS.compareText} onChange={(e) => s.set({ text: e.target.value })} />
          </label>
        </div>
      ))}
    </section>
  );
}
type Side = { mediaId?: string | null; focus?: StoryFocus | null; text?: string };

function Framing({ file, focus, label, onChange }: { file: StoryFile; focus: StoryFocus | null; label: string; onChange: (f: StoryFocus | null) => void }) {
  const t = useT();
  const at = focus ?? { cx: 0.5, cy: 0.5, zoom: 1 };
  const drag = useRef<{ x: number; y: number; focus: StoryFocus } | null>(null);
  const set = (f: StoryFocus) => onChange(compareFocus({ cx: Math.round(f.cx * 1000) / 1000, cy: Math.round(f.cy * 1000) / 1000, zoom: Math.round(f.zoom * 100) / 100 }));
  // 끈 만큼 사진이 따라온다: 틀 밖으로 넘친 길이에 대한 비율만큼 가운데를 옮긴다
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const from = drag.current; if (!from) return;
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = file.width && file.height ? file.width / file.height : 1.5;
    const w = Math.max(box.width, box.height * ratio); const overX = w * from.focus.zoom - box.width; const overY = (w / ratio) * from.focus.zoom - box.height;
    set({ zoom: from.focus.zoom, cx: overX > 1 ? from.focus.cx - (e.clientX - from.x) / overX : from.focus.cx, cy: overY > 1 ? from.focus.cy - (e.clientY - from.y) / overY : from.focus.cy });
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[e.key];
    if (!step) return;
    e.preventDefault(); set({ ...at, cx: at.cx + step[0]!, cy: at.cy + step[1]! });
  };
  return (
    <>
      <div className="lf-cmpshot lf-cmpedit__frame" role="group" tabIndex={0} aria-label={`${t('Drag to move, or use the arrow keys')}: ${label}`} data-testid="compare-frame"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, focus: at }; }}
        onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onKeyDown={key}>
        <img src={file.url} alt="" draggable={false} style={compareStyle(focus)} />
        <span className="lf-cmpedit__grid" aria-hidden />
        <span className="lf-cmpedit__hint" aria-hidden>{t('Drag to move')}</span>
      </div>
      <div className="lf-row" style={{ gap: 8 }}>
        <IconButton variant="secondary" icon={<ZoomOut size={16} />} aria-label={`${t('Zoom out')}: ${label}`} disabled={at.zoom <= 1} onClick={() => set({ ...at, zoom: Math.max(1, at.zoom - ZOOM_STEP) })} />
        <IconButton variant="secondary" icon={<ZoomIn size={16} />} aria-label={`${t('Zoom in')}: ${label}`} disabled={at.zoom >= STORY_LIMITS.zoom} onClick={() => set({ ...at, zoom: Math.min(STORY_LIMITS.zoom, at.zoom + ZOOM_STEP) })} />
        <span className="lf-caption" aria-live="polite">{Math.round(at.zoom * 100)}%</span>
        <span className="lf-grow" />
        <Button variant="ghost" disabled={!focus} aria-label={`${t('Starting view')}: ${label}`} onClick={() => onChange(null)}>{t('Starting view')}</Button>
      </div>
    </>
  );
}
