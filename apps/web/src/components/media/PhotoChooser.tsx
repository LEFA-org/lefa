// Build Log 사진 고르기 (실물 창작자 P1 · D16 A): Media New의 "Build Log photos (n)" 카드와 편집기 "Choose photos" 대화 상자가 같이 쓰는 부품.
// 사진은 날짜순 격자 — 타일 전체가 누르는 칸(체크 원 · 날짜 알약). 한도(max)에 닿으면 고르지 않은 타일이 잠기고 이유 한 줄. 처음 모두 고르는 것은 쓰는 쪽이 정한다 (selected).
// 고른 순서가 아니라 목록(날짜) 순서로 onChange에 준다 — 영상의 순서는 편집기의 사진 줄이 정한다
import { Check, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { togglePhoto } from '@api/lib/media-scene/photo-sequence';
import '@/styles/media-physical-p1.css';

export type ChooserPhoto = { id: string; url: string; date: string | null; width?: number | null; height?: number | null };

export function PhotoChooser({ photos, selected, onChange, max, title, note, testId = 'photo-chooser', limitNote }: {
  photos: ChooserPhoto[]; selected: string[]; onChange: (ids: string[]) => void; max: number; title: ReactNode; note?: ReactNode; testId?: string;
  /** 한도에 닿았을 때 둘째 문장 (없으면 영상의 사진 한도 문장) — Steps의 "Add step"은 남은 칸 수가 한도다 */
  limitNote?: ReactNode;
}) {
  const t = useT();
  const on = new Set(selected); const full = selected.length >= max;
  const emit = (set: Set<string>) => onChange(photos.filter((p) => set.has(p.id)).map((p) => p.id));
  const toggle = (id: string) => onChange(togglePhoto(photos.map((p) => p.id), selected, id, max));
  const day = (d: string | null) => (d ? t.date(`${d}T00:00:00Z`, { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
  return (
    <section className="lf-pc" data-testid={testId} aria-label={typeof title === 'string' ? title : undefined}>
      <header className="lf-pc__head">
        <div className="lf-pc__title"><h3>{title}</h3>{note ? <p className="lf-caption">{note}</p> : null}</div>
        <div className="lf-pc__tools">
          <span className="lf-pc__count" role="status" aria-live="polite" data-testid={`${testId}-count`}>{t('{n} of {total} selected', { n: selected.length, total: photos.length })}</span>
          <Button size="sm" variant="secondary" onClick={() => emit(new Set(photos.slice(0, max).map((p) => p.id)))} disabled={selected.length === Math.min(max, photos.length)} data-testid={`${testId}-all`}>{t('Select all')}</Button>
          <Button size="sm" variant="secondary" onClick={() => emit(new Set())} disabled={!selected.length} data-testid={`${testId}-clear`}>{t('Clear')}</Button>
        </div>
      </header>
      {full && photos.length > selected.length ? (
        <p className="lf-caption lf-pc__limit" data-testid={`${testId}-limit`}>{t('{n} of {max} · limit reached', { n: selected.length, max })} · {limitNote ?? t('A video can use up to {max} photos. Deselect one to pick another.', { max })}</p>
      ) : null}
      <ul className="lf-pc__grid">
        {photos.map((p, i) => {
          const picked = on.has(p.id); const locked = !picked && full;
          return (
            <li key={p.id}>
              <button type="button" className="lf-pc__tile" aria-pressed={picked} aria-disabled={locked || undefined} data-locked={locked || undefined} data-testid={`${testId}-tile`}
                aria-label={locked ? t('Photo {n} · locked', { n: i + 1 }) : p.date ? t('Photo {n}, {date}', { n: i + 1, date: day(p.date) }) : t('Photo {n}', { n: i + 1 })}
                onClick={() => { if (!locked) toggle(p.id); }}>
                <img src={p.url} alt="" loading="lazy" />
                {p.date ? <span className="lf-pc__date">{day(p.date)}</span> : null}
                <span className="lf-pc__mark" aria-hidden>{locked ? <Lock size={12} /> : picked ? <Check size={14} /> : null}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
