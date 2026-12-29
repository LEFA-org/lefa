// 피드백 하나: 내용 · 처리 상태 · 대화. My Feedback과 Ops가 같이 쓴다
import { Send } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Alert, Button, Checkbox, Field, Tag, Textarea } from 'ultima-ds';
import { replyToFeedback } from '@/actions/user-feedback';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { categoryLabel, statusOf, typeLabel, type FeedbackCommentKind } from '@api/lib/user-feedback-config';
import type { FeedbackDetail } from '@api/lib/user-feedback';
import { AttachedFiles, FilePicker } from './Files';
import '@/styles/feedback.css';

export function FeedbackStatusTag({ s }: { s: string }) {
  const t = useT(); const [, label, tone] = statusOf(s);
  return <Tag color={tone} dot>{t(label)}</Tag>;
}
const when = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' } as const;

export function FeedbackBody({ item }: { item: FeedbackDetail }) {
  const t = useT();
  // 가장 최근의 사유가 있는 상태 변경 = 개선 내용 / 미반영 이유
  const note = [...item.history].reverse().find((h) => h.to === item.status && h.reason);
  return (
    <>
      <section className="lf-panel lf-stack" style={{ gap: 12 }}>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <FeedbackStatusTag s={item.status} /><Tag>{t(typeLabel(item.type))}</Tag><Tag>{t(categoryLabel(item.category))}</Tag>
          <span className="lf-caption">{t.date(item.createdAt, when)}</span><span className="lf-caption">{t('Receipt number: {n}', { n: item.receipt })}</span>
        </div>
        <p className="lf-fbk-text">{item.description}</p>
        {([['Expected result', item.expected], ['Actual result', item.actual], ['Steps to reproduce', item.steps]] as const).filter(([, v]) => v).map(([label, v]) => (
          <div key={label} className="lf-stack" style={{ gap: 4 }}><h3 className="lf-fbk-h3">{t(label)}</h3><p className="lf-fbk-text">{v}</p></div>
        ))}
        {item.links.length > 0 && <ul className="lf-fbk-links">{item.links.map((l) => <li key={l}><a href={l} target="_blank" rel="noreferrer noopener nofollow" className="lf-link">{l}</a></li>)}</ul>}
        <AttachedFiles files={item.files} />
      </section>
      {note && <Alert tone={item.status === 'done' ? 'success' : 'info'} title={item.status === 'done' ? t('What changed') : item.status === 'deferred' || item.status === 'declined' ? t('Why') : t('Update from Lefa')}><span className="lf-fbk-text">{note.reason}</span></Alert>}
      {item.history.length > 0 && (
        <section className="lf-panel lf-stack" style={{ gap: 8 }}>
          <h2 className="lf-fbk-h">{t('Status history')}</h2>
          <ol className="lf-fbk-history">
            {item.history.map((h) => (
              <li key={h.id}>
                <span className="lf-row lf-row--wrap" style={{ gap: 6 }}><FeedbackStatusTag s={h.from} /><span aria-hidden>→</span><FeedbackStatusTag s={h.to} /><span className="lf-caption">{t.date(h.at, when)}</span></span>
                {h.reason && <span className="lf-fbk-text lf-caption">{h.reason}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

export function FeedbackThread({ item, staff }: { item: FeedbackDetail; staff?: boolean }) {
  const t = useT(); const router = useRouter(); const [pending, start] = useTransition();
  const [content, setContent] = useState(''); const [files, setFiles] = useState<File[]>([]); const [internal, setInternal] = useState(false); const [error, setError] = useState('');
  const retest = !staff && item.status === 'done';
  const send = (kind: FeedbackCommentKind) => start(async () => {
    const f = new FormData();
    f.set('content', content); f.set('kind', kind); if (staff) f.set('as', 'staff'); if (internal) f.set('internal', 'true');
    for (const file of files) f.append('file', file);
    try {
      const r = await replyToFeedback(item.id, f);
      if (r && 'ok' in r) { setContent(''); setFiles([]); setError(''); router.refresh(); return; }
      setError(r?.error ?? 'Something went wrong.');
    } catch { setError('Lefa couldn’t be reached. What you wrote is kept — try again in a moment.'); }
  });
  const who = (c: FeedbackDetail['comments'][number]) => (c.staff ? t('Lefa team') : staff ? (item.admin?.handle ? `@${item.admin.handle}` : item.admin?.name ?? '') : t('You'));
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }}>
      <h2 className="lf-fbk-h">{t('Conversation')}</h2>
      {item.comments.length === 0 && <p className="lf-caption">{t('No replies yet.')}</p>}
      <ul className="lf-fbk-thread">
        {item.comments.map((c) => (
          <li key={c.id} data-staff={c.staff || undefined} data-internal={c.internal || undefined}>
            <span className="lf-row lf-row--wrap" style={{ gap: 8 }}>
              <b>{who(c)}</b><span className="lf-caption">{t.date(c.at, when)}</span>
              {c.internal && <Tag color="warning">{t('Internal note')}</Tag>}
              {c.kind === 'retest_ok' && <Tag color="success">{t('Retest: works now')}</Tag>}
              {c.kind === 'retest_fail' && <Tag color="danger">{t('Retest: still a problem')}</Tag>}
            </span>
            {c.content && <p className="lf-fbk-text">{c.content}</p>}
            <AttachedFiles files={c.files} />
          </li>
        ))}
      </ul>
      {error && <Alert tone="danger" title={t(error)} />}
      {retest && <Alert tone="info" title={t('This has shipped. Could you try it again?')}>{t('Write what you saw if you like, then choose a result.')}</Alert>}
      <Field label={staff ? (internal ? t('Internal note') : t('Reply to the sender')) : t('Your comment')}><Textarea rows={3} value={content} maxLength={4000} onChange={(e) => setContent(e.target.value)} /></Field>
      <FilePicker files={files} onChange={setFiles} label={t('Attach screenshots or videos')} disabled={pending} />
      {staff && <Checkbox label={t('Internal note (the sender can’t see it)')} checked={internal} onChange={(e) => setInternal(e.target.checked)} />}
      <div className="lf-row lf-row--wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
        {retest && <>
          <Button variant="secondary" disabled={pending} onClick={() => send('retest_ok')}>{t('Works for me now')}</Button>
          <Button variant="secondary" disabled={pending} onClick={() => send('retest_fail')}>{t('Still a problem')}</Button>
        </>}
        <Button variant="primary" leadingIcon={pending ? undefined : <Send size={14} />} loading={pending} disabled={!content.trim() && !files.length} onClick={() => send('comment')}>{internal ? t('Save note') : t.ctx('Send', 'feedback')}</Button>
      </div>
    </section>
  );
}
