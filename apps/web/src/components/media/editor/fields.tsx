// Text · Audio 패널의 칸 (MLE04 · MLE05 오른쪽: 왼쪽 이름 · 오른쪽 값). 숫자 칸은 쓰는 동안 범위 안의 값만 바로 반영하고(같은 칸은 되돌리기 한 단계), 떠나면 저장된 값으로 돌아간다
import { useEffect, useState, type ReactNode } from 'react';
import { Input } from 'ultima-ds';

export function Row({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="lf-mle-txt-row">
      <label htmlFor={id}>{label}</label>
      <div className="lf-mle-txt-row__value">{children}</div>
    </div>
  );
}

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="lf-mle-txt-section" aria-labelledby={id}>
      <h3 id={id} className="lf-mle-txt-h3">{title}</h3>
      {children}
    </section>
  );
}

/** 숫자 칸 (단위는 뒤에). onCommit이 false를 돌려주면(규칙에 막힘) 저장된 값으로 돌아간다 */
export function NumberField({ id, value, min, max, step = 1, unit, onCommit, describedBy, testId, label }: {
  id: string; value: number; min: number; max: number; step?: number; unit?: string;
  /** 줄의 이름표가 없을 때(목록의 줄) 칸의 이름 */
  label?: string;
  onCommit: (v: number) => boolean | void; describedBy?: string; testId?: string;
}) {
  const digits = String(step).includes('.') ? String(step).split('.')[1]!.length : 0;
  const shown = value.toFixed(digits);
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => { setDraft(null); }, [shown]);
  return (
    <Input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} value={draft ?? shown} size="md" data-testid={testId}
      {...(describedBy ? { 'aria-describedby': describedBy } : {})} {...(label ? { 'aria-label': label } : {})}
      trailing={unit ? <span className="lf-mle-txt-unit" aria-hidden>{unit}</span> : undefined}
      onChange={(e) => {
        const raw = e.currentTarget.value; setDraft(raw);
        const n = Number(raw);
        if (raw.trim() !== '' && Number.isFinite(n) && n >= min && n <= max && onCommit(n) === false) setDraft(null);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.currentTarget.blur(); } }} />
  );
}
