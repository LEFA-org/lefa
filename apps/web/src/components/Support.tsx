import { useState, useTransition } from 'react';
import { Alert, Button, Field, Input, NativeSelect, Tag, Textarea, useToast } from 'ultima-ds';
import { contactLefa, replySupport, showMemberEmail } from '@/actions/support';
import Link from '@/components/Link';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { useSiteHost } from '@/lib/root';

// 고객지원 (Figma SUP01–04, 13-11)
export const SUPPORT_STATE: Record<string, [string, 'warning' | 'success' | 'neutral']> = { open: ['Waiting on Lefa', 'warning'], waiting: ['Answered', 'success'], closed: ['Closed', 'neutral'] };

export function ContactForm({ topics }: { topics: { value: string; label: string }[] }) {
  const [topic, setTopic] = useState(''); const [body, setBody] = useState(''); const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null); const [pending, start] = useTransition(); const router = useRouter(); const { toast } = useToast(); const t = useT(); const host = useSiteHost();
  const send = () => start(async () => {
    const r = await contactLefa(topic, body, link || undefined);
    if (r?.error) { setError(r.error); return; }
    toast({ title: t('Sent — we answer within 2 business days'), tone: 'success' }); setBody(''); setLink(''); setError(null); router.push(`/settings/help/${r!.id}`);
  });
  return (
    <div className="lf-stack" style={{ gap: 14 }}>
      {error && <Alert tone="danger" title={error} />}
      <Field label={t('What is it about?')}><NativeSelect value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">{t('Choose…')}</option>{topics.map((x) => <option key={x.value} value={x.value}>{t(x.label)}</option>)}</NativeSelect></Field>
      <Field label={t('Message')} helper={t('We answer within 2 business days. Don’t include passwords or card numbers.')}><Textarea rows={6} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('My work was hidden but I think it was a mistake…')} /></Field>
      <Field label={t('Link')} optional><Input value={link} onChange={(e) => setLink(e.target.value)} placeholder={`https://${host}/projects/…`} /></Field>
      <div><Button variant="primary" disabled={!topic || body.trim().length < 10} loading={pending} onClick={send}>{t('Send')}</Button></div>
    </div>
  );
}

export function RequestList({ rows }: { rows: { id: string; subject: string; topic: string; status: string; updatedAt: string }[] }) {
  const t = useT();
  if (!rows.length) return <p className="lf-caption">{t('You haven’t contacted Lefa yet.')}</p>;
  return (
    <table className="lf-table"><thead><tr><th>{t('Request')}</th><th>{t.ctx('Updated', 'column')}</th><th>{t('State')}</th></tr></thead>
      <tbody>{rows.map((r) => { const [l, tone] = SUPPORT_STATE[r.status] ?? ['Open', 'warning'];
        return <tr key={r.id}><td><Link href={`/settings/help/${r.id}`} className="lf-partname">{r.subject}</Link></td><td className="lf-nowrap lf-caption">{t.ago(r.updatedAt)}</td><td><Tag color={tone}>{t.ctx(l, 'state')}</Tag></td></tr>; })}</tbody></table>
  );
}

type Thread = { id: string; status: string; subject: string; link: string | null; messages: { id: string; body: string; staff: boolean; at: string; name: string }[] };
export function SupportThread({ t: th, staff }: { t: Thread; staff?: boolean }) {
  const [body, setBody] = useState(''); const [pending, start] = useTransition(); const router = useRouter(); const { toast } = useToast(); const t = useT();
  const send = (close: boolean) => start(async () => {
    const r = await replySupport(th.id, body, close); if (r?.error) { toast({ title: r.error, tone: 'danger' }); return; }
    setBody(''); router.refresh();
  });
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      {th.link && <p className="lf-caption">{t('Link')}: <a className="lf-link" href={th.link} target="_blank" rel="noreferrer">{th.link}</a></p>}
      {th.messages.map((m) => (
        <article key={m.id} className="lf-panel lf-stack lf-supmsg" data-staff={m.staff || undefined} style={{ gap: 6 }}>
          <div className="lf-row lf-row--between"><b>{m.name}</b><span className="lf-caption">{t.ago(m.at)}</span></div>
          <p className="lf-supmsg__body">{m.body}</p>
        </article>
      ))}
      {th.status !== 'closed' ? (
        <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label={staff ? 'Reply' : t.ctx('Reply', 'support')}>
          <Field label={staff ? 'Reply' : t('Reply to Lefa')} helper={staff ? 'They get a notification and an email.' : undefined}><Textarea rows={4} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={staff ? 'Write a reply…' : t.ctx('Write a reply…', 'support')} /></Field>
          <div className="lf-row" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <Button variant="ghost" loading={pending} onClick={() => send(true)}>{staff ? (body.trim() ? 'Send and close' : 'Close') : t('Close request')}</Button>
            <Button variant="primary" disabled={!body.trim()} loading={pending} onClick={() => send(false)}>{staff ? 'Send' : t('Send')}</Button>
          </div>
        </section>
      ) : <p className="lf-caption">{t('This request is closed. Write a new one from Help & support if you need more.')}</p>}
    </div>
  );
}

/** 운영자: 메일은 가려 두고, 보면 감사 로그에 남는다 */
export function MemberEmail({ requestId }: { requestId: string }) {
  const [email, setEmail] = useState<string | null>(null); const [pending, start] = useTransition();
  return email ? <span style={{ fontSize: 14 }}>{email}</span> : (
    <div className="lf-stack" style={{ gap: 4 }}>
      <span className="lf-caption">••••••@••••</span>
      <div><Button variant="ghost" size="sm" loading={pending} onClick={() => start(async () => { const r = await showMemberEmail(requestId); if (r?.email) setEmail(r.email); })}>Show email</Button></div>
      <span className="lf-caption">Showing the email is written to the audit log.</span>
    </div>
  );
}
