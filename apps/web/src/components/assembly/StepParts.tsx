// 이 단계의 부품 (10-03): 모델의 단계 데이터 그대로 — 부품 · 색 · 개수. 줄을 가리키거나 누르면 3D에서 그 부품이 강조된다
import { useEffect, useState } from 'react';
import type { bom } from '@api/lib/queries/project';
import { useT } from '@/lib/i18n';
import '@/styles/build.css';

type Step = NonNullable<Awaited<ReturnType<typeof bom>>>['steps'][number];
type Row = Step['added'][number];

/** 이 줄의 색 견본 (투명색은 비쳐 보이게) */
const swatch = (a: Row) => ({ background: a.rgb, opacity: a.alpha != null && a.alpha < 1 ? Math.max(0.35, a.alpha) : undefined });
const rowKey = (a: Row) => `${a.designation}:${a.colorCode}`;

/** onHot: 강조할 인스턴스 id (없으면 빈 목록). 마우스는 가리키면, 손가락은 눌러서 켜고 끈다 */
export function StepParts({ step, onHot }: { step: Step; onHot: (ids: string[]) => void }) {
  const t = useT();
  const [pinned, setPinned] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => { setPinned(null); setHover(null); }, [step.index]);
  const active = hover ?? pinned;
  const ids = active ? step.added.find((a) => rowKey(a) === active)?.ids ?? [] : [];
  const idsKey = ids.join(',');
  useEffect(() => { onHot(ids); }, [idsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = step.added.reduce((s, a) => s + a.count, 0);
  return (
    <div className="lf-stepparts">
      <p className="lf-caption lf-stepparts__sum">{t.plural(n, 'part')} · {t('{n} so far', { n: step.total })}</p>
      <ul className="lf-stepparts__list" aria-label={t('Parts in this step')}>
        {step.added.map((a) => {
          const k = rowKey(a);
          return (
            <li key={k}>
              <button type="button" className="lf-stepparts__row" aria-pressed={pinned === k} data-part={a.designation} data-color={a.colorCode}
                onClick={() => setPinned(pinned === k ? null : k)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(k)} onPointerLeave={() => setHover(null)}>
                <span className="lf-swatch lf-swatch--sm lf-stepparts__sw" style={swatch(a)} aria-hidden />
                <span className="lf-stepparts__name"><span>{a.name}</span><span className="lf-caption">#{a.designation} · {a.color}</span></span>
                <b className="lf-stepparts__qty">×{a.count}</b>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
