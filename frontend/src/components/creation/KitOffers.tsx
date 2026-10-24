import { Badge, PriceTag } from '@lefa/ui';
import { Link } from '@/components/Link';
import { useApi } from '@/lib/api';
import { CONTENTS_LABEL, ORIGIN_LABEL } from '@/lib/kits';
import type { KitView } from '@/lib/types';

/**
 * Physical kits for this work, shown first when one can actually be bought (PRD S6 §6). The three ways
 * to build — kit, instructions only, parts only — stay visibly different.
 */
export function KitOffers({ creationId }: { creationId: string }) {
  const r = useApi<{ items: KitView[] }>(`/creations/${creationId}/kits`);
  if (!r?.ok || !r.data.items.length) return null;
  return (
    <section aria-labelledby="kit-title" className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
      <h2 id="kit-title" style={{ fontSize: 'var(--lefa-text-md)', margin: 0 }}>한 번에 구매하기</h2>
      {r.data.items.map((k) => (
        <Link key={k.id} href={`/kits/${k.skuCode}`} className="list-item" style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}>
          <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
            <strong>{CONTENTS_LABEL[k.contents]}</strong>
            {k.availability.inStock && k.status !== 'paused' ? <Badge tone="success">{k.status === 'pilot' ? '시범 판매' : '판매 중'}</Badge> : <Badge>품절·중지</Badge>}
          </div>
          <div style={{ fontSize: 'var(--lefa-text-sm)' }}><PriceTag price={k.total} label="상품+배송 합계" /> <span className="lefa-muted">배송비 포함</span></div>
          <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{ORIGIN_LABEL[k.partsOrigin]} · {k.ageLabel} · {k.partner.displayName}{k.isDemo && ' · 테스트 상품'}</div>
        </Link>
      ))}
    </section>
  );
}
