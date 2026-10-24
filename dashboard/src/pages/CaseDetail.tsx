import { Alert, Badge, Button, Field, Modal, Panel, Select, StatusBadge, Textarea } from '@lefa/ui';
import { type FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errorText, fmtDate, FRONTEND_URL } from '../api';
import { CASE_CLOSING, CASE_DESTRUCTIVE, CASE_EFFECT, CASE_NEXT, CASE_STATUS_LABEL, ESCALATION, OBJECT_TYPE, REASON } from '../labels';
import { useLoad } from '../useLoad';

interface CaseDetail {
  case: Record<string, any>;
  target:
    | { kind?: undefined; title: string; slug: string; lifecycleStatus: string; visibility: string; owner?: { handle: string } }
    | { kind: 'comment'; id: string; body: string; state: string; createdAt: string; authorHandle: string; creationSlug: string; creationTitle: string }
    | null;
  history: Array<{ id: number; action: string; metadata: Record<string, unknown>; createdAt: string; actorHandle: string | null }>;
}

const COMMENT_STATE: Record<string, string> = { visible: '공개', deleted: '작성자 삭제', hidden: '창작자 숨김', held: '운영 보류', removed: '운영 삭제' };

export function CaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useLoad(() => api<CaseDetail>(`/admin/reviews/cases/${id}`), [id]);
  const [next, setNext] = useState('');
  const [escalate, setEscalate] = useState<string>('__keep');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (loading && !data) return <p className="lefa-muted">불러오는 중…</p>;
  if (!data) return null;
  const c = data.case;
  const options = CASE_NEXT[c.status] ?? [];

  async function submit() {
    setConfirmOpen(false);
    setBusy(true);
    setFormError(null);
    setSaved(null);
    try {
      const body: Record<string, unknown> = {};
      if (next) body.status = next;
      if (note.trim()) body.note = note.trim();
      if (escalate !== '__keep') body.escalatedTo = escalate === '' ? null : escalate;
      await api(`/admin/reviews/cases/${id}`, { method: 'PATCH', body });
      setNext('');
      setNote('');
      setEscalate('__keep');
      setSaved('저장되었습니다.');
      await reload();
    } catch (e) {
      setFormError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!next && !note.trim() && escalate === '__keep') { setFormError('변경할 내용을 선택하거나 입력해 주세요.'); return; }
    if (next && CASE_CLOSING.has(next) && !note.trim() && !c.decisionNote) { setFormError('종결 처리에는 판단 기록(결정 메모)이 필요합니다.'); return; }
    if (next && CASE_DESTRUCTIVE.has(next)) { setConfirmOpen(true); return; }
    void submit();
  }

  return (
    <>
      <p><Link to="/cases">← 신고 큐</Link></p>
      <div className="ops-head">
        <h1>{c.caseNumber}</h1>
        <div className="lefa-row">
          <StatusBadge status={c.status} />
          {c.priority === 'high' ? <Badge tone="danger">우선순위 높음</Badge> : <Badge>보통</Badge>}
          {c.escalatedTo && <Badge tone="info">에스컬레이션: {ESCALATION[c.escalatedTo] ?? c.escalatedTo}</Badge>}
        </div>
      </div>
      <div className="ops-cols">
        <div className="lefa-stack">
          <Panel>
            <h2>신고 내용</h2>
            <dl className="ops-dl">
              <dt>사유</dt><dd>{REASON[c.reason] ?? c.reason}</dd>
              <dt>대상 유형</dt><dd>{OBJECT_TYPE[c.objectType] ?? c.objectType}</dd>
              {c.objectId && <><dt>대상 ID</dt><dd><code>{c.objectId}</code></dd></>}
              {c.objectUrl && <><dt>대상 URL</dt><dd>{c.objectUrl}</dd></>}
              <dt>신고자</dt>
              <dd>{c.reporterId ? '회원' : '비회원'}{c.reporterEmail ? ` · ${c.reporterEmail}` : ''}{c.reporterName ? ` · ${c.reporterName}` : ''}</dd>
              <dt>접수</dt><dd>{fmtDate(c.createdAt)}</dd>
              <dt>최종 변경</dt><dd>{fmtDate(c.updatedAt)}</dd>
              {c.resolvedAt && <><dt>종결</dt><dd>{fmtDate(c.resolvedAt)}</dd></>}
            </dl>
            <h3 style={{ marginTop: 'var(--lefa-space-4)' }}>상세</h3>
            <p className="ops-pre">{c.details}</p>
          </Panel>

          <Panel>
            <h2>대상 콘텐츠</h2>
            {data.target?.kind === 'comment' ? (
              <dl className="ops-dl">
                <dt>댓글</dt><dd className="ops-pre">{data.target.body}</dd>
                <dt>상태</dt><dd><Badge tone={data.target.state === 'visible' ? 'success' : data.target.state === 'removed' ? 'danger' : 'warning'}>{COMMENT_STATE[data.target.state] ?? data.target.state}</Badge></dd>
                <dt>작성자</dt><dd>@{data.target.authorHandle}</dd>
                <dt>작성</dt><dd>{fmtDate(data.target.createdAt)}</dd>
                <dt>작품</dt>
                <dd><a href={`${FRONTEND_URL}/creations/${data.target.creationSlug}?tab=discussion`} target="_blank" rel="noopener noreferrer">{data.target.creationTitle} · 토론 탭</a></dd>
              </dl>
            ) : data.target ? (
              <dl className="ops-dl">
                <dt>작품</dt>
                <dd><a href={`${FRONTEND_URL}/creations/${data.target.slug}`} target="_blank" rel="noopener noreferrer">{data.target.title}</a></dd>
                <dt>슬러그</dt><dd><code>{data.target.slug}</code></dd>
                <dt>상태</dt><dd className="lefa-row" style={{ gap: 4 }}><StatusBadge status={data.target.lifecycleStatus} /><StatusBadge status={data.target.visibility} /></dd>
                {data.target.owner && <><dt>창작자</dt><dd>@{data.target.owner.handle}</dd></>}
              </dl>
            ) : (
              <p className="lefa-muted">{OBJECT_TYPE[c.objectType] ?? c.objectType} 대상은 요약을 제공하지 않습니다. 대상 ID/URL로 확인해 주세요.</p>
            )}
          </Panel>

          <Panel>
            <h2>당사자 소명</h2>
            {c.respondentStatement ? (
              <>
                <p className="lefa-muted">제출: {fmtDate(c.respondentSubmittedAt)}</p>
                <p className="ops-pre">{c.respondentStatement}</p>
              </>
            ) : (
              <p className="lefa-muted">제출된 소명이 없습니다.</p>
            )}
          </Panel>

          {c.decisionNote && (
            <Panel>
              <h2>판단 기록</h2>
              <p className="ops-pre">{c.decisionNote}</p>
            </Panel>
          )}
        </div>

        <div className="lefa-stack">
          <Panel>
            <h2>조치</h2>
            <form className="lefa-stack" onSubmit={onSubmit}>
              <Field label="다음 상태" hint={options.length ? undefined : '종결된 신고입니다. 메모·에스컬레이션만 변경할 수 있습니다.'}>
                {(fid, d) => (
                  <Select id={fid} aria-describedby={d} value={next} onChange={(e) => setNext(e.target.value)} disabled={!options.length}>
                    <option value="">상태 유지</option>
                    {options.map((s) => <option key={s} value={s}>{CASE_STATUS_LABEL[s]}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="에스컬레이션">
                {(fid) => (
                  <Select id={fid} value={escalate} onChange={(e) => setEscalate(e.target.value)}>
                    <option value="__keep">변경 안 함{c.escalatedTo ? ` (현재: ${ESCALATION[c.escalatedTo]})` : ''}</option>
                    <option value="">없음</option>
                    {Object.entries(ESCALATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="결정 메모" hint="종결(복원·삭제·조치 없음) 시 필수. 신고자에게는 공개되지 않습니다.">
                {(fid, d) => <Textarea id={fid} aria-describedby={d} value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} />}
              </Field>
              {next && (CASE_EFFECT[c.objectType]?.[next] ? (
                <Alert tone={CASE_DESTRUCTIVE.has(next) ? 'warning' : 'info'}>
                  {OBJECT_TYPE[c.objectType] ?? c.objectType}: {CASE_EFFECT[c.objectType]![next]}
                </Alert>
              ) : ['temporary_action', 'resolved_removed', 'resolved_restored'].includes(next) ? (
                <Alert tone="info">이 대상 유형은 자동 조치가 없습니다. 상태와 판단 기록만 남습니다.</Alert>
              ) : null)}
              {formError && <Alert tone="danger">{formError}</Alert>}
              {saved && <Alert tone="success">{saved}</Alert>}
              <Button type="submit" disabled={busy}>{busy ? '저장 중…' : '저장'}</Button>
            </form>
          </Panel>

          <Panel>
            <h2>처리 이력</h2>
            {data.history.length === 0 ? <p className="lefa-muted">이력이 없습니다.</p> : (
              <ol className="ops-timeline">
                {data.history.map((h) => (
                  <li key={h.id}>
                    <div><strong>{h.action}</strong> · {h.actorHandle ? `@${h.actorHandle}` : '시스템/비회원'}</div>
                    <div className="lefa-muted">{fmtDate(h.createdAt)}</div>
                    {Object.keys(h.metadata ?? {}).length > 0 && (
                      <details><summary className="lefa-muted">세부</summary><pre className="ops-json">{JSON.stringify(h.metadata, null, 2)}</pre></details>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="조치 확인">
        <div className="lefa-stack">
          <p>“{CASE_STATUS_LABEL[next]}”(으)로 변경합니다. {CASE_EFFECT[c.objectType]?.[next] ?? '대상 콘텐츠에는 자동 조치가 없습니다.'} 이 결정은 감사 로그에 기록됩니다.</p>
          <div className="lefa-row">
            <Button variant="danger" onClick={() => void submit()}>실행</Button>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>취소</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
