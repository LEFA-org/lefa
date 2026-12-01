import { Tag } from '@/ui';
import { useT } from '@/lib/i18n';
import type { BuyCore } from '@api/lib/parts/optimize';
import '@/styles/plan.css';
import { stamp } from './format';

// 09-08 구하기 쉬운지: 라벨은 실제 재고(판매 중인 lot 수 · 수량)에서만 나온다. 시세를 본 때를 함께 보여 주고,
// 데이터가 없으면 "모른다"고 한다 — 단종이라고 말하지 않는다 (재고가 없다는 것은 지금 파는 곳이 없다는 뜻일 뿐)
export function Stock({ b }: { b: Pick<BuyCore, 'rarity' | 'supply' | 'lots' | 'checkedAt'> }) {
  const t = useT();
  const [label, color] = ({ common: [t('Plenty for sale'), 'success'], scarce: [t('Few sellers'), 'warning'], rare: [t('Very few for sale'), 'warning'], unavailable: [t('None for sale'), 'danger'], unknown: [t('Unknown'), 'neutral'] } as const)[b.rarity];
  return (
    <div className="lf-stock" data-rarity={b.rarity}>
      <Tag color={color}>{label}</Tag>
      {b.supply !== null && b.lots !== null && <span className="lf-stock__n">{t.plural(b.supply, 'piece')} · {t.plural(b.lots, 'lot')}</span>}
      <span className="lf-stock__at">{b.checkedAt ? t('stock as of {time}', { time: stamp(t, b.checkedAt) }) : b.rarity === 'unknown' ? t('stock not checked yet') : t('stock time unknown')}</span>
    </div>
  );
}
