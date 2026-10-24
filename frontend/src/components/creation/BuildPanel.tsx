import { Link } from '@/components/Link';
import { Badge, ButtonLink, PriceTag } from '@lefa/ui';
import { fmtMoney } from '@/lib/parts';
import { ReadinessList } from '@/components/build/ReadinessList';
import { KitOffers } from './KitOffers';
import type { CreationDetail } from '@/lib/types';
import '@/components/build/build.css';

/**
 * Creation sidebar build block (S1 §6 / S2): the "만들어보기" CTA only exists when the release
 * package is complete; otherwise a disabled control with the server's reason. Readiness is shown
 * check-by-check, then costs with explicit 미확인 status.
 */
export function BuildPanel({ detail }: { detail: CreationDetail }) {
  const { build, pricing, creation } = detail;
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-4)' }}>
      <KitOffers creationId={creation.id} />
      <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
        {build.available && build.paid && !build.entitled && build.listing ? (
          <>
            <ButtonLink as={Link} href={`/checkout/${build.listing.id}`} size="lg">설명서 구매 {fmtMoney(build.listing.price.amount!)}</ButtonLink>
            <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>유료 설명서예요. 부품은 포함되지 않아요.</span>
            <ButtonLink as={Link} href={`/creations/${creation.slug}/prepare`} variant="secondary" size="sm">부품 먼저 준비해 보기</ButtonLink>
          </>
        ) : build.available ? (
          <>
            <ButtonLink as={Link} href={`/creations/${creation.slug}/prepare`} size="lg">이 작품 만들어보기</ButtonLink>
            {build.paid && build.entitled && <span className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}><Badge tone="success">구매한 설명서</Badge><Link href="/workshop/library">자료함</Link></span>}
          </>
        ) : (
          <>
            <button type="button" className="lefa-btn lefa-btn--primary lefa-btn--lg" disabled aria-describedby="build-reason">이 작품 만들어보기</button>
            <span id="build-reason" className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>{build.reason}</span>
          </>
        )}
        {build.version && (
          <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>
            v{build.version} 기준 · <Link href={`/creations/${creation.slug}?tab=parts`}>부품표</Link> · <Link href={`/creations/${creation.slug}?tab=instructions`}>설명서</Link>
          </span>
        )}
      </div>

      {build.releaseId && (
        <section aria-labelledby="ready-title">
          <h2 id="ready-title" style={{ fontSize: 'var(--lefa-text-md)' }}>항목별 검사</h2>
          <ReadinessList checks={build.readiness} />
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', marginTop: 'var(--lefa-space-2)' }}>
            각 항목은 서로 다른 검사입니다. 하나의 ‘인증’이 아니며, 실물 조립·권리 검토·현재 재고 보장은 별개예요.
          </p>
        </section>
      )}

      <section aria-labelledby="cost-title">
        <h2 id="cost-title" style={{ fontSize: 'var(--lefa-text-md)' }}>예상 비용</h2>
        <dl className="price-rows">
          <dt>설명서</dt><dd><PriceTag price={pricing.instructions} label="설명서 가격" /></dd>
          <dt>부품</dt><dd><PriceTag price={pricing.parts} label="부품 비용" /></dd>
          <dt>배송</dt><dd><PriceTag price={pricing.shipping} label="배송비" /></dd>
        </dl>
        <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', marginTop: 'var(--lefa-space-2)' }}>
          부품이 하나도 없다고 가정한 대한민국 기준 예상이에요. 확인되지 않은 금액은 ‘미확인’으로 표시하고, 외부 판매처 가격은 구매 시점에 달라질 수 있어요.
        </p>
      </section>
    </div>
  );
}
