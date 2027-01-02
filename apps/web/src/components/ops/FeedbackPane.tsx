import { useState, useTransition } from 'react';
import { Alert, Button, Field, NativeSelect, Textarea, useToast } from 'ultima-ds';
import { changeFeedbackPriority, changeFeedbackStatus } from '@/actions/user-feedback';
import { FeedbackBody, FeedbackThread } from '@/components/feedback/Detail';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { FEEDBACK_PRIORITIES, FEEDBACK_STATUSES } from '@api/lib/user-feedback-config';
import type { FeedbackDetail } from '@api/lib/user-feedback';

/** 피드백 하나의 처리 화면 (내용 · 분류 · 대화 · 기술 정보). Ops › Feedback 상세와 Ops › Inbox가 함께 쓴다 */
export function FeedbackPane({ item }: { item: FeedbackDetail }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [status, setStatus] = useState<string>(item.status); const [reason, setReason] = useState(''); const [error, setError] = useState(''); const [pending, start] = useTransition();
  const a = item.admin!; const c = a.context;
  const save = (run: () => Promise<{ ok: true } | { error: string }>, after?: () => void) => start(async () => {
    try {
      const r = await run();
      if ('ok' in r) { setError(''); after?.(); toast({ title: t('Saved'), tone: 'success' }); router.refresh(); } else setError(r.error);
    } catch { setError('Something went wrong.'); }
  });
  const reasonLabel = status === 'done' ? 'What changed (shown to the sender)' : status === 'deferred' || status === 'declined' ? 'Why (shown to the sender)' : 'Note to the sender';
  const facts: [string, string | undefined][] = [
    ['Screen', c.page], ['Work step', c.stage], ['Version', c.version], ['Browser', c.diagnostics?.browser], ['Operating system', c.diagnostics?.os], ['Screen size', c.diagnostics?.viewport],
    ['Language', c.diagnostics?.language], ['Error code', c.diagnostics?.errorCode], ['Project', c.project?.title], ['Project ID', c.project?.projectId], ['Media project ID', c.project?.mediaProjectId],
    ['Project settings', c.project?.settings ? Object.entries(c.project.settings).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v}`).join(', ') : undefined],
  ];
  return (
    <div className="lf-stack lf-fbk-page" style={{ gap: 16 }}>
      <FeedbackBody item={item} />
      <section className="lf-panel lf-stack" style={{ gap: 12 }}>
        <h2 className="lf-fbk-h">{t('Triage')}</h2>
        {error && <Alert tone="danger" title={t(error)} />}
        <div className="lf-fbk-two">
          <Field label={t('Priority')}><NativeSelect value={a.priority} disabled={pending} onChange={(e) => save(() => changeFeedbackPriority(item.id, e.target.value))}>{FEEDBACK_PRIORITIES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</NativeSelect></Field>
          <Field label={t('Status')}><NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}>{FEEDBACK_STATUSES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</NativeSelect></Field>
        </div>
        <Field label={t(reasonLabel)} optional><Textarea rows={3} value={reason} maxLength={4000} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="lf-row" style={{ justifyContent: 'flex-end' }}><Button variant="primary" loading={pending} disabled={status === item.status && !reason.trim()} onClick={() => save(() => changeFeedbackStatus(item.id, status, reason), () => setReason(''))}>{t('Update status')}</Button></div>
      </section>
      {!a.userId && <p className="lf-caption">{t('The sender wasn’t logged in, so they can’t see replies.')}</p>}
      <FeedbackThread item={item} staff />
      <section className="lf-panel lf-stack" style={{ gap: 8 }}>
        <h2 className="lf-fbk-h">{t('Technical details')}</h2>
        <dl className="lf-fbk-facts">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl>
        {!c.diagnostics && <p className="lf-caption">{t('The sender didn’t share diagnostic information.')}</p>}
        {!!c.diagnostics?.logs.length && <pre className="lf-fbk-logs" tabIndex={0} aria-label={t('Error log')}>{c.diagnostics.logs.join('\n')}</pre>}
        {c.diagnostics && <p className="lf-caption lf-fbk-text">{c.diagnostics.userAgent}</p>}
      </section>
    </div>
  );
}
