'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Alert, Button, Field, Input, Panel, Select, Textarea } from '@lefa/ui';
import { apiFetch, ApiError, errorText } from '@/lib/client';
import { OBJECT_TYPE_LABEL, REASON_LABEL } from '@/lib/labels';

interface Created { caseNumber: string; trackingCode: string; statusLabel: string }

export function ReportForm({ loggedIn, objectType, objectId }: { loggedIn: boolean; objectType?: string; objectId?: string }) {
  const [done, setDone] = useState<Created | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const val = (k: string) => { const v = String(f.get(k) ?? '').trim(); return v || undefined; };
    setBusy(true); setError(null); setFieldErrors({});
    try {
      const target = val('target');
      const isUuid = target && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target);
      setDone(await apiFetch<Created>('/reports', {
        body: {
          objectType: val('objectType'), reason: val('reason'), details: val('details'),
          objectId: isUuid ? target : undefined, objectUrl: isUuid ? undefined : target,
          reporterEmail: val('reporterEmail'), reporterName: val('reporterName'),
        },
      }));
    } catch (err) {
      setError(errorText(err));
      if (err instanceof ApiError && err.details) setFieldErrors(err.details);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Panel>
        <h2>신고가 접수되었어요</h2>
        <p>접수번호 <strong className="mono">{done.caseNumber}</strong> · 상태: {done.statusLabel}</p>
        <Alert tone="warning">
          조회 코드 <strong className="mono">{done.trackingCode}</strong> — 이 코드는 다시 보여드릴 수 없어요. 처리 상황을 조회할 때 필요하니 꼭 보관해 주세요.
        </Alert>
        <p style={{ marginTop: 'var(--lefa-space-4)' }}><Link href="/legal/report/track">처리 상황 조회하기</Link></p>
      </Panel>
    );
  }

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
      <Field label="신고 대상 종류">
        {(id) => (
          <Select id={id} name="objectType" defaultValue={objectType ?? 'creation'}>
            {Object.entries(OBJECT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        )}
      </Field>
      <Field label="대상 ID 또는 URL" hint="작품 페이지의 ‘신고하기’로 들어오면 자동으로 채워져요." error={fieldErrors.objectId}>
        {(id, d) => <Input id={id} aria-describedby={d} name="target" defaultValue={objectId} required maxLength={500} />}
      </Field>
      <Field label="신고 사유">
        {(id) => (
          <Select id={id} name="reason" defaultValue="copyright">
            {Object.entries(REASON_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        )}
      </Field>
      <Field label="상세 내용" hint="10자 이상. 권리 침해라면 원저작물의 위치와 본인이 권리자임을 알 수 있는 정보를 적어 주세요." error={fieldErrors.details}>
        {(id, d) => <Textarea id={id} aria-describedby={d} name="details" required minLength={10} maxLength={5000} />}
      </Field>
      {!loggedIn && (
        <>
          <Field label="연락받을 이메일 (필수)" hint="비회원 신고는 처리 결과 안내를 위해 이메일이 필요해요." error={fieldErrors.reporterEmail}>
            {(id, d) => <Input id={id} aria-describedby={d} name="reporterEmail" type="email" required autoComplete="email" />}
          </Field>
          <Field label="이름 또는 단체명 (선택)">
            {(id) => <Input id={id} name="reporterName" maxLength={100} />}
          </Field>
        </>
      )}
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
        접수된 신고는 <Link href="/legal/takedown">게시 중단 절차</Link>에 따라 처리됩니다. 허위 신고는 제재 대상이 될 수 있어요.
      </p>
      <div><Button type="submit" disabled={busy}>신고 접수</Button></div>
    </form>
  );
}

export function TrackForm() {
  const [result, setResult] = useState<{ caseNumber: string; statusLabel: string; status: string; createdAt: string; updatedAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') ?? '').trim();
    setError(null); setResult(null);
    try {
      setResult(await apiFetch(`/reports/track?code=${encodeURIComponent(code)}`));
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <div className="lefa-stack">
      <form className="form" onSubmit={onSubmit}>
        <Field label="조회 코드" hint="신고 접수 시 받은 16자리 코드">
          {(id, d) => <Input id={id} aria-describedby={d} name="code" required minLength={8} maxLength={64} autoCapitalize="characters" className="lefa-input mono" />}
        </Field>
        <div><Button type="submit">조회</Button></div>
      </form>
      {error && <Alert tone="danger">{error}</Alert>}
      {result && (
        <Panel>
          <p style={{ margin: 0 }}>접수번호 <strong className="mono">{result.caseNumber}</strong></p>
          <p style={{ margin: 0 }}>상태: <strong>{result.statusLabel}</strong></p>
          <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
            접수 {new Date(result.createdAt).toLocaleString('ko-KR')} · 최근 업데이트 {new Date(result.updatedAt).toLocaleString('ko-KR')}
          </p>
        </Panel>
      )}
    </div>
  );
}
