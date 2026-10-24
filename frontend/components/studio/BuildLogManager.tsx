'use client';
import { useState } from 'react';
import { Alert, Button, Field, Input, Textarea, UploadWidget } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import { fmtDate } from '@/lib/labels';
import type { BuildLogEntry } from '@/lib/types';

interface Draft { title: string; body: string; happenedAt: string; assetId: string | null; imageName?: string }
const today = () => new Date().toISOString().slice(0, 10);
const blank = (): Draft => ({ title: '', body: '', happenedAt: today(), assetId: null });

/** Build log (COM-08): dated text + optional photo, no Litor needed. */
export function BuildLogManager({ creationId, initial, disabled }: { creationId: string; initial: BuildLogEntry[]; disabled?: boolean }) {
  const [items, setItems] = useState(initial);
  const [draft, setDraft] = useState<Draft>(blank());
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sorted = (list: BuildLogEntry[]) => [...list].sort((a, b) => b.happenedAt.localeCompare(a.happenedAt) || b.createdAt.localeCompare(a.createdAt));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.title.trim()) return;
    setBusy(true); setError(null);
    try {
      const body = { title: draft.title.trim(), body: draft.body, happenedAt: draft.happenedAt, assetId: draft.assetId };
      if (editing) {
        const u = await apiFetch<BuildLogEntry>(`/creations/${creationId}/build-log/${editing}`, { method: 'PATCH', body });
        setItems((prev) => sorted(prev.map((x) => (x.id === editing ? u : x))));
      } else {
        const c = await apiFetch<BuildLogEntry>(`/creations/${creationId}/build-log`, { body });
        setItems((prev) => sorted([c, ...prev]));
      }
      setDraft(blank()); setEditing(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm('이 제작일지를 삭제할까요?')) return;
    setBusy(true); setError(null);
    try {
      await apiFetch(`/creations/${creationId}/build-log/${id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((x) => x.id !== id));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lefa-stack">
      {error && <Alert tone="danger">{error}</Alert>}
      {!disabled && (
        <form className="form" onSubmit={submit}>
          <div className="lefa-row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: '2 1 200px' }}>
              <Field label={editing ? '제작일지 수정' : '새 제작일지'}>
                {(id) => <Input id={id} placeholder="예: 3일차 — 지붕 구조" value={draft.title} maxLength={120} required onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}
              </Field>
            </div>
            <div style={{ flex: '1 1 140px' }}>
              <Field label="날짜">{(id) => <Input id={id} type="date" value={draft.happenedAt} onChange={(e) => setDraft({ ...draft, happenedAt: e.target.value })} />}</Field>
            </div>
          </div>
          <Field label="내용" hint="최대 5000자">
            {(id, d) => <Textarea id={id} aria-describedby={d} value={draft.body} maxLength={5000} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />}
          </Field>
          <div className="lefa-field">
            <span className="lefa-field__label">사진 (선택)</span>
            <UploadWidget purpose="build_log" label="사진 선택" onUploaded={(a) => setDraft((d) => ({ ...d, assetId: a.id, imageName: a.filename }))} />
            {draft.assetId && (
              <span className="lefa-field__hint">
                {draft.imageName ? `첨부됨: ${draft.imageName}` : '사진 첨부됨'} · <button type="button" className="linklike" onClick={() => setDraft({ ...draft, assetId: null, imageName: undefined })}>사진 빼기</button>
              </span>
            )}
          </div>
          <div className="lefa-row">
            <Button type="submit" disabled={busy || !draft.title.trim()}>{editing ? '수정 저장' : '제작일지 추가'}</Button>
            {editing && <Button variant="ghost" onClick={() => { setEditing(null); setDraft(blank()); }}>취소</Button>}
          </div>
        </form>
      )}
      {items.length === 0 ? <p className="lefa-muted">아직 제작일지가 없어요.</p> : (
        <ul className="list">
          {items.map((e) => (
            <li key={e.id} className="list-item log-item">
              {e.thumbUrl && <img src={e.thumbUrl} alt="" width={96} height={72} loading="lazy" />}
              <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                <strong>{e.title}</strong>
                <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>{fmtDate(e.happenedAt)}</div>
                {e.body && <p className="plain-text" style={{ fontSize: 'var(--lefa-text-sm)' }}>{e.body.length > 160 ? `${e.body.slice(0, 160)}…` : e.body}</p>}
              </div>
              {!disabled && (
                <div className="lefa-row">
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => {
                    setEditing(e.id);
                    setDraft({ title: e.title, body: e.body, happenedAt: e.happenedAt.slice(0, 10), assetId: e.assetId });
                  }}>수정</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(e.id)}>삭제</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
