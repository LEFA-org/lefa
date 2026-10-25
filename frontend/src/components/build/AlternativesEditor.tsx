import { Alert, Badge, Button } from '@lefa/ui';
import { useEffect, useState } from 'react';
import { apiFetch, errorText } from '@/lib/client';
import { ALT_KIND_LABEL } from '@/lib/parts';
import type { BomRow, PartAlternative } from '@/lib/types';
import './build.css';

type Row = PartAlternative & { key: number };
let k = 0;

/**
 * Creator-listed substitutes (PRT-09), frozen with the release. Users only get them when they opt in;
 * different-part or structural substitutes need the creator's explicit approval.
 */
export function AlternativesEditor({ releaseId, editable, bom }: { releaseId: string; editable: boolean; bom: BomRow[] }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => {
    apiFetch<{ items: PartAlternative[] }>(`/releases/${releaseId}/alternatives`)
      .then((r) => setRows(r.items.map((a) => ({ ...a, key: ++k }))))
      .catch((e) => setMsg({ tone: 'danger', text: errorText(e) }));
  }, [releaseId]);
  if (!rows) return msg ? <Alert tone="danger">{msg.text}</Alert> : <p className="lefa-muted">불러오는 중…</p>;
  const sources = bom.filter((b) => !b.optional);
  const patch = (key: number, p: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));

  async function save() {
    setMsg(null);
    try {
      const r = await apiFetch<{ items: PartAlternative[] }>(`/releases/${releaseId}/alternatives`, {
        method: 'PUT', body: { rows: rows!.map(({ key: _k, id: _id, ...a }) => a) },
      });
      setRows(r.items.map((a) => ({ ...a, key: ++k })));
      setMsg({ tone: 'success', text: '대체 부품을 저장했어요.' });
    } catch (e) { setMsg({ tone: 'danger', text: errorText(e) }); }
  }

  if (!editable) {
    return rows.length === 0 ? <p className="lefa-muted" style={{ margin: 0 }}>등록한 대체 부품이 없어요.</p> : (
      <ul className="bld-diff">
        {rows.map((r) => (
          <li key={r.key}>{r.fromPartId}/{r.fromColorId} → {r.toPartId}/{r.toColorId} · {ALT_KIND_LABEL[r.kind]}{r.structural && ' · 구조 부품'}{r.creatorApproved ? ' · 승인' : ' · 후보'}{r.notes && ` — ${r.notes}`}</li>
        ))}
      </ul>
    );
  }
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {rows.length > 0 && (
        <div className="lefa-table-wrap">
          <table className="lefa-table bld-table">
            <thead><tr><th scope="col">원래 부품</th><th scope="col">대체 부품 (번호 / 색)</th><th scope="col">종류</th><th scope="col">구조</th><th scope="col">승인</th><th scope="col">메모</th><th scope="col"><span className="lefa-sr-only">작업</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td>
                    <select className="bld-row-input" aria-label="원래 부품" value={`${r.fromPartId}|${r.fromColorId}`}
                      onChange={(e) => { const [p, c] = e.target.value.split('|'); patch(r.key, { fromPartId: p!, fromColorId: Number(c) }); }}>
                      {sources.map((b) => <option key={`${b.partId}|${b.colorId}`} value={`${b.partId}|${b.colorId}`}>{b.partId} · {b.colorName ?? `색 ${b.colorId}`}</option>)}
                    </select>
                  </td>
                  <td>
                    <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)', flexWrap: 'nowrap' }}>
                      <input className="bld-row-input" aria-label="대체 부품 번호" value={r.toPartId} onChange={(e) => patch(r.key, { toPartId: e.target.value.trim().toLowerCase() })} />
                      <input className="bld-row-input" aria-label="대체 색상 번호" inputMode="numeric" value={r.toColorId} onChange={(e) => patch(r.key, { toColorId: Number(e.target.value) || 0 })} style={{ maxWidth: 72 }} />
                    </div>
                  </td>
                  <td>
                    <select className="bld-row-input" aria-label="종류" value={r.kind} onChange={(e) => patch(r.key, { kind: e.target.value as Row['kind'] })}>
                      {Object.entries(ALT_KIND_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </td>
                  <td><input type="checkbox" aria-label="구조를 받치는 부품" checked={r.structural} onChange={(e) => patch(r.key, { structural: e.target.checked })} /></td>
                  <td><input type="checkbox" aria-label="창작자 승인" checked={r.creatorApproved} onChange={(e) => patch(r.key, { creatorApproved: e.target.checked })} /></td>
                  <td><input className="bld-row-input" aria-label="메모" maxLength={300} value={r.notes} onChange={(e) => patch(r.key, { notes: e.target.value })} /></td>
                  <td><Button size="sm" variant="ghost" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>빼기</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>
        <Badge>승인</Badge> 실제로 조립해 보고 결과가 같다고 확인한 대체예요. 승인하지 않은 ‘같은 몰드’ 대체만 이용자 선택으로 적용되고, 다른 부품·구조 부품은 승인한 것만 적용돼요.
      </p>
      <div className="lefa-row">
        <Button size="sm" variant="secondary" disabled={!sources.length}
          onClick={() => setRows([...rows, { key: ++k, fromPartId: sources[0]!.partId, fromColorId: sources[0]!.colorId, toPartId: '', toColorId: sources[0]!.colorId, kind: 'color_variant', structural: false, creatorApproved: false, notes: '' }])}>
          대체 부품 추가
        </Button>
        <Button size="sm" onClick={save} disabled={rows.some((r) => !r.toPartId)}>저장</Button>
        {!sources.length && <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>부품표를 먼저 채워 주세요.</span>}
      </div>
    </div>
  );
}
