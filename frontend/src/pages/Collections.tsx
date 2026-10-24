import { Alert, Badge, Button, EmptyState, Field, Input, Panel, Select, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { PartCell } from '@/components/parts/PartCell';
import { useApi, useRefresh, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { ALLOCATION_LABEL, CONDITION_LABEL, NAMESPACE_LABEL } from '@/lib/parts';
import type { CollectionDetail, CollectionLine, CollectionSummary, Color } from '@/lib/types';
import { PartsNav } from './Parts';
import '@/components/build/build.css';

/** 내 보유 부품 (PRT-06): private collections, manual edits, CSV import with review, CSV export. */
export function Collections() {
  useTitle('내 컬렉션');
  const { me, ready } = useSession();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const refresh = useRefresh();
  const list = useApi<{ items: CollectionSummary[] }>(me ? '/collections' : null);
  const [error, setError] = useState<string | null>(null);
  const head = <div className="page-head"><h1>내 컬렉션</h1><PartsNav active="collections" /></div>;
  if (!ready) return <Loading />;
  if (!me) return <>{head}<LoginPrompt next="/parts/collections" message="보유 부품은 로그인 후 기록할 수 있어요." /></>;
  if (!list) return <Loading />;
  if (!list.ok) return <>{head}<EmptyState title="불러오지 못했어요">{list.error.message}</EmptyState></>;
  const items = list.data.items;
  const selected = items.find((c) => c.id === sp.get('c')) ?? items[0];

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    try {
      const c = await apiFetch<{ id: string }>('/collections', { body: { name: String(new FormData(form).get('name')) } });
      form.reset();
      refresh();
      navigate(`/parts/collections?c=${c.id}`);
    } catch (err) { setError(errorText(err)); }
  }

  return (
    <>
      {head}
      <p className="lefa-muted" style={{ marginTop: 0 }}>
        가지고 있는 부품을 적어 두면, 작품을 준비할 때 부족한 것만 골라 볼 수 있어요. 컬렉션은 나만 볼 수 있어요.
      </p>
      <div className="lefa-row" style={{ marginBottom: 'var(--lefa-space-4)', alignItems: 'flex-end' }}>
        {items.length > 0 && (
          <nav aria-label="컬렉션" className="chips">
            {items.map((c) => (
              <Link key={c.id} className="chip" href={`/parts/collections?c=${c.id}`} aria-current={c.id === selected?.id}>
                {c.name} <span className="lefa-muted">{c.pieces.toLocaleString('ko-KR')}개</span>
              </Link>
            ))}
          </nav>
        )}
        <form className="lefa-row" onSubmit={create} style={{ alignItems: 'flex-end' }}>
          <Field label="새 컬렉션">{(id) => <Input id={id} name="name" required maxLength={60} placeholder="예: 클래식 벽돌 상자" />}</Field>
          <Button type="submit" variant="secondary" size="sm">만들기</Button>
        </form>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {selected ? <CollectionEditor key={selected.id} id={selected.id} /> : (
        <EmptyState title="아직 컬렉션이 없어요">위에서 컬렉션을 만들고, 부품을 하나씩 적거나 CSV로 가져올 수 있어요.</EmptyState>
      )}
    </>
  );
}

function CollectionEditor({ id }: { id: string }) {
  const refresh = useRefresh();
  const navigate = useNavigate();
  const r = useApi<CollectionDetail>(`/collections/${id}`);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="컬렉션을 불러오지 못했어요">{r.error.message}</EmptyState>;
  const { collection, lines, summary } = r.data;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setMsg(null);
    try { await fn(); if (ok) setMsg({ tone: 'success', text: ok }); refresh(); } catch (err) { setMsg({ tone: 'danger', text: errorText(err) }); }
  };

  return (
    <div className="lefa-stack">
      <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>{collection.name}</h2>
        <div className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
          <a className="lefa-btn lefa-btn--secondary lefa-btn--sm" href={`/api/v1/collections/${id}?format=csv`} download>CSV로 내려받기</a>
          <Button size="sm" variant="ghost" onClick={() => {
            const name = window.prompt('새 이름', collection.name);
            if (name?.trim()) void run(() => apiFetch(`/collections/${id}`, { method: 'PATCH', body: { name: name.trim() } }));
          }}>이름 바꾸기</Button>
          <Button size="sm" variant="danger" onClick={() => {
            if (window.confirm(`‘${collection.name}’ 컬렉션과 기록한 부품 ${summary.pieces}개를 지울까요?`)) {
              void run(async () => { await apiFetch(`/collections/${id}`, { method: 'DELETE' }); navigate('/parts/collections'); });
            }
          }}>지우기</Button>
        </div>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bld-totals">
        <span>부품 <strong>{summary.pieces.toLocaleString('ko-KR')}</strong>개 ({summary.lines}행)</span>
        {summary.unknown > 0 && <span className="bld-tone--warning">카탈로그에 없는 번호 {summary.unknown}행 — 작품 부품표와 정확히 같은 번호일 때만 차감돼요</span>}
      </div>
      <div className="two-col">
        <Panel>
          <h3>부품 더하기</h3>
          <AddLine id={id} onDone={(text) => run(async () => {}, text)} onError={(text) => setMsg({ tone: 'danger', text })} />
        </Panel>
        <Panel>
          <h3>CSV로 가져오기</h3>
          <CsvImport id={id} onApplied={(text) => run(async () => {}, text)} />
        </Panel>
      </div>
      {lines.length === 0 ? <EmptyState title="아직 기록한 부품이 없어요" /> : (
        <div className="lefa-table-wrap">
          <table className="lefa-table bld-table">
            <caption className="lefa-sr-only">{collection.name} 부품 목록</caption>
            <thead><tr><th scope="col">부품</th><th scope="col">상태</th><th scope="col" className="bld-num">수량</th><th scope="col"><span className="lefa-sr-only">작업</span></th></tr></thead>
            <tbody>{lines.map((l) => <LineRow key={l.id} line={l} collectionId={id} run={run} />)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function LineRow({ line: l, collectionId, run }: { line: CollectionLine; collectionId: string; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const [qty, setQty] = useState(String(l.quantity));
  const changed = qty !== String(l.quantity);
  return (
    <tr>
      <td><PartCell partId={l.partId} partName={l.partName} colorId={l.colorId} colorName={l.colorName} colorRgb={l.colorRgb} known={l.known.part && l.known.color} /></td>
      <td style={{ fontSize: 'var(--lefa-text-sm)' }}>{CONDITION_LABEL[l.condition]}{l.allocation !== 'free' && <><br /><span className="lefa-muted">{ALLOCATION_LABEL[l.allocation]}</span></>}</td>
      <td className="bld-num">
        <input className="bld-row-input" type="number" min={1} max={1000000} value={qty} onChange={(e) => setQty(e.target.value)}
          aria-label={`${l.partId} 수량`} style={{ maxWidth: 96, textAlign: 'right' }} />
      </td>
      <td>
        <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)', flexWrap: 'nowrap' }}>
          {changed && <Button size="sm" onClick={() => run(() => apiFetch(`/collections/${collectionId}/lines/${l.id}`, { method: 'PATCH', body: { quantity: Number(qty) } }))}>저장</Button>}
          <Button size="sm" variant="ghost" aria-label={`${l.partId} 빼기`} onClick={() => run(() => apiFetch(`/collections/${collectionId}/lines/${l.id}`, { method: 'DELETE' }))}>빼기</Button>
        </div>
      </td>
    </tr>
  );
}

function AddLine({ id, onDone, onError }: { id: string; onDone: (text: string) => void; onError: (text: string) => void }) {
  const colors = useApi<{ items: Color[] }>('/colors');
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await apiFetch(`/collections/${id}/lines`, {
        body: { partId: String(f.get('partId')).trim(), colorId: Number(f.get('colorId')), quantity: Number(f.get('quantity')), condition: f.get('condition'), allocation: f.get('allocation') },
      });
      (form.elements.namedItem('partId') as HTMLInputElement).value = '';
      onDone('더했어요. 같은 부품·색·상태가 이미 있으면 수량이 합쳐져요.');
    } catch (err) { onError(errorText(err)); }
  }
  return (
    <form className="form" onSubmit={onSubmit}>
      <Field label="부품 번호 (LDraw)" hint="모르면 Parts 검색에서 부품을 찾아 ‘보유 수량에 더하기’를 눌러도 돼요.">
        {(fid, d) => <Input id={fid} aria-describedby={d} name="partId" required maxLength={64} placeholder="예: 3001" autoCapitalize="none" />}
      </Field>
      <Field label="색상">
        {(fid) => <Select id={fid} name="colorId" required>{colors?.ok && colors.data.items.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.id})</option>)}</Select>}
      </Field>
      <div className="lefa-row" style={{ alignItems: 'flex-end' }}>
        <Field label="수량">{(fid) => <Input id={fid} name="quantity" type="number" min={1} defaultValue={1} required style={{ maxWidth: 110 }} />}</Field>
        <Field label="상태">{(fid) => <Select id={fid} name="condition" defaultValue="used">{Object.entries(CONDITION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        <Field label="보관">{(fid) => <Select id={fid} name="allocation" defaultValue="free">{Object.entries(ALLOCATION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
      </div>
      <div><Button type="submit" size="sm">더하기</Button></div>
    </form>
  );
}

interface ImportPreview {
  rows: Array<{ line: number; sourcePartId: string; partId: string; colorId: number; quantity: number; mapping: { namespace: string; confidence: string } | null; known: { part: boolean; color: boolean } }>;
  errors: Array<{ line?: number; message: string }>;
  merged: Array<{ line: number; into: number }>;
  unknown: Array<{ line: number; partId: string; colorId: number; ambiguous: boolean }>;
  mapped: number; pieces: number; applied: boolean;
}

function CsvImport({ id, onApplied }: { id: string; onApplied: (text: string) => void }) {
  const [csv, setCsv] = useState('');
  const [mode, setMode] = useState<'add' | 'replace'>('add');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = async (apply: boolean) => {
    setError(null);
    try {
      const r = await apiFetch<ImportPreview>(`/collections/${id}/import`, { body: { csv, mode, apply } });
      if (apply) { setPreview(null); setCsv(''); onApplied(`${r.pieces.toLocaleString('ko-KR')}개를 가져왔어요.`); } else setPreview(r);
    } catch (err) { setError(errorText(err)); }
  };
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
      <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
        머리행: <code>part_id,color_id,quantity</code> (선택: condition, allocation, notes). 다른 사이트 번호는 확인된 대응표가 있을 때만 바꿔 드려요.
      </p>
      <Field label="CSV 내용">
        {(fid) => <Textarea id={fid} className="lefa-textarea bld-csv" value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); }} />}
      </Field>
      <input type="file" accept=".csv,text/csv" aria-label="CSV 파일 선택" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setCsv(await f.text()); setPreview(null); } }} />
      <Field label="가져오는 방법">
        {(fid) => (
          <Select id={fid} value={mode} onChange={(e) => { setMode(e.target.value as 'add' | 'replace'); setPreview(null); }}>
            <option value="add">지금 수량에 더하기</option>
            <option value="replace">이 컬렉션을 CSV 내용으로 바꾸기</option>
          </Select>
        )}
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      {preview && (
        <Alert tone={preview.errors.length ? 'warning' : 'info'}>
          <strong>{preview.rows.length}행 · {preview.pieces.toLocaleString('ko-KR')}개</strong>를 읽었어요.
          <ul style={{ margin: 'var(--lefa-space-2) 0 0', paddingLeft: 'var(--lefa-space-4)' }}>
            {preview.mapped > 0 && <li>다른 사이트 번호 {preview.mapped}행을 LDraw 번호로 바꿨어요: {preview.rows.filter((r) => r.mapping).slice(0, 5).map((r) => `${r.sourcePartId} → ${r.partId} (${NAMESPACE_LABEL[r.mapping!.namespace] ?? r.mapping!.namespace})`).join(', ')}</li>}
            {preview.merged.length > 0 && <li>중복 {preview.merged.length}행은 수량을 합쳤어요 ({preview.merged.slice(0, 5).map((m) => `${m.line}행→${m.into}행`).join(', ')})</li>}
            {preview.unknown.length > 0 && <li>카탈로그에서 찾지 못한 번호 {preview.unknown.length}행은 적힌 그대로 보관해요: {preview.unknown.slice(0, 5).map((u) => `${u.partId}${u.ambiguous ? '(대응 부품 여러 개)' : ''}`).join(', ')}</li>}
            {preview.errors.map((e, i) => <li key={i} className="bld-tone--danger">{e.line ? `${e.line}행: ` : ''}{e.message}</li>)}
          </ul>
        </Alert>
      )}
      <div className="lefa-row">
        <Button size="sm" variant="secondary" disabled={!csv.trim()} onClick={() => send(false)}>미리 보기</Button>
        <Button size="sm" disabled={!preview || preview.errors.length > 0} onClick={() => send(true)}>
          {mode === 'replace' ? '바꾸기' : '가져오기'}
        </Button>
        {preview && !preview.errors.length && <Badge tone="success">확인 후 적용할 수 있어요</Badge>}
      </div>
    </div>
  );
}
