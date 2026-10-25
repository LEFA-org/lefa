import { useState } from 'react';
import { Alert, Button, Field, Input, Textarea } from '@lefa/ui';
import { useApi, useRefresh } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { fmtDate } from '@/lib/labels';
import type { RevisionDelta } from '@/lib/types';

/** Litor revision history stays private; the creator may turn one batch into a build-log entry (ECO-03). */
export function RevisionDeltas({ creationId }: { creationId: string }) {
  const r = useApi<{ items: RevisionDelta[] }>(`/creations/${creationId}/revision-deltas`);
  if (!r?.ok || r.data.items.length === 0) return null;
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
      <h3 style={{ fontSize: 'var(--lefa-text-md)', margin: 0 }}>Litor 제작 기록 <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)', fontWeight: 400 }}>· 나만 보여요</span></h3>
      <ul className="list">{r.data.items.map((d) => <DeltaItem key={d.id} delta={d} />)}</ul>
    </div>
  );
}

function DeltaItem({ delta }: { delta: RevisionDelta }) {
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = delta.summary;
  return (
    <li className="list-item" style={{ display: 'block' }}>
      <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
        <span style={{ fontSize: 'var(--lefa-text-sm)' }}>
          {fmtDate(delta.createdAt)} · 기록 {delta.revisions}개 · 추가 {s.added ?? 0} · 제거 {s.removed ?? 0} · 이동 {s.moved ?? 0} · 색 변경 {s.painted ?? 0}
        </span>
        {delta.publishedBuildLogId
          ? <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>제작일지로 올림</span>
          : <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>제작일지로 올리기</Button>}
      </div>
      {open && !delta.publishedBuildLogId && (
        <form className="form" style={{ marginTop: 'var(--lefa-space-2)' }} onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try { await apiFetch(`/revision-deltas/${delta.id}/publish`, { body: { title: f.get('title'), body: f.get('body') } }); setOpen(false); refresh(); } catch (err) { setError(errorText(err)); }
        }}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>쓴 글과 위 숫자 요약만 공개돼요. Litor의 상세 변경 기록 파일은 계속 비공개예요.</p>
          <Field label="제목">{(id) => <Input id={id} name="title" required maxLength={120} defaultValue="Litor 제작 기록" />}</Field>
          <Field label="내용">{(id) => <Textarea id={id} name="body" maxLength={5000} defaultValue={(s.notes ?? []).join('\n')} />}</Field>
          <div><Button type="submit">공개 제작일지로 올리기</Button></div>
        </form>
      )}
    </li>
  );
}
