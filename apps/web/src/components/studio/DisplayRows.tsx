// 방문자용 3D 표시 (D31): 설정마다 한 줄(이름 · 지금 값 · 화살표), 누른 줄만 펼친다. 접힌 줄의 입력 칸도 그려 두어 저장 막대가 늘 같은 값을 보낸다.
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';

export type DisplayRow = { id: string; label: string; value: ReactNode; body: ReactNode };

export function DisplayRows({ rows }: { rows: DisplayRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="lf-dr">
      {rows.map((r) => {
        const on = open === r.id;
        return (
          <li key={r.id} className="lf-dr__row" data-open={on || undefined}>
            <button type="button" className="lf-dr__head" aria-expanded={on} aria-controls={`dr-${r.id}`} onClick={() => setOpen(on ? null : r.id)} data-testid={`dr-${r.id}`}>
              <span className="lf-dr__label">{r.label}</span>
              <span className="lf-dr__value">{r.value}</span>
              {on ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
            </button>
            <div id={`dr-${r.id}`} className="lf-dr__body" hidden={!on}>{r.body}</div>
          </li>
        );
      })}
    </ul>
  );
}
