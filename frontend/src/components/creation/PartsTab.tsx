import { ButtonLink, EmptyState } from '@lefa/ui';
import { Link } from '@/components/Link';
import { BomTable } from '@/components/build/BomTable';
import { Loading } from '@/components/Loading';
import { useApi } from '@/lib/api';
import type { CreationDetail, ReleaseDetail } from '@/lib/types';
import '@/components/build/build.css';

/** Release-bound parts list with CSV export (BLD-02, BLD-04, BLD-07) and the way into Smart Parts (S3). */
export function PartsTab({ detail }: { detail: CreationDetail }) {
  const { build } = detail;
  const r = useApi<ReleaseDetail>(build.releaseId ? `/releases/${build.releaseId}` : null);
  if (!build.releaseId) {
    return <EmptyState title="부품 정보 준비 중">설명서 릴리즈가 공개되면 필요한 부품을 확인할 수 있어요.</EmptyState>;
  }
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="부품표를 불러오지 못했어요">{r.error.message}</EmptyState>;
  const { bom, release } = r.data;
  if (!bom.rows.length) return <EmptyState title="부품표가 비어 있어요">이 릴리즈에는 아직 부품 목록이 없어요.</EmptyState>;
  return (
    <section className="bld-section" aria-labelledby="parts-title">
      <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
        <h3 id="parts-title">필요한 부품 · v{release.version}</h3>
        <a className="lefa-btn lefa-btn--secondary lefa-btn--sm" href={`/api/v1/releases/${release.id}/bom?format=csv`} download>CSV로 내려받기</a>
      </div>
      <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
        이 목록은 v{release.version} 설명서와 같은 릴리즈에 묶여 있어요. 부품 번호·색상은 LDraw 기준입니다.
      </p>
      <BomTable rows={bom.rows} />
      <div className="lefa-row">
        <ButtonLink as={Link} href={`/creations/${detail.creation.slug}/prepare`}>가진 부품 빼고 부족한 것만 보기</ButtonLink>
        <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>부품 번호를 몰라도 괜찮아요.</span>
      </div>
    </section>
  );
}
