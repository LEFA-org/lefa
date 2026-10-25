import { useState } from 'react';
import { Alert, Badge, Button, Field, Input } from '@lefa/ui';
import { Link } from '@/components/Link';
import { useApi, useRefresh } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { fmtDate, fmtDateTime } from '@/lib/labels';
import type { LitorConnection } from '@/lib/types';

/**
 * Litor connections (ECO-01): created only here, by an explicit choice; the token is shown once;
 * revoking stops any further sends immediately. Litor can only upload files and create private drafts.
 */
export function LitorConnections() {
  const refresh = useRefresh();
  const r = useApi<{ items: LitorConnection[] }>('/integrations/litor/connections');
  const [agree, setAgree] = useState(false);
  const [label, setLabel] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = r?.ok ? r.data.items.filter((c) => !c.revokedAt && new Date(c.expiresAt) > new Date()) : [];

  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
      <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
        연결하면 Litor가 이 계정으로 <strong>파일을 올리고 비공개 초안을 만드는 것</strong>만 할 수 있어요. 공개·판매·삭제, 내 라이브러리와 설정은 볼 수 없어요.
        보낸 결과는 <Link href="/studio/litor">Litor에서 보낸 초안</Link>에서 확인해요.
      </p>
      {error && <Alert tone="danger">{error}</Alert>}
      {token && (
        <Alert tone="success">
          <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
            <strong>Litor에 붙여 넣을 연결 코드예요. 이 화면을 닫으면 다시 볼 수 없어요.</strong>
            <code className="mono litor-token">{token}</code>
            <div className="lefa-row">
              <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(token).catch(() => {})}>복사</Button>
              <Button size="sm" variant="ghost" onClick={() => setToken(null)}>다 붙여 넣었어요</Button>
            </div>
          </div>
        </Alert>
      )}
      {active.length > 0 && (
        <ul className="list">
          {active.map((c) => (
            <li key={c.id} className="list-item">
              <div>
                <strong>{c.deviceLabel || 'Litor'}</strong> <span className="lefa-muted mono">…{c.tokenHint}</span>
                <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>
                  연결 {fmtDate(c.createdAt)} · 마지막 사용 {c.lastUsedAt ? fmtDateTime(c.lastUsedAt) : '없음'} · {fmtDate(c.expiresAt)} 만료
                </div>
              </div>
              <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
                <Badge tone="success">초안 보내기</Badge>
                <Button size="sm" variant="secondary" onClick={async () => {
                  if (!window.confirm('연결을 끊을까요? Litor에서 더는 보낼 수 없어요. 이미 만든 초안은 그대로 남아요.')) return;
                  try { await apiFetch('/integrations/litor/disconnect', { body: { connectionId: c.id } }); refresh(); } catch (e) { setError(errorText(e)); }
                }}>연결 끊기</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form className="form" onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          const res = await apiFetch<{ token: string }>('/integrations/litor/connect', { body: { deviceLabel: label, grants: ['publish_drafts'], agree } });
          setToken(res.token);
          setAgree(false);
          setLabel('');
          refresh();
        } catch (err) { setError(errorText(err)); }
      }}>
        <Field label="기기 이름" hint="여러 기기를 연결했을 때 구분하는 용도예요. 예: 작업실 맥북">
          {(id, d) => <Input id={id} aria-describedby={d} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} />}
        </Field>
        <label className="lefa-checkbox">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
          Litor가 이 계정으로 파일을 올리고 비공개 초안을 만드는 것을 허용해요 (180일 뒤 만료, 언제든 끊을 수 있어요).
        </label>
        <div><Button type="submit" disabled={!agree}>{active.length ? '다른 기기 연결' : 'Litor 연결'}</Button></div>
      </form>
    </div>
  );
}
