// 크기 글자의 값 (ML-019 · N4.4e · MLQ01 "Type it in to show it"): 길이 × 폭 × 높이 칸 + 단위. 비워 두면 모델 상자에서 잰 값(있으면)을 쓴다.
// Quick Create의 "Show in the video" 줄과 편집기 Text 패널이 같이 쓴다 — 편집은 media-quick 동작(되돌리기 한 단계 · 자동 저장)
import { useEffect, useId, useState } from 'react';
import { Button, Input, NativeSelect } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { textFormatter } from '@/lib/media/text-format';
import { SIZE_UNITS, setSize, setSizeUnit, typeSize } from '@api/lib/media-quick';
import { hasManualSize, modelSize, sizeUnitOf, type Bounds, type DimensionUnit, type OpResult, type ProjectSnapshot } from '@api/lib/media-scene';
import '@/styles/media-w1c.css';

type Axis = 'length' | 'width' | 'height';
const AXES: Axis[] = ['length', 'width', 'height'];
const AXIS_NAME: Record<Axis, string> = { length: 'Length', width: 'Width', height: 'Height' };
const unitName = (t: T, u: DimensionUnit) => (u === 'studs' ? t('studs') : u);

/** 지금 크기 글자가 쓰는 값의 출처: 직접 넣음 · 모델에서 잼 · 없음 */
export function sizeSource(s: ProjectSnapshot, bounds: Bounds | null): 'typed' | 'model' | 'none' {
  if (hasManualSize(s.work.dimensions)) return 'typed';
  return bounds && modelSize(bounds, sizeUnitOf(s.work)) ? 'model' : 'none';
}

export function SizeInput({ s, bounds, edit, compact }: {
  s: ProjectSnapshot; bounds: Bounds | null; edit: (op: (x: ProjectSnapshot) => OpResult, key?: string) => void; compact?: boolean;
}) {
  const t = useT(); const uid = useId();
  const unit = sizeUnitOf(s.work);
  const d = s.work.dimensions;
  const typed = hasManualSize(d);
  const measured = bounds ? modelSize(bounds, unit) : null;
  // 칸의 글: 고치는 중의 "12." 같은 글을 지키고, 되돌리기 등으로 값이 바뀌면 다시 맞춘다
  const fromWork = (a: Axis) => (d && d[a] > 0 ? String(d[a]) : '');
  const [draft, setDraft] = useState<Record<Axis, string>>(() => ({ length: fromWork('length'), width: fromWork('width'), height: fromWork('height') }));
  const key = `${d?.length ?? 0}|${d?.width ?? 0}|${d?.height ?? 0}|${unit}`;
  useEffect(() => {
    setDraft((cur) => {
      const same = AXES.every((a) => (Number(cur[a]) || 0) === (d?.[a] ?? 0));
      return same ? cur : { length: fromWork('length'), width: fromWork('width'), height: fromWork('height') };
    });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (a: Axis, v: string) => {
    const next = { ...draft, [a]: v }; setDraft(next);
    const n = (x: string) => { const k = Number(x.replace(',', '.')); return Number.isFinite(k) && k > 0 ? k : 0; };
    edit((x) => typeSize(x, { length: n(next.length), width: n(next.width), height: n(next.height) }), 'work-size');
  };
  const fmt = textFormatter(t);
  const shown = (v: NonNullable<typeof measured>) => fmt({ binding: 'dimensions', ...v });

  return (
    <div className="lf-w1c-size" data-compact={compact || undefined} data-testid="size-input">
      <div className="lf-w1c-size__row" role="group" aria-label={t('Size of the model')}>
        {AXES.map((a, i) => (
          <span key={a} className="lf-w1c-size__cell">
            <Input id={`${uid}-${a}`} type="text" inputMode="decimal" aria-label={`${t(AXIS_NAME[a])} (${unitName(t, unit)})`} value={draft[a]}
              placeholder={measured ? String(measured[a]) : ''} onChange={(e) => change(a, e.currentTarget.value)} size="md" />
            {i < 2 && <span className="lf-w1c-size__x" aria-hidden>×</span>}
          </span>
        ))}
        <NativeSelect aria-label={t('Unit')} value={unit} onChange={(e) => { const u = e.currentTarget.value as DimensionUnit; edit((x) => setSizeUnit(x, u)); }}>
          {SIZE_UNITS.map((u) => <option key={u} value={u}>{unitName(t, u)}</option>)}
        </NativeSelect>
      </div>
      <span className="lf-caption" aria-live="polite">
        {typed ? t('Typed in: {size}', { size: shown(d!) })
          : measured ? t('Measured from the 3D model: {size}. Type it in to change it.', { size: shown(measured) })
          : t('Not in your file. Type it in to show it.')}
      </span>
      {typed && measured && (
        <Button size="sm" variant="ghost" onClick={() => edit((x) => setSize(x, null))}>{t('Use the size from the 3D model')}</Button>
      )}
    </div>
  );
}
