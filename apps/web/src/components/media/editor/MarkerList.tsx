// 마커 목록 (슬라이스 A · FT-A06): Markers 단추가 여는 팝오버 — 지금 재생 헤드에 더하기 · 줄을 눌러 그 프레임으로 가기 · 이름 바꾸기 · 지우기.
// 마커는 나만 보는 표시다 (영상에는 나오지 않는다). 이름 바꾸기는 칸을 떠나거나 Enter일 때 한 번만 (되돌리기 한 단계)
import { Flag, Plus, TriangleAlert, X } from 'lucide-react';
import { Button, IconButton, Popover } from 'ultima-ds';
import { SCENE_LIMITS, type ProjectSnapshot } from '@api/lib/media-scene';
import { markersOf } from '@api/lib/media-scene/timeline-ops';
import { useT } from '@/lib/i18n';
import { clockTenths } from './motion-ui';
import type { EditorOp, OpOutcome } from './panels';

export function MarkerList({ snapshot: s, frame, seek, dispatch, report, open, onOpenChange }: {
  snapshot: ProjectSnapshot; frame: number; seek: (f: number) => void; dispatch: (op: EditorOp) => OpOutcome; report: (r: OpOutcome) => void; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const t = useT();
  const list = markersOf(s); const atLimit = list.length >= SCENE_LIMITS.maxMarkers;
  const run = (op: EditorOp) => { const r = dispatch(op); if (!r.ok) report(r); return r; };
  return (
    <Popover open={open} onOpenChange={onOpenChange} placement="top-end" width={340} aria-label={t('Markers')}
      trigger={<Button size="sm" variant={open ? 'soft' : 'ghost'} leadingIcon={<Flag size={14} />} data-testid="tl-markers" aria-label={t('Markers, {n}', { n: list.length })}>{t('Markers')}<span className="lf-ftl-count" aria-hidden>{list.length}</span></Button>}>
      <div className="lf-ftl-markers" data-testid="marker-list">
        <div className="lf-row lf-row--between">
          <h3 className="lf-ftl-markers__h">{t('Markers · {n}', { n: list.length })}</h3>
          <Button size="sm" variant="secondary" leadingIcon={<Plus size={14} />} disabled={atLimit} onClick={() => run({ type: 'add-marker', frame })} data-testid="marker-add">{t('Add at playhead')}</Button>
        </div>
        <p className="lf-caption lf-ftl-markers__note">{t('For you only. They don’t show in the video.')}</p>
        {list.length === 0 && <p className="lf-caption lf-ftl-markers__empty" data-testid="marker-empty"><Flag size={14} aria-hidden />{t('No markers yet. Press M to drop one at the playhead, then name it.')}</p>}
        {atLimit && <p className="lf-caption lf-ftl-markers__warn" role="status"><TriangleAlert size={14} aria-hidden />{t('You’ve reached the limit of {n} markers. Delete one to add another.', { n: SCENE_LIMITS.maxMarkers })}</p>}
        {list.length > 0 && (
          <ul className="lf-ftl-markers__list">
            {list.map((m, i) => (
              <li key={m.frame} className="lf-ftl-markers__row" data-testid="marker-row" data-frame={m.frame} aria-current={m.frame === frame ? 'true' : undefined}>
                <IconButton size="sm" variant="ghost" aria-label={t('Go to {time}', { time: clockTenths(m.frame, s.fps) })} icon={<Flag size={14} />} onClick={() => seek(m.frame)} />
                <input key={`${m.frame}:${m.name ?? ''}`} className="lf-ftl-markers__name" defaultValue={m.name ?? ''} placeholder={t('Marker {n}', { n: i + 1 })} maxLength={SCENE_LIMITS.markerNameMax}
                  aria-label={t('Marker name')} data-testid="marker-name"
                  onBlur={(e) => { const v = e.currentTarget.value; if (v.trim() !== (m.name ?? '')) run({ type: 'rename-marker', index: i, name: v }); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = m.name ?? ''; e.currentTarget.blur(); } }} />
                <button type="button" className="lf-ftl-markers__time" onClick={() => seek(m.frame)} aria-label={t('Go to {time}', { time: clockTenths(m.frame, s.fps) })}>{clockTenths(m.frame, s.fps)}</button>
                <IconButton size="sm" variant="ghost" aria-label={t('Delete marker at {time}', { time: clockTenths(m.frame, s.fps) })} icon={<X size={14} />} onClick={() => run({ type: 'remove-marker', index: i })} data-testid="marker-delete" />
              </li>
            ))}
          </ul>
        )}
        {list.length > 0 && <p className="lf-caption lf-ftl-markers__note">{t('Click a row to jump there. Click a name to rename it. With Snap on, the playhead and clips snap to markers.')}</p>}
      </div>
    </Popover>
  );
}
