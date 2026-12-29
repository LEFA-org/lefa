// 전시 구성의 투어 블록 (W01 · S03 미리보기): 게시한 웹 투어와 3D 둘러보기를 한 칸에. 작가가 고른 것만, 먼저 보일 것부터.
// 웹 투어는 늘 열린 채(첫 장면부터), 3D는 그 탭을 골랐을 때만 불러온다. preview = 전시 구성 화면의 작은 미리보기
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button, SegmentedControl } from 'ultima-ds';
import { pointName, TourStage } from '@/components/tour/TourBlock';
import { useT } from '@/lib/i18n';
import type { StoryData, TourKind } from '@api/lib/story-config';
import type { TourView } from '@api/lib/web-tour-config';
import '@/styles/web-tour.css';
import '@/styles/story-blocks.css';

/** web = 게시한 웹 투어, model = 3D 화면을 그리는 함수 (볼 수 없으면 null), start = 연 채로 시작할 장면 id */
export type TourSource = { web: TourView | null; model: (() => ReactNode) | null; start?: string };

/** 이 블록에서 실제로 보일 것. 하나도 없으면 블록을 그리지 않는다 */
export const tourKinds = (data: StoryData, tour: TourSource | undefined): TourKind[] => [
  ...(data.web !== false && tour?.web?.points.length ? ['web' as const] : []),
  ...(data.model !== false && tour?.model ? ['3d' as const] : []),
];

export function TourStoryBlock({ title, data, tour, preview }: { title: string; data: StoryData; tour: TourSource; preview?: boolean }) {
  const t = useT();
  const kinds = tourKinds(data, tour);
  const points = tour.web?.points ?? [];
  const from = tour.start ? points.findIndex((p) => p.id === tour.start) : -1;
  const [picked, setPicked] = useState<TourKind | null>(null);
  const first = from >= 0 ? 'web' : data.first ?? 'web';
  const want = picked ?? first;
  const kind = kinds.includes(want) ? want : kinds[0];
  const [at, setAt] = useState(Math.max(0, from));
  const n = points.length; const i = Math.min(at, Math.max(0, n - 1));
  const root = useRef<HTMLDivElement>(null);
  // 장면 주소(?point=)로 들어오면 그 자리로
  useEffect(() => { if (from >= 0 && !preview) root.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, [from, preview]);
  useEffect(() => { setPicked(null); }, [data.first]);
  const go = (j: number) => setAt(Math.min(n - 1, Math.max(0, j)));
  const key = (e: KeyboardEvent) => {
    if (kind !== 'web' || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || (e.target as HTMLElement).closest('[role="radiogroup"], [role="tablist"]')) return;
    e.preventDefault(); go(i + (e.key === 'ArrowRight' ? 1 : -1));
  };
  return (
    <div ref={root} className="lf-wtour lf-tourblock" data-preview={preview || undefined} data-testid="story-tour" onKeyDown={key}>
      <div className="lf-tourblock__head">
        <div style={{ minWidth: 0 }}>
          <h2 className="lf-story__h">{title}</h2>
          {kind === 'web' && !preview && <p className="lf-caption">{t('{n} places, in the order the creator chose.', { n })}</p>}
        </div>
        {kinds.length > 1 && (
          <SegmentedControl aria-label={title} value={kind!} onValueChange={(v) => setPicked(v as TourKind)}
            options={kinds.map((k) => ({ value: k, label: t(k === 'web' ? 'Web tour' : 'Look around in 3D') }))} />
        )}
      </div>
      {kind === '3d' && <div className="lf-tourblock__model">{tour.model!()}</div>}
      {kind === 'web' && (preview ? (
        <>
          <TourStage view={tour.web!} at={i} onPick={go} />
          <div className="lf-row lf-row--between lf-caption">
            <span>{i + 1} / {n} · {pointName(t, points[i]!.title, i)}</span>
            <Button variant="ghost" aria-label={t.ctx('Next', 'tour')} disabled={n < 2} onClick={() => setAt((i + 1) % n)}><ArrowRight size={16} /></Button>
          </div>
        </>
      ) : (
        <div className="lf-wtour__body">
          <TourStage view={tour.web!} at={i} onPick={go} />
          <ol className="lf-wtour__list">
            {points.map((p, j) => (
              <li key={p.id}>
                <button type="button" className="lf-wtour__item" aria-current={i === j ? 'step' : undefined} onClick={() => go(j)}>
                  <span className="lf-wtour__num" data-on={i === j || undefined} data-outline aria-hidden>{j + 1}</span>
                  <span className="lf-wtour__text"><b>{pointName(t, p.title, j)}</b>{i === j && p.description && <span className="lf-wtour__desc">{p.description}</span>}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="lf-wtour__bar">
            <Button variant="secondary" leadingIcon={<ArrowLeft size={16} />} disabled={i === 0} onClick={() => go(i - 1)}>{t.ctx('Previous', 'tour')}</Button>
            <b className="lf-wtour__count" aria-live="polite">{i + 1} / {n}</b>
            <Button variant="primary" trailingIcon={<ArrowRight size={16} />} disabled={i === n - 1} onClick={() => go(i + 1)}>{t.ctx('Next', 'tour')}</Button>
          </div>
        </div>
      ))}
    </div>
  );
}
