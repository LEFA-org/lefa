import { Alert, Badge, ButtonLink, EmptyState, Panel, PriceTag } from '@lefa/ui';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { useApi, useTitle } from '@/lib/api';
import { BRAND_NOTICE, CONTENTS_LABEL, ORIGIN_LABEL, SELLER_OF_RECORD_LABEL, SUPPORT_SCOPE_LABEL } from '@/lib/kits';
import type { KitView } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';

/** Kit product page (PRD S6 §3, §6): everything a buyer must know before paying, in plain view. */
export function Kit() {
  const { sku = '' } = useParams();
  const r = useApi<{ kit: KitView; release: { id: string; version: string }; creation: { id: string; slug: string; title: string } }>(`/kits/${encodeURIComponent(sku)}`);
  useTitle(r?.ok ? r.data.kit.title : '키트');
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 ? <NotFound /> : <EmptyState title="키트를 불러오지 못했어요">{r.error.message}</EmptyState>;
  const { kit: k, release, creation } = r.data;
  const buyable = ['pilot', 'active'].includes(k.status) && k.availability.inStock;
  return (
    <>
      <p style={{ margin: 0 }}><Link href={`/creations/${creation.slug}`}>← {creation.title}</Link></p>
      <div className="page-head">
        <div>
          <h1>{k.title}</h1>
          <p className="lefa-muted" style={{ margin: 0 }}>{CONTENTS_LABEL[k.contents]} · {creation.title} v{release.version} 기준 · 상품번호 {k.skuCode}</p>
        </div>
        <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
          {k.status === 'pilot' && <Badge tone="info">시범 판매{k.availability.pilotLeft !== null && ` · ${k.availability.pilotLeft}개 남음`}</Badge>}
          {k.isDemo && <Badge tone="warning">테스트 상품 · 실제 판매 아님</Badge>}
        </div>
      </div>
      {k.status === 'paused' && <Alert tone="warning">지금은 판매가 중지된 상품이에요.</Alert>}
      {!k.availability.inStock && k.status !== 'paused' && <Alert tone="warning">품절이에요. 재입고되면 다시 살 수 있어요.</Alert>}
      <div className="two-col" style={{ marginTop: 'var(--lefa-space-4)' }}>
        <div className="lefa-stack">
          <Panel>
            <h2>구성</h2>
            <dl className="price-rows">
              <dt>부품</dt><dd>{ORIGIN_LABEL[k.partsOrigin]} · 봉투 {k.bags.length}개</dd>
              <dt>설명서</dt><dd>{k.contents === 'full_kit' ? `포함 (LEFA 자료함·조립 모드에서 봉투 번호 안내)` : '포함 안 됨 — 설명서는 따로 준비해야 해요'}</dd>
              <dt>기준 버전</dt><dd>v{release.version}{k.bom.diff && !k.bom.diff.identical && <> · <Badge tone="info">일부 부품 대체 (창작자 승인)</Badge></>}</dd>
            </dl>
            <ol style={{ fontSize: 'var(--lefa-text-sm)' }}>{k.bags.map((b) => <li key={b.bagNo}>{b.bagNo}번 봉투{b.label && ` · ${b.label}`} — 설명서 {b.firstPage}~{b.lastPage}쪽</li>)}</ol>
          </Panel>
          <Panel>
            <h2>안전·표시</h2>
            <dl className="price-rows">
              <dt>사용 연령</dt><dd>{k.ageLabel}</dd>
              <dt>안전 확인</dt><dd>{k.safety.label}{k.safety.ref && ` · ${k.safety.ref}`}</dd>
            </dl>
            {k.warnings.length > 0 && <Alert tone="warning"><ul style={{ margin: 0, paddingLeft: 'var(--lefa-space-4)' }}>{k.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Alert>}
            <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{BRAND_NOTICE}</p>
          </Panel>
        </div>
        <div className="lefa-stack">
          <Panel>
            <h2>가격</h2>
            <dl className="price-rows">
              <dt>상품</dt><dd><PriceTag price={k.price} label="상품 가격" /></dd>
              <dt>배송</dt><dd><PriceTag price={k.shipping} label="배송비" /> <span className="lefa-muted">대한민국</span></dd>
              <dt><strong>합계</strong></dt><dd><PriceTag price={k.total} label="합계" /></dd>
            </dl>
            <div style={{ marginTop: 'var(--lefa-space-3)' }}>
              {buyable ? <ButtonLink as={Link} href={`/kits/${k.skuCode}/checkout`} size="lg">키트 구매하기</ButtonLink> : <button type="button" className="lefa-btn lefa-btn--primary lefa-btn--lg" disabled>지금은 살 수 없어요</button>}
            </div>
            <p style={{ fontSize: 'var(--lefa-text-sm)' }}><Link href={`/creations/${creation.slug}/prepare`}>부품을 따로 모으고 싶다면 → 부품 준비하기</Link></p>
          </Panel>
          <Panel>
            <h2>판매·배송·문의</h2>
            <dl className="price-rows">
              <dt>판매 주체</dt><dd>{SELLER_OF_RECORD_LABEL[k.partner.sellerOfRecord]} — {k.partner.sellerOfRecord === 'lefa' ? 'LEFA' : `${k.partner.displayName} · ${k.partner.legalName}${k.partner.businessNumber ? ` (${k.partner.businessNumber})` : ''}`}</dd>
              <dt>고객 지원</dt><dd>{SUPPORT_SCOPE_LABEL[k.partner.supportScope]} · {k.partner.supportContact}</dd>
              <dt>반품·누락</dt><dd className="plain-text">{k.returnPolicy}</dd>
            </dl>
          </Panel>
        </div>
      </div>
    </>
  );
}
