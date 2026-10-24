import { Link } from '@/components/Link';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Button, Field, Input, Panel, StatusBadge, Tabs, Textarea, UploadWidget } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import { fmtBytes } from '@/lib/build';
import type { BomRow, ReleaseDetail, StepGraphStatus } from '@/lib/types';
import { AlternativesEditor } from './AlternativesEditor';
import { BomTable } from './BomTable';
import { ModelLauncher } from './ModelLauncher';
import { ModelStats } from './ModelStats';
import { ReadinessList } from './ReadinessList';
import './build.css';

interface ImportPreview {
  source: 'csv' | 'model';
  rows: BomRow[];
  errors: Array<{ line?: number; code: string; message: string }>;
  unknown: Array<{ partId: string; colorId: number }>;
  diff: { added: unknown[]; removed: unknown[]; changed: Array<{ partId: string; colorId: number; from: number; to: number }>; identical: boolean };
  applied: boolean;
}
interface EditRow { key: number; partId: string; colorId: string; quantity: string; optional: boolean; notes: string }

let rowKey = 0;
const toEdit = (r: BomRow): EditRow => ({ key: ++rowKey, partId: r.partId, colorId: String(r.colorId), quantity: String(r.quantity), optional: r.optional, notes: r.notes });

/** Client mirror of the server rules (BLD-04); the server re-validates everything. */
function rowProblems(rows: EditRow[]): Map<number, string> {
  const out = new Map<number, string>();
  const seen = new Set<string>();
  for (const r of rows) {
    const q = Number(r.quantity);
    if (!r.partId.trim()) out.set(r.key, '부품 번호를 입력해 주세요.');
    else if (!/^-?\d+$/.test(r.colorId.trim())) out.set(r.key, '색상 번호는 정수예요.');
    else if (!Number.isInteger(q) || q <= 0) out.set(r.key, '수량은 1 이상의 정수예요.');
    else {
      const k = `${r.partId.trim().toLowerCase()}|${Number(r.colorId)}|${r.optional}`;
      if (seen.has(k)) out.set(r.key, '같은 부품·색 행이 이미 있어요.');
      seen.add(k);
    }
  }
  return out;
}

function DiffLine({ diff }: { diff: ImportPreview['diff'] }) {
  if (diff.identical) return <p className="lefa-muted" style={{ margin: 0 }}>현재 부품표와 수량이 같아요.</p>;
  return (
    <p style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
      현재 부품표 대비: 추가 {diff.added.length}종 · 제외 {diff.removed.length}종 · 수량 변경 {diff.changed.length}건
    </p>
  );
}

export function ReleaseEditor({ initial, creationId }: { initial: ReleaseDetail; creationId: string }) {
  const [rel, setRel] = useState(initial);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const id = rel.release.id;
  const editable = rel.viewer.canEdit;

  const reload = useCallback(async () => setRel(await apiFetch<ReleaseDetail>(`/releases/${id}`)), [id]);
  const run = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      await reload();
      if (ok) setMsg({ tone: 'success', text: ok });
    } catch (e) {
      setMsg({ tone: 'danger', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }, [reload]);

  // ---------------------------------------------------------------- BOM import / edit
  const [bomMode, setBomMode] = useState<'current' | 'model' | 'csv' | 'manual'>('current');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [csv, setCsv] = useState('');
  const [rows, setRows] = useState<EditRow[]>(() => initial.bom.rows.map(toEdit));
  const problems = useMemo(() => rowProblems(rows), [rows]);

  async function previewImport(source: 'csv' | 'model') {
    setBusy(true);
    setMsg(null);
    setPreview(null);
    try {
      setPreview(await apiFetch<ImportPreview>(`/releases/${id}/bom/import`, { body: { source, ...(source === 'csv' && { csv }) } }));
    } catch (e) {
      setMsg({ tone: 'danger', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }
  const applyImport = () => preview && run(async () => {
    await apiFetch(`/releases/${id}/bom/import`, { body: { source: preview.source, ...(preview.source === 'csv' && { csv }), apply: true } });
    setPreview(null);
    setBomMode('current');
  }, '부품표를 적용했어요. 검사를 다시 실행해 주세요.');
  const saveManual = () => run(async () => {
    await apiFetch(`/releases/${id}/bom`, {
      method: 'PUT',
      body: { rows: rows.map((r) => ({ partId: r.partId.trim(), colorId: Number(r.colorId), quantity: Number(r.quantity), optional: r.optional, notes: r.notes })) },
    });
    setBomMode('current');
  }, '부품표를 저장했어요.');
  const setRow = (key: number, patch: Partial<EditRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  // ---------------------------------------------------------------- readiness / submit
  const validate = () => run(() => apiFetch(`/releases/${id}/validate`, { body: {} }), '검사를 다시 실행했어요.');
  const submit = () => run(() => apiFetch(`/releases/${id}/submit-review`, { body: {} }), '검토를 요청했어요. 운영 검토 후 공개됩니다.');
  const [evidenceNote, setEvidenceNote] = useState('');

  const rightsCheck = rel.readiness.find((c) => c.kind === 'rights_scope');
  const accuracy = rel.readiness.find((c) => c.kind === 'bom_accuracy');
  const accuracyDiff = accuracy?.state === 'fail' ? (accuracy.details as ImportPreview['diff'] | undefined) : undefined;

  return (
    <div>
      <div className="page-head">
        <div>
          <p className="lefa-muted" style={{ margin: 0 }}><Link href={`/studio/${creationId}`}>← {rel.creation.title}</Link></p>
          <h1 style={{ margin: 0 }}>릴리즈 v{rel.release.version}</h1>
        </div>
        <div className="lefa-row">
          <StatusBadge status={rel.release.status} />
          {rel.release.status === 'published' && <Link className="lefa-btn lefa-btn--ghost lefa-btn--sm" href={`/creations/${rel.creation.slug}?tab=instructions`}>공개 페이지</Link>}
        </div>
      </div>

      {!editable && (
        <div className="bld-readonly-banner">
          <Alert tone="info">제출 후에는 수정할 수 없어요. 새 버전을 만들어 주세요. (<Link href={`/studio/${creationId}`}>릴리즈 목록</Link>)</Alert>
        </div>
      )}
      {msg && <div style={{ marginBottom: 'var(--lefa-space-4)' }}><Alert tone={msg.tone}>{msg.text}</Alert></div>}

      <div className="bld-editor-grid">
        {/* (a) instructions */}
        <Panel>
          <section className="bld-section" style={{ marginBottom: 0 }} aria-labelledby="ed-instr">
            <h2 id="ed-instr">설명서</h2>
            <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>PDF 또는 단계별 이미지. 열리지 않거나 페이지가 손상된 PDF는 올릴 수 없어요.</p>
            {rel.instructions.length > 0 ? (
              <ul className="list">
                {rel.instructions.map((f, i) => (
                  <li key={f.id} className="list-item">
                    <span>{i + 1}. {f.filename} <span className="lefa-muted">· {f.format === 'pdf' ? `PDF ${f.pageCount}쪽` : '이미지'} · {fmtBytes(f.byteSize)}</span></span>
                    <span className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
                      {f.fileUrl && <a className="lefa-btn lefa-btn--ghost lefa-btn--sm" href={f.fileUrl} download>받기</a>}
                      {editable && <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => apiFetch(`/releases/${id}/assets/${f.id}`, { method: 'DELETE' }))}>빼기</Button>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="lefa-muted" style={{ margin: 0 }}>아직 설명서가 없어요.</p>}
            {editable && (
              <UploadWidget purpose="instructions" label="설명서 파일 선택"
                onUploaded={(a) => run(() => apiFetch(`/releases/${id}/assets`, { body: { assetId: a.id, kind: 'instructions' } }), `${a.filename}을(를) 추가했어요.`)} />
            )}
          </section>
        </Panel>

        {/* (b) model */}
        <Panel>
          <section className="bld-section" style={{ marginBottom: 0 }} aria-labelledby="ed-model">
            <h2 id="ed-model">모델 (선택)</h2>
            <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
              LDraw(.ldr/.mpd)는 서버에서 부품을 자동 추출하고 3D로 보여 줘요. BrickLink Studio(.io)는 보관만 해요.
            </p>
            {rel.model ? (
              <>
                <ModelStats model={rel.model} />
                {rel.model.parseError && <Alert tone="warning">{rel.model.parseError}</Alert>}
                {!!rel.model.stats.missingLibraryFiles?.length && (
                  <Alert tone="warning">라이브러리에서 찾지 못한 파일 {rel.model.stats.missingLibraryFiles.length}개: {rel.model.stats.missingLibraryFiles.slice(0, 5).join(', ')} — 3D에서 빠져 보일 수 있어요.</Alert>
                )}
                {rel.model.viewer && <ModelLauncher url={rel.model.viewer} />}
                {editable && <div><Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => apiFetch(`/releases/${id}/assets/${rel.model!.id}`, { method: 'DELETE' }))}>모델 빼기</Button></div>}
              </>
            ) : <p className="lefa-muted" style={{ margin: 0 }}>모델이 없으면 부품표 일치 검사는 ‘미확인’으로 남아요.</p>}
            {rel.stepGraph && <StepGraphState status={rel.stepGraph} />}
            {editable && (
              <UploadWidget purpose="model" label={rel.model ? '모델 교체' : '모델 파일 선택'}
                onUploaded={(a) => run(() => apiFetch(`/releases/${id}/assets`, { body: { assetId: a.id, kind: 'model' } }), '모델을 올리고 분석했어요.')} />
            )}
          </section>
        </Panel>

        {/* (c) BOM */}
        <Panel>
          <section className="bld-section" style={{ marginBottom: 0 }} aria-labelledby="ed-bom">
            <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
              <h2 id="ed-bom">부품표</h2>
              <a className="lefa-btn lefa-btn--ghost lefa-btn--sm" href={`/api/v1/releases/${id}/bom?format=csv`} download>CSV 내보내기</a>
            </div>
            {editable ? (
              <Tabs label="부품표 입력 방법" active={bomMode} onChange={(m) => { setBomMode(m as typeof bomMode); setPreview(null); if (m === 'manual') setRows(rel.bom.rows.map(toEdit)); }}
                items={[{ id: 'current', label: '현재 부품표' }, { id: 'model', label: '모델에서 추출' }, { id: 'csv', label: 'CSV 가져오기' }, { id: 'manual', label: '직접 편집' }]}>
                {bomMode === 'current' && (rel.bom.rows.length ? <BomTable rows={rel.bom.rows} /> : <p className="lefa-muted">부품표가 비어 있어요. 다른 탭에서 추가해 주세요.</p>)}
                {bomMode === 'model' && (
                  <div className="lefa-stack">
                    <p className="lefa-muted" style={{ margin: 0 }}>{rel.model?.parseState === 'parsed' ? '같은 릴리즈의 모델에서 부품·색·수량을 뽑아요. 적용 전에 미리 확인해요.' : '분석된 LDraw 모델이 있어야 해요.'}</p>
                    <div><Button variant="secondary" disabled={busy || rel.model?.parseState !== 'parsed'} onClick={() => previewImport('model')}>미리보기</Button></div>
                  </div>
                )}
                {bomMode === 'csv' && (
                  <div className="lefa-stack">
                    <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>머리행: <code>part_id,color_id,quantity,optional,notes</code> (LDraw 부품·색 번호). 내보낸 CSV를 그대로 다시 가져올 수 있어요.</p>
                    <input type="file" accept=".csv,text/csv" aria-label="CSV 파일 선택" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} />
                    <Field label="CSV 내용">{(fid) => <Textarea id={fid} className="lefa-textarea bld-csv" value={csv} onChange={(e) => setCsv(e.target.value)} />}</Field>
                    <div><Button variant="secondary" disabled={busy || !csv.trim()} onClick={() => previewImport('csv')}>미리보기</Button></div>
                  </div>
                )}
                {bomMode === 'manual' && (
                  <div className="lefa-stack">
                    <div className="lefa-table-wrap">
                      <table className="lefa-table bld-table">
                        <thead><tr><th>부품 번호</th><th>색 번호</th><th className="bld-num">수량</th><th>예비</th><th>메모</th><th><span className="lefa-sr-only">삭제</span></th></tr></thead>
                        <tbody>
                          {rows.map((r) => {
                            const p = problems.get(r.key);
                            return (
                              <tr key={r.key}>
                                <td><input className="bld-row-input" aria-label="부품 번호" value={r.partId} aria-invalid={!!p} onChange={(e) => setRow(r.key, { partId: e.target.value })} />{p && <div className="lefa-field__error">{p}</div>}</td>
                                <td><input className="bld-row-input" aria-label="색 번호" inputMode="numeric" value={r.colorId} onChange={(e) => setRow(r.key, { colorId: e.target.value })} /></td>
                                <td><input className="bld-row-input" aria-label="수량" inputMode="numeric" value={r.quantity} onChange={(e) => setRow(r.key, { quantity: e.target.value })} /></td>
                                <td><input type="checkbox" aria-label="예비/선택 부품" checked={r.optional} onChange={(e) => setRow(r.key, { optional: e.target.checked })} /></td>
                                <td><input className="bld-row-input" aria-label="메모" value={r.notes} maxLength={300} onChange={(e) => setRow(r.key, { notes: e.target.value })} /></td>
                                <td><Button size="sm" variant="ghost" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>삭제</Button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="lefa-row">
                      <Button size="sm" variant="secondary" onClick={() => setRows((rs) => [...rs, { key: ++rowKey, partId: '', colorId: '', quantity: '1', optional: false, notes: '' }])}>행 추가</Button>
                      <Button size="sm" disabled={busy || problems.size > 0} onClick={saveManual}>저장</Button>
                      {problems.size > 0 && <span className="lefa-field__error">고칠 행 {problems.size}개</span>}
                    </div>
                  </div>
                )}
                {preview && (
                  <div className="lefa-stack" style={{ marginTop: 'var(--lefa-space-4)' }} aria-live="polite">
                    <h3 style={{ margin: 0 }}>미리보기 · {preview.source === 'model' ? '모델 추출' : 'CSV'}</h3>
                    <DiffLine diff={preview.diff} />
                    {preview.errors.length > 0 && (
                      <ul className="bld-errors" aria-label="오류">
                        {preview.errors.map((er, i) => <li key={i}>{er.line ? `${er.line}행: ` : ''}{er.message}</li>)}
                      </ul>
                    )}
                    {preview.rows.length > 0 && <BomTable rows={preview.rows} />}
                    <div className="lefa-row">
                      <Button disabled={busy || preview.errors.length > 0 || !preview.rows.length} onClick={applyImport}>이 부품표로 적용</Button>
                      <Button variant="ghost" onClick={() => setPreview(null)}>취소</Button>
                    </div>
                  </div>
                )}
              </Tabs>
            ) : (
              rel.bom.rows.length ? <BomTable rows={rel.bom.rows} /> : <p className="lefa-muted">부품표가 비어 있어요.</p>
            )}
          </section>
        </Panel>

        <Panel>
          <section className="bld-section" style={{ marginBottom: 0 }} aria-labelledby="ed-alt">
            <h2 id="ed-alt">대체 부품 (선택)</h2>
            <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
              구하기 어려운 부품 대신 써도 되는 부품을 알려 주세요. 이용자가 ‘대체 부품 허용’을 고른 경우에만 부품 준비에 반영돼요.
            </p>
            <AlternativesEditor releaseId={id} editable={editable} bom={rel.bom.rows} />
          </section>
        </Panel>

        {/* (d) readiness + (e) rights + (f) submit */}
        <Panel>
          <section className="bld-section" style={{ marginBottom: 0 }} aria-labelledby="ed-ready">
            <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
              <h2 id="ed-ready">항목별 검사</h2>
              <Button size="sm" variant="secondary" disabled={busy} onClick={validate}>검사 실행</Button>
            </div>
            {rel.readiness.length ? <ReadinessList checks={rel.readiness} showNotes /> : <p className="lefa-muted" style={{ margin: 0 }}>아직 검사를 실행하지 않았어요. 실행 전까지 모든 항목은 미확인이에요.</p>}
            {accuracyDiff && (
              <div className="lefa-table-wrap">
                <table className="lefa-table bld-table">
                  <caption style={{ textAlign: 'left', fontWeight: 600 }}>모델과 부품표 차이</caption>
                  <thead><tr><th>부품</th><th>색</th><th className="bld-num">모델</th><th className="bld-num">부품표</th></tr></thead>
                  <tbody>
                    {accuracyDiff.changed.map((c) => <tr key={`c${c.partId}${c.colorId}`}><td>{c.partId}</td><td>{c.colorId}</td><td className="bld-num">{c.from}</td><td className="bld-num">{c.to}</td></tr>)}
                    {(accuracyDiff.added as Array<{ partId: string; colorId: number; quantity: number }>).map((c) => <tr key={`a${c.partId}${c.colorId}`}><td>{c.partId}</td><td>{c.colorId}</td><td className="bld-num">0</td><td className="bld-num">{c.quantity}</td></tr>)}
                    {(accuracyDiff.removed as Array<{ partId: string; colorId: number; quantity: number }>).map((c) => <tr key={`r${c.partId}${c.colorId}`}><td>{c.partId}</td><td>{c.colorId}</td><td className="bld-num">{c.quantity}</td><td className="bld-num">0</td></tr>)}
                  </tbody>
                </table>
              </div>
            )}
            {rightsCheck && rightsCheck.state !== 'approved' && (
              <Alert tone="warning">
                설명서를 공개하려면 ‘설명서 배포’ 범위가 승인된 권리 기록이 필요해요. <Link href={`/studio/${creationId}#rights`}>권리 정보 관리</Link>
              </Alert>
            )}

            <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
              <h3 style={{ margin: 0 }}>실물 조립 증빙</h3>
              <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>완성 사진을 올리면 ‘창작자 자기신고’로 표시되고, 운영 검토가 끝나면 ‘운영 검토 완료’로 바뀌어요.</p>
              <Field label="메모 (선택)">{(fid) => <Input id={fid} value={evidenceNote} onChange={(e) => setEvidenceNote(e.target.value)} maxLength={2000} />}</Field>
              <UploadWidget purpose="build_evidence" label="완성 사진 선택"
                onUploaded={(a) => run(() => apiFetch(`/releases/${id}/physical-evidence`, { body: { assetId: a.id, notes: evidenceNote } }), '실물 조립 증빙을 제출했어요.')} />
            </div>

            {editable && (
              <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)', borderTop: '1px solid var(--lefa-border)', paddingTop: 'var(--lefa-space-4)' }}>
                <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
                  검토 요청에는 설명서·부품표·파일 무결성 통과가 필요해요. 요청 후에는 이 버전을 고칠 수 없어요.
                </p>
                <div><Button disabled={busy} onClick={submit}>검토 요청</Button></div>
              </div>
            )}
          </section>
        </Panel>
      </div>
    </div>
  );
}


/** Step graph verdict (S7): only a graph that matches this release's model step for step becomes 3D steps. */
function StepGraphState({ status }: { status: StepGraphStatus }) {
  return status.state === 'valid' ? (
    <Alert tone="success">
      Litor 단계 데이터 확인됨 · {status.stepCount}단계. 공개되면 조립 모드에서 ‘3D로 조립하기’를 쓸 수 있어요.
      {status.warnings.map((w, i) => <div key={i} style={{ fontSize: 'var(--lefa-text-sm)' }}>⚠ {w.message} <span className="lefa-muted">({w.limit})</span></div>)}
    </Alert>
  ) : (
    <Alert tone="warning">
      Litor 단계 데이터가 이 모델과 맞지 않아 3D 단계 없이 설명서로만 조립해요. Litor에서 고친 뒤 다시 보내 주세요.
      <ul style={{ margin: 'var(--lefa-space-1) 0 0', paddingLeft: 'var(--lefa-space-4)' }}>
        {(status.errors ?? []).slice(0, 6).map((e, i) => <li key={i} style={{ fontSize: 'var(--lefa-text-sm)' }}>{e.message}</li>)}
      </ul>
    </Alert>
  );
}
