import { useT } from '@/lib/i18n';
import type { HardLine } from '@api/lib/parts/estimate';
import '@/styles/plan.css';
import { Stock } from './Stock';

// 09-08: 계획을 돌리기 전에도 어느 줄이 구하기 어려운지. 저장된 판매 재고에서만 — "단종"이라고 말하지 않고, 본 때를 함께 보여 준다
const SHOWN = 5;
export function HardToFind({ lines }: { lines: HardLine[] }) {
  const t = useT();
  if (!lines.length) return null;
  return (
    <div className="lf-stack lf-hard" style={{ gap: 8 }}>
      <p className="lf-caption"><b>{t.plural(lines.length, 'kind may be hard to find', 'kinds may be hard to find')}</b> — {t('based on what BrickLink sellers have listed. Few or none for sale now does not mean the part is discontinued.')}</p>
      <ul className="lf-hard__list">
        {lines.slice(0, SHOWN).map((l) => (
          <li key={`${l.part}:${l.color}`} className="lf-hard__row">
            <span><b>{l.name}</b> <span className="lf-caption">{l.part} · {l.colorName} · {t('need {n}', { n: t.num(l.qty) })}</span></span>
            <Stock b={l} />
          </li>
        ))}
      </ul>
      {lines.length > SHOWN && <p className="lf-caption">{t('and {n} more — the plan lists them all', { n: t.num(lines.length - SHOWN) })}</p>}
    </div>
  );
}
