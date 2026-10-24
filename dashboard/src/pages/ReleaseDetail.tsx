import { Alert, Badge, Button, Field, Panel, Select, StatusBadge, Textarea } from '@lefa/ui';
import { type FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errorText, fmtDate, FRONTEND_URL } from '../api';
import { READINESS_LABEL, READINESS_OPTIONS, READINESS_SOURCE, READINESS_STATE } from '../labels';
import { ReviewAction, type ActionOption } from '../ReviewAction';
import { useLoad } from '../useLoad';

interface Check {
  kind: string; state: string; notes: string; details: Record<string, unknown>; source: string;
  reviewed: boolean; checkedAt: string; evidenceAssetId: string | null;
}
interface BomRow {
  partId: string; colorId: number; quantity: number; optional: boolean; notes: string;
  partName: string | null; colorName: string | null; colorRgb: string | null; known: { part: boolean; color: boolean };
}
interface Diff {
  from: string; to: string;
  bom: { added: Array<{ partId: string; colorId: number; quantity: number }>; removed: Array<{ partId: string; colorId: number; quantity: number }>; changed: Array<{ partId: string; colorId: number; from: number; to: number }>; identical: boolean };
  instructions: { changed: boolean; pagesBefore: number; pagesAfter: number };
  model: { changed: boolean; before: boolean; after: boolean };
}
interface Detail {
  release: { id: string; version: string; status: string; changelog: string; createdAt: string; publishedAt: string | null };
  creation: { id: string; slug: string; title: string };
  permissions: { downloadInstructions: boolean; view3d: boolean };
  instructions: Array<{ id: string; format: string; pageCount: number; filename: string; byteSize: number; fileUrl: string | null }>;
  model: null | { format: string; filename: string; parseState: string; parseError: string | null; stats: Record<string, any>; viewer: string | null };
  bom: { rows: BomRow[]; summary: { lines: number; required: number; optional: number; unknown: number } };
  readiness: Check[];
  previousReleaseId: string | null;
  diff: Diff | null;
}

const ORDER = ['file_integrity', 'bom_accuracy', 'instructions_consistency', 'physical_build', 'rights_scope', 'purchase_availability'];
const PARSE: Record<string, [string, 'success' | 'danger' | 'warning' | 'neutral']> = {
  parsed: ['분석 완료', 'success'], failed: ['분석 실패', 'danger'], unsupported: ['자동 분석 미지원', 'warning'], pending: ['대기', 'neutral'],
};
const ACTIONS: Record<string, ActionOption[]> = {
  in_review: [{ value: 'published', label: '게시 승인', variant: 'primary' }, { value: 'draft', label: '반려 (초안으로)', destructive: true }],
  published: [{ value: 'paused', label: '일시 중지', destructive: true }, { value: 'removed', label: '삭제', destructive: true }],
  paused: [{ value: 'published', label: '재게시', variant: 'primary' }, { value: 'removed', label: '삭제', destructive: true }],
};
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1)} MB`;

function StateBadge({ state }: { state: string }) {
  const [label, tone] = READINESS_STATE[state] ?? [state, 'neutral' as const];
  return <Badge tone={tone}>{label}</Badge>;
}

function EvidenceImage({ assetId }: { assetId: string }) {
  const { data, error } = useLoad(() => api<{ downloadUrl: string | null; filename: string }>(`/assets/${assetId}`), [assetId]);
  if (error) return <p className="lefa-muted">증빙 파일을 불러오지 못했습니다: {error}</p>;
  if (!data?.downloadUrl) return null;
  return (
    <a href={data.downloadUrl} target="_blank" rel="noopener noreferrer">
      <img src={data.downloadUrl} alt={`실물 조립 증빙: ${data.filename}`} className="ops-evidence" />
    </a>
  );
}

function VerdictForm({ releaseId, check, onSaved }: { releaseId: string; check: Check; onSaved: () => Promise<void> }) {
  const options = READINESS_OPTIONS[check.kind]!;
  const [state, setState] = useState(check.state);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!notes.trim()) { setError('검토 근거를 입력해 주세요.'); return; }
    setBusy(true); setError(null);
    try {
      await api(`/admin/releases/${releaseId}/readiness/${check.kind}`, { method: 'PATCH', body: { state, notes: notes.trim() } });
      setNotes('');
      await onSaved();
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <form className="lefa-stack ops-verdict" onSubmit={submit}>
      <div className="ops-filter">
        <Field label="운영 판정">
          {(id) => (
            <Select id={id} value={state} onChange={(e) => setState(e.target.value)}>
              {options.map((o) => <option key={o} value={o}>{READINESS_STATE[o]?.[0] ?? o}</option>)}
            </Select>
          )}
        </Field>
      </div>
      <Field label="검토 근거" hint="예: 1~12단계 설명서와 모델 단계 수동 대조 / 실물 사진과 부품표 대조">
        {(id, d) => <Textarea id={id} aria-describedby={d} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />}
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      <div><Button type="submit" size="sm" variant="secondary" disabled={busy}>{busy ? '저장 중…' : '판정 저장'}</Button></div>
    </form>
  );
}

export function ReleaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useLoad(() => api<Detail>(`/releases/${id}`), [id]);
  const [onlyUnknown, setOnlyUnknown] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [revalidateError, setRevalidateError] = useState<string | null>(null);

  if (error) return <><p><Link to="/releases">← 릴리즈 검토</Link></p><Alert tone="danger">{error}</Alert></>;
  if (loading && !data) return <p className="lefa-muted">불러오는 중…</p>;
  if (!data) return null;
  const { release: r, creation, model, bom, diff } = data;
  const checks = [...data.readiness].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const rights = checks.find((c) => c.kind === 'rights_scope');
  const rows = onlyUnknown ? bom.rows.filter((x) => !x.known.part || !x.known.color) : bom.rows;
  const extent = model?.stats?.extentLdu as [number, number, number] | null | undefined;

  async function revalidate() {
    setRevalidating(true); setRevalidateError(null);
    try { await api(`/releases/${id}/validate`, { method: 'POST', body: {} }); await reload(); }
    catch (e) { setRevalidateError(errorText(e)); } finally { setRevalidating(false); }
  }

  return (
    <>
      <p><Link to="/releases">← 릴리즈 검토</Link></p>
      <div className="ops-head">
        <h1>
          <a href={`${FRONTEND_URL}/creations/${creation.slug}`} target="_blank" rel="noopener noreferrer">{creation.title}</a> v{r.version}
        </h1>
        <div className="lefa-row">
          <StatusBadge status={r.status} />
          {rights && <span className="lefa-row" style={{ gap: 4 }}><span className="lefa-muted">설명서 배포 권리</span><StateBadge state={rights.state} /></span>}
        </div>
      </div>

      <div className="ops-cols">
        <div className="lefa-stack">
          <Panel>
            <div className="ops-head">
              <h2 style={{ margin: 0 }}>Build Ready 검사</h2>
              <Button size="sm" variant="secondary" disabled={revalidating} onClick={() => void revalidate()}>{revalidating ? '검사 중…' : '시스템 검사 다시 실행'}</Button>
            </div>
            <p className="lefa-muted">각 항목은 독립된 결과입니다. 하나의 ‘인증’ 배지로 합치지 않으며, 증빙 없이 자동 통과하지 않습니다.</p>
            {revalidateError && <Alert tone="danger">{revalidateError}</Alert>}
            {checks.length === 0 && <p className="lefa-muted">아직 검사 결과가 없습니다. ‘시스템 검사 다시 실행’을 눌러 주세요.</p>}
            <ul className="ops-checks">
              {checks.map((c) => (
                <li key={c.kind}>
                  <div className="ops-check__head">
                    <strong>{READINESS_LABEL[c.kind] ?? c.kind}</strong>
                    <StateBadge state={c.state} />
                    <Badge tone={c.source === 'staff' ? 'info' : 'neutral'}>{READINESS_SOURCE[c.source] ?? c.source}{c.reviewed ? ' · 검토 완료' : ''}</Badge>
                  </div>
                  {c.notes && <p className="ops-pre">{c.notes}</p>}
                  <p className="lefa-muted ops-small">확인 {fmtDate(c.checkedAt)}</p>
                  {c.kind === 'bom_accuracy' && c.state === 'fail' && (
                    <details><summary className="lefa-muted">차이 보기</summary><pre className="ops-json">{JSON.stringify(c.details, null, 2)}</pre></details>
                  )}
                  {c.kind === 'physical_build' && c.evidenceAssetId && <EvidenceImage assetId={c.evidenceAssetId} />}
                  {READINESS_OPTIONS[c.kind] && <VerdictForm releaseId={r.id} check={c} onSaved={reload} />}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel>
            <div className="ops-head">
              <h2 style={{ margin: 0 }}>부품표 (BOM)</h2>
              <label className="lefa-checkbox"><input type="checkbox" checked={onlyUnknown} onChange={(e) => setOnlyUnknown(e.target.checked)} /> 미확인 품번만</label>
            </div>
            <dl className="ops-dl">
              <dt>행</dt><dd>{bom.summary.lines}</dd>
              <dt>필수 수량</dt><dd>{bom.summary.required}</dd>
              <dt>선택(예비)</dt><dd>{bom.summary.optional}</dd>
              <dt>미확인 품번</dt><dd>{bom.summary.unknown > 0 ? <Badge tone="warning">{bom.summary.unknown}행</Badge> : '없음'}</dd>
            </dl>
            <p><a href={`/api/v1/releases/${r.id}/bom?format=csv`}>CSV 내려받기</a></p>
            {rows.length > 0 && (
              <div className="lefa-table-wrap">
                <table className="lefa-table">
                  <thead><tr><th>품번</th><th>이름</th><th>색</th><th>수량</th><th>구분</th></tr></thead>
                  <tbody>
                    {rows.slice(0, 300).map((x) => {
                      const unknown = !x.known.part || !x.known.color;
                      return (
                        <tr key={`${x.partId}-${x.colorId}-${x.optional}`} className={unknown ? 'ops-unknown' : undefined}>
                          <td><code>{x.partId}</code>{!x.known.part && <> <Badge tone="warning">미확인</Badge></>}</td>
                          <td>{x.partName ?? <span className="lefa-muted">카탈로그에 없음</span>}</td>
                          <td>
                            <span className="ops-swatch" style={{ background: x.colorRgb ?? 'transparent' }} aria-hidden />
                            {x.colorName ?? `#${x.colorId}`}{!x.known.color && <> <Badge tone="warning">미확인</Badge></>}
                          </td>
                          <td>{x.quantity}</td>
                          <td>{x.optional ? '선택' : '필수'}{x.notes && <div className="lefa-muted ops-small">{x.notes}</div>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {rows.length > 300 && <p className="lefa-muted">처음 300행만 표시합니다. 전체는 CSV로 확인하세요.</p>}
          </Panel>
        </div>

        <div className="lefa-stack">
          <Panel>
            <h2>결정</h2>
            {ACTIONS[r.status] ? (
              <>
                {r.status === 'in_review' && (
                  <p className="lefa-muted">승인 시 설명서·부품표·무결성·권리 조건을 같은 트랜잭션에서 다시 확인합니다. 하나라도 부족하면 상태가 바뀌지 않습니다.</p>
                )}
                <ReviewAction
                  options={ACTIONS[r.status]!}
                  onSubmit={async (status, note) => {
                    await api(`/admin/reviews/releases/${r.id}`, { method: 'PATCH', body: { status, note } });
                    await reload();
                  }}
                />
              </>
            ) : <p className="lefa-muted">이 상태에서는 운영 결정이 없습니다.</p>}
          </Panel>

          <Panel>
            <h2>릴리즈</h2>
            <dl className="ops-dl">
              <dt>생성</dt><dd>{fmtDate(r.createdAt)}</dd>
              <dt>게시</dt><dd>{fmtDate(r.publishedAt)}</dd>
              <dt>변경 내역</dt><dd className="ops-pre">{r.changelog || <span className="lefa-muted">(없음)</span>}</dd>
            </dl>
          </Panel>

          <Panel>
            <h2>설명서</h2>
            {data.instructions.length === 0 ? <p className="lefa-muted">첨부된 설명서가 없습니다.</p> : (
              <ul className="ops-files">
                {data.instructions.map((f) => (
                  <li key={f.id}>
                    <div>
                      {f.fileUrl ? <a href={f.fileUrl} target="_blank" rel="noopener noreferrer">{f.filename}</a> : f.filename}
                    </div>
                    <div className="lefa-muted ops-small">{f.format === 'pdf' ? 'PDF' : '이미지'} · {f.pageCount}쪽 · {mb(f.byteSize)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel>
            <h2>모델</h2>
            {!model ? <p className="lefa-muted">모델 파일 없음 — 3D 미리보기 없이 설명서 이미지/PDF만 제공됩니다.</p> : (
              <dl className="ops-dl">
                <dt>파일</dt><dd>{model.filename} ({model.format})</dd>
                <dt>분석</dt><dd><Badge tone={PARSE[model.parseState]?.[1] ?? 'neutral'}>{PARSE[model.parseState]?.[0] ?? model.parseState}</Badge></dd>
                {model.parseError && <><dt>오류</dt><dd>{model.parseError}</dd></>}
                {model.stats?.totalParts !== undefined && <><dt>부품</dt><dd>{model.stats.totalParts}개 · {model.stats.uniqueParts}종</dd></>}
                {model.stats?.steps !== undefined && <><dt>모델 단계</dt><dd>{model.stats.steps}</dd></>}
                {extent && <><dt>크기 추정</dt><dd>{extent.map((v) => `${Math.round(v * 0.4)}`).join(' × ')} mm <span className="lefa-muted ops-small">(부품 원점 기준, 실제보다 작을 수 있음)</span></dd></>}
                {Array.isArray(model.stats?.missingLibraryFiles) && model.stats.missingLibraryFiles.length > 0 && (
                  <><dt>누락 라이브러리</dt><dd>{model.stats.missingLibraryFiles.join(', ')}</dd></>
                )}
                <dt>3D</dt><dd>{model.viewer ? '패킹 완료 (뷰어 사용 가능)' : '없음'}</dd>
              </dl>
            )}
          </Panel>

          <Panel>
            <h2>이전 배포 대비 변경</h2>
            {!data.previousReleaseId ? <p className="lefa-muted">첫 배포 릴리즈입니다.</p> : !diff ? (
              <p className="lefa-muted">비교 결과는 게시 승인 시 기록됩니다.</p>
            ) : (
              <div className="lefa-stack">
                <p>v{diff.from} → v{diff.to}</p>
                <dl className="ops-dl">
                  <dt>부품표</dt>
                  <dd>{diff.bom.identical ? '동일' : `추가 ${diff.bom.added.length} · 삭제 ${diff.bom.removed.length} · 수량 변경 ${diff.bom.changed.length}`}</dd>
                  <dt>설명서</dt><dd>{diff.instructions.changed ? `변경 (${diff.instructions.pagesBefore}쪽 → ${diff.instructions.pagesAfter}쪽)` : '동일'}</dd>
                  <dt>모델</dt><dd>{diff.model.changed ? '변경' : '동일'}</dd>
                </dl>
                {!diff.bom.identical && (
                  <details><summary className="lefa-muted">부품 변경 상세</summary><pre className="ops-json">{JSON.stringify(diff.bom, null, 2)}</pre></details>
                )}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
