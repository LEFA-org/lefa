'use client';
import Link from 'next/link';
import { useId, useState } from 'react';
import { Alert, Button, EmptyState, Textarea } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import { fmtDateTime } from '@/lib/labels';
import type { Comment } from '@/lib/types';

const PLACEHOLDER: Record<string, string> = {
  deleted: '작성자가 삭제한 댓글입니다.',
  hidden: '작품 창작자가 숨긴 댓글입니다.',
  held: '신고 검토로 잠시 가려진 댓글입니다.',
  removed: '운영 정책에 따라 삭제된 댓글입니다.',
};

/** One-level threaded comments (COM-06). Bodies are plain text; the server enforces every permission. */
export function CommentThread({ creationId, initial, total, loggedIn, canComment, loginHref }: {
  creationId: string; initial: Comment[]; total: number; loggedIn: boolean; canComment: boolean; loginHref: string;
}) {
  const [items, setItems] = useState(initial);
  const [count, setCount] = useState(total);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    const r = await apiFetch<{ items: Comment[]; total: number }>(`/creations/${creationId}/comments`);
    setItems(r.items); setCount(r.total);
  };

  async function post(body: string, parentId?: string) {
    setError(null);
    await apiFetch(`/creations/${creationId}/comments`, { body: { body, parentId } });
    await reload();
  }

  return (
    <section aria-labelledby="discussion-title" className="lefa-stack">
      <h2 id="discussion-title" className="discussion__title">댓글 {count}</h2>
      {canComment && (loggedIn
        ? <Composer label="댓글 쓰기" submitLabel="댓글 남기기" onSubmit={(b) => post(b)} />
        : <p className="lefa-muted"><Link href={loginHref}>로그인</Link>하고 질문이나 후기를 남겨 보세요.</p>)}
      {error && <Alert tone="danger">{error}</Alert>}
      {items.length === 0 ? (
        <EmptyState title="아직 댓글이 없어요">작품에 대한 질문이나 후기를 처음으로 남겨 보세요.</EmptyState>
      ) : (
        <ul className="comments">
          {items.map((c) => (
            <li key={c.id}>
              <CommentItem c={c} creationId={creationId} onChange={reload} onError={setError} />
              {(c.replies?.length ?? 0) > 0 && (
                <ul className="comments comments--replies">
                  {c.replies!.map((r) => <li key={r.id}><CommentItem c={r} creationId={creationId} onChange={reload} onError={setError} /></li>)}
                </ul>
              )}
              {loggedIn && canComment && c.state === 'visible' && <ReplyBox onSubmit={(b) => post(b, c.id)} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CommentItem({ c, onChange, onError }: { c: Comment; creationId: string; onChange: () => Promise<void>; onError: (m: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); onError(null);
    try { await fn(); await onChange(); } catch (e) { onError(errorText(e)); } finally { setBusy(false); }
  };

  if (c.body === null) return <article className="comment comment--placeholder"><p className="lefa-muted">{PLACEHOLDER[c.state] ?? '볼 수 없는 댓글입니다.'}</p></article>;

  return (
    <article className={`comment${c.state !== 'visible' ? ' comment--muted' : ''}`}>
      <header className="comment__head">
        {c.author ? <Link href={`/creators/${c.author.handle}`}><strong>{c.author.displayName}</strong></Link> : <strong>알 수 없음</strong>}
        {c.author && <span className="lefa-muted">@{c.author.handle}</span>}
        <time className="lefa-muted" dateTime={c.createdAt}>{fmtDateTime(c.createdAt)}</time>
        {c.editedAt && <span className="lefa-muted">(수정됨)</span>}
        {c.state === 'hidden' && <span className="lefa-muted">· 숨김 처리됨 (창작자와 작성자만 보여요)</span>}
      </header>
      {editing ? (
        <Composer label="댓글 수정" submitLabel="수정 저장" initial={c.body} onCancel={() => setEditing(false)}
          onSubmit={async (b) => { await apiFetch(`/comments/${c.id}`, { method: 'PATCH', body: { body: b } }); setEditing(false); await onChange(); }} />
      ) : (
        <p className="plain-text comment__body">{c.body}</p>
      )}
      {!editing && (
        <div className="comment__actions">
          {c.canEdit && <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(true)}>수정</Button>}
          {c.canDelete && <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm('댓글을 삭제할까요?') && run(() => apiFetch(`/comments/${c.id}`, { method: 'DELETE' }))}>삭제</Button>}
          {c.canHide && c.state === 'visible' && !c.canDelete && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => apiFetch(`/comments/${c.id}`, { method: 'DELETE' }))}>숨기기</Button>}
          {c.canHide && c.state === 'hidden' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => apiFetch(`/comments/${c.id}/restore`, { body: {} }))}>다시 보이기</Button>}
          {c.state === 'visible' && <Link className="comment__report" href={`/legal/report?type=comment&id=${c.id}`}>신고</Link>}
        </div>
      )}
    </article>
  );
}

function ReplyBox({ onSubmit }: { onSubmit: (body: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button size="sm" variant="ghost" className="comment__reply-btn" onClick={() => setOpen(true)}>답글</Button>;
  return <div className="comments--replies"><Composer label="답글 쓰기" submitLabel="답글 남기기" onCancel={() => setOpen(false)} onSubmit={async (b) => { await onSubmit(b); setOpen(false); }} /></div>;
}

function Composer({ label, submitLabel, initial = '', onSubmit, onCancel }: {
  label: string; submitLabel: string; initial?: string; onSubmit: (body: string) => Promise<void>; onCancel?: () => void;
}) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  return (
    <form className="composer" onSubmit={async (e) => {
      e.preventDefault();
      if (!text.trim()) return;
      setBusy(true); setError(null);
      try { await onSubmit(text.trim()); setText(''); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
    }}>
      <label className="lefa-sr-only" htmlFor={id}>{label}</label>
      <Textarea id={id} value={text} maxLength={2000} rows={3} placeholder="전화번호·이메일 같은 개인정보는 남기지 말아 주세요."
        onChange={(e) => setText(e.target.value)} />
      {error && <p className="actions__note actions__note--error" role="alert">{error}</p>}
      <div className="lefa-row">
        <Button type="submit" size="sm" disabled={busy || !text.trim()}>{busy ? '보내는 중…' : submitLabel}</Button>
        {onCancel && <Button size="sm" variant="ghost" onClick={onCancel}>취소</Button>}
        <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', marginLeft: 'auto' }}>{text.length}/2000</span>
      </div>
    </form>
  );
}
