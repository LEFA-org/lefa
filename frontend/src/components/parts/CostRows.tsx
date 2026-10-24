import { PriceTag } from '@lefa/ui';
import { fmtMoney } from '@/lib/parts';
import type { Costs } from '@/lib/types';

/**
 * 설명서 · 부품 · 배송 · 합계 kept on separate rows (가격 원칙). An unknown total never shows a number;
 * the amount confirmed so far is spelled out next to it instead.
 */
export function CostRows({ costs }: { costs: Costs }) {
  const partial = costs.total.status === 'unknown' && (costs.total.knownAmount ?? 0) > 0;
  return (
    <dl className="price-rows">
      <dt>설명서</dt><dd><PriceTag price={costs.instructions} label="설명서 가격" /> <span className="lefa-muted">{costs.instructionsLabel}</span></dd>
      <dt>부품</dt>
      <dd>
        <PriceTag price={costs.parts} label="부품 비용" />
        {costs.parts.status === 'unknown' && (costs.parts.knownAmount ?? 0) > 0 && (
          <span className="lefa-muted"> 확인된 부분만 약 {fmtMoney(costs.parts.knownAmount!, costs.parts.currency)}</span>
        )}
      </dd>
      <dt>배송</dt><dd><PriceTag price={costs.shipping} label="배송비" /></dd>
      <dt><strong>총 예상 비용</strong></dt>
      <dd>
        {costs.total.status === 'unknown'
          ? <><PriceTag price={costs.total} label="총 예상 비용" /> <span className="lefa-muted">산정 불가{partial && ` · 확인된 금액 ${fmtMoney(costs.total.knownAmount!, costs.total.currency)} + 미확인 항목`}</span></>
          : <PriceTag price={costs.total} label="총 예상 비용" />}
      </dd>
    </dl>
  );
}
