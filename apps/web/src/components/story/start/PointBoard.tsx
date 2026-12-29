// 질문 2 '어디를 봐 주면 좋나요?' — 아래 사진을 바꿔 가며 어느 사진에나 지점을 찍는다. 번호는 사진을 통틀어 이어지고,
// 누른 곳이 그 장면의 확대 중심이 된다. 키보드: 사진에서 Enter는 가운데에 찍고, 지점에서 화살표로 옮긴다
import { Plus } from 'lucide-react';
import { useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { Input, useToast } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import type { StoryFiles } from '@api/lib/story';
import { STORY_LIMITS, type StoryPoint } from '@api/lib/story-config';
import { STORY_START_ZOOM } from '@api/lib/story-start-config';
import { PhotoStrip } from './PhotoStrip';

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] };

export function PointBoard({ points, onPoints, selected, onSelect, photo, onPhoto, photos, files, upload, uploading }: {
  points: StoryPoint[]; onPoints: (next: StoryPoint[]) => void; selected: string | null; onSelect: (id: string | null) => void;
  photo: string | null; onPhoto: (id: string) => void; photos: string[]; files: StoryFiles; upload: (f: File) => Promise<string | null>; uploading: boolean;
}) {
  const t = useT(); const { toast } = useToast();
  const stage = useRef<HTMLDivElement>(null);
  const file = photo ? files[photo] : undefined;
  const at = points.findIndex((p) => p.id === selected);
  const point = at >= 0 ? points[at]! : null;
  const patch = (id: string, v: Partial<StoryPoint>) => onPoints(points.map((p) => (p.id === id ? { ...p, ...v } : p)));
  const nameOf = (p: StoryPoint, i: number) => p.title.trim() || t('Spot {n}', { n: i + 1 });

  const add = (e: MouseEvent<HTMLButtonElement>) => {
    if (points.length >= STORY_LIMITS.points) { toast({ title: t('You can’t add more scenes.'), tone: 'info' }); return; }
    const r = e.currentTarget.getBoundingClientRect();
    // 키보드로 누르면 좌표가 없다 — 가운데
    const cx = e.detail ? clamp((e.clientX - r.left) / r.width) : 0.5;
    const cy = e.detail ? clamp((e.clientY - r.top) / r.height) : 0.5;
    const next: StoryPoint = { id: crypto.randomUUID(), title: '', description: '', alt: '', mediaId: photo, focus: { cx, cy, zoom: STORY_START_ZOOM } };
    onPoints([...points, next]); onSelect(next.id);
  };
  const nudge = (p: StoryPoint, e: KeyboardEvent) => {
    const d = ARROWS[e.key]; if (!d || !p.focus) return;
    e.preventDefault(); patch(p.id, { focus: { ...p.focus, cx: clamp(p.focus.cx + d[0]), cy: clamp(p.focus.cy + d[1]) } });
  };
  const remove = (id: string) => {
    const next = points.filter((p) => p.id !== id);
    onPoints(next); onSelect(null);
  };

  return (
    <div className="lf-start__board">
      {file ? (
        <div className="lf-start__stagewrap">
          <div className="lf-start__stage" ref={stage}>
            <button type="button" className="lf-start__aim" aria-label={t('Add a spot on this photo')} onClick={add}>
              <img src={file.url} alt="" width={file.width ?? undefined} height={file.height ?? undefined} />
            </button>
            {points.map((p, i) => p.mediaId === photo && p.focus && (
              <button key={p.id} type="button" className="lf-start__marker" style={{ left: `${p.focus.cx * 100}%`, top: `${p.focus.cy * 100}%` }}
                aria-pressed={p.id === selected} aria-label={t('Spot {n}', { n: i + 1 })} onClick={() => onSelect(p.id)} onKeyDown={(e) => nudge(p, e)}>
                <span aria-hidden>{i + 1}</span>
              </button>
            ))}
          </div>
        </div>
      ) : <p className="lf-muted">{t('No photos yet. Upload one.')}</p>}

      <PhotoStrip photos={photos} files={files} upload={upload} uploading={uploading} label={t('Photos to add spots on')}
        pressed={(id) => id === photo} onPick={(id) => { onPhoto(id); if (point && point.mediaId !== id) onSelect(null); }} onUploaded={onPhoto}
        badge={(id) => points.filter((p) => p.mediaId === id).length || null}
        name={(id, i) => { const n = points.filter((p) => p.mediaId === id).length; return n ? t('Photo {n}, spots: {count}', { n: i + 1, count: n }) : t('Photo {n}', { n: i + 1 }); }} />

      {points.length > 0 && (
        <ul className="lf-start__chips" aria-label={t('Spots')}>
          {points.map((p, i) => (
            <li key={p.id}>
              <button type="button" className="lf-start__chip" aria-pressed={p.id === selected} onClick={() => { onSelect(p.id); if (p.mediaId) onPhoto(p.mediaId); }}>{i + 1} {nameOf(p, i)}</button>
            </li>
          ))}
        </ul>
      )}
      {point && (
        <>
          <div className="lf-start__fields">
            <Input value={point.title} maxLength={STORY_LIMITS.pointTitle} aria-label={t('Spot {n} name', { n: at + 1 })} placeholder={t('Name this spot')} onChange={(e) => patch(point.id, { title: e.target.value })} />
            <Input value={point.description} maxLength={STORY_LIMITS.pointText} aria-label={t('Spot {n} description', { n: at + 1 })} placeholder={t('What should people notice here?')} onChange={(e) => patch(point.id, { description: e.target.value })} />
          </div>
          <div className="lf-start__under">
            <button type="button" className="lf-start__text" onClick={() => remove(point.id)}>{t('Delete spot {n}', { n: at + 1 })}</button>
            <span className="lf-caption">{point.description.length} / {STORY_LIMITS.pointText}</span>
          </div>
        </>
      )}
      {!points.length && file && <p className="lf-caption" data-testid="story-start-nospot"><Plus size={14} aria-hidden /> {t('Tap the photo to add the first spot.')}</p>}
    </div>
  );
}
