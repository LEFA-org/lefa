import type { BomRow } from '@/lib/types';
import './build.css';

function Row({ r }: { r: BomRow }) {
  return (
    <tr>
      <td><span className="bld-part-id">{r.partId}</span>{r.partName && <><br /><span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{r.partName}</span></>}</td>
      <td>
        {r.colorRgb && <span className="bld-swatch" style={{ background: r.colorRgb }} aria-hidden />}
        {r.colorName ?? <span className="lefa-muted">색 {r.colorId}</span>}
      </td>
      <td className="bld-num">{r.quantity.toLocaleString('ko-KR')}</td>
      {r.notes ? <td className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{r.notes}</td> : <td />}
    </tr>
  );
}

function Table({ rows, caption }: { rows: BomRow[]; caption: string }) {
  return (
    <div className="lefa-table-wrap">
      <table className="lefa-table bld-table">
        <caption className="lefa-sr-only">{caption}</caption>
        <thead><tr><th scope="col">부품</th><th scope="col">색상</th><th scope="col" className="bld-num">수량</th><th scope="col">메모</th></tr></thead>
        <tbody>{rows.map((r) => <Row key={`${r.partId}-${r.colorId}-${r.optional}`} r={r} />)}</tbody>
      </table>
    </div>
  );
}

/**
 * Release-bound BOM (BLD-02/04): required rows, optional/spare rows, and IDs missing from the
 * catalog listed separately as 미확인 품번 — never guessed.
 */
export function BomTable({ rows }: { rows: BomRow[] }) {
  const unknown = rows.filter((r) => !r.known.part || !r.known.color);
  const known = rows.filter((r) => r.known.part && r.known.color);
  const required = known.filter((r) => !r.optional);
  const optional = known.filter((r) => r.optional);
  const sum = (xs: BomRow[]) => xs.reduce((s, r) => s + r.quantity, 0);
  return (
    <div className="lefa-stack">
      <div className="bld-totals" aria-label="부품 합계">
        <span>필수 <strong>{sum(rows.filter((r) => !r.optional)).toLocaleString('ko-KR')}</strong>개 ({rows.filter((r) => !r.optional).length}행)</span>
        {rows.some((r) => r.optional) && <span>예비/선택 {sum(rows.filter((r) => r.optional)).toLocaleString('ko-KR')}개</span>}
        {unknown.length > 0 && <span className="bld-tone--warning">미확인 품번 {unknown.length}행</span>}
      </div>
      {required.length > 0 && <Table rows={required} caption="필수 부품" />}
      {optional.length > 0 && (
        <section className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
          <h3 style={{ margin: 0 }}>예비 · 선택 부품</h3>
          <Table rows={optional} caption="예비 및 선택 부품" />
        </section>
      )}
      {unknown.length > 0 && (
        <section className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
          <h3 style={{ margin: 0 }}>미확인 품번</h3>
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)', margin: 0 }}>
            부품 카탈로그(LDraw)에서 찾지 못한 번호예요. 창작자가 적은 그대로 보여 주며, 다른 부품으로 추정하지 않습니다.
          </p>
          <Table rows={unknown} caption="미확인 품번" />
        </section>
      )}
    </div>
  );
}
