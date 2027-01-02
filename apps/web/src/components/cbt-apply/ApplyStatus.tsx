// 신청 상태 확인 · 철회 (승인 시안 11-3 · 12c): 메일의 링크(?token=)로 열면 상태, 링크가 없으면 상태 링크를 메일로 받는 폼.
// 링크를 열기만 해서는 철회되지 않는다 — 철회는 단추를 눌러야 한다. 주소 · 메모는 서버가 가려서 준다
import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { Circle, CircleAlert, CircleCheck, Clock, Mail, RefreshCw, Send, Undo2 } from 'lucide-react';
import { Alert, Button, Field, Input, Tag } from 'ultima-ds';
import type { load as loadStatus } from '@api/loaders/cbt-apply-status';
import { requestStatusLink, withdraw } from '@/actions/cbt-apply';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { EMAIL } from '@/components/waitlist/WaitlistForm';
import { WaitlistState } from '@/components/waitlist/WaitlistState';
import { useT } from '@/lib/i18n';
import { APPLY_MANAGE_PATH } from './ApplyForm';
import './cbt-apply.css';

type Status = Awaited<ReturnType<typeof loadStatus>>;
type Valid = Extract<Status, { valid: true }>;
const TYPE_LABELS = { digital: 'Digital builds', physical: 'Physical builds', both: 'Both', viewer: 'Mostly looking' } as const;

export function ApplyStatus({ token, status, contact, linkDays, canApply }: { token: string | null; status: Status; contact: string; linkDays: number; canApply: boolean }) {
  return (
    <div className="lf-obt lf-obt--apply">
      {token
        ? <Detail key={token} token={token} status={status.valid ? status : null} contact={contact} canApply={canApply} />
        : <Request key="request" days={linkDays} />}
    </div>
  );
}

/** 상태 링크가 없을 때: 신청한 메일을 적으면 (신청이 있을 때만) 링크를 보낸다. 응답은 늘 같다 */
function Request({ days }: { days: number }) {
  const t = useT();
  const [email, setEmail] = useState('');
  const [error, setError] = useState(false);
  const [fail, setFail] = useState<'unavailable' | 'rate_limited' | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setFail(null);
    if (!EMAIL.test(email.trim())) { setError(true); return; }
    start(async () => {
      try {
        const r = await requestStatusLink({ email });
        if (r.code === 'accepted') setSent(true);
        else if (r.code === 'invalid_email') setError(true);
        else setFail(r.code);
      } catch { setFail('unavailable'); }
    });
  };

  if (sent) return (
    <WaitlistState icon={<Mail />} title={t('Check your inbox')} text={t('If there’s an application for that address, we’ve sent a link to check it.')}
      note={days > 0 ? t('The link works for {days} days. If you don’t see the email, check your spam folder.', { days }) : t('If you don’t see the email, check your spam folder.')}>
      <LinkButton href="/" size="lg" full>{t('Go to the Lefa home')}</LinkButton>
      <button type="button" className="lf-obt__textlink lf-obt__plain" onClick={() => { setSent(false); setEmail(''); }}>{t('Send to another email')}</button>
    </WaitlistState>
  );
  return (
    <form className="lf-wlform" onSubmit={submit} noValidate>
      <div className="lf-wlhead">
        <h1>{t('Check your application')}</h1>
        <p>{t('Tell us the email you applied with and we’ll send a link to check your application.')}</p>
      </div>
      <Field label={t('Email')} error={error ? t('Check the email address. For example: name@example.com') : undefined}>
        <Input type="email" name="email" size="lg" autoComplete="email" inputMode="email" maxLength={254} placeholder="name@example.com" disabled={pending}
          value={email} onChange={(e) => { setEmail(e.currentTarget.value); setError(false); }} />
      </Field>
      {fail === 'unavailable' && <Alert tone="danger" icon={<CircleAlert />} title={t('We couldn’t send the link just now')}>{t('What you entered is still here. Try again in a moment.')}</Alert>}
      {fail === 'rate_limited' && <Alert tone="warning" title={t('Too many requests')}>{t('Try again in a moment. What you entered is still here.')}</Alert>}
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending} leadingIcon={fail === 'unavailable' ? <RefreshCw size={16} /> : <Send size={16} />}>
        {fail === 'unavailable' ? t('Try again') : t('Send me the link')}
      </Button>
      <p className="lf-obt__hint">{t('You don’t need an account.')}</p>
    </form>
  );
}

function Detail({ token, status, contact, canApply }: { token: string; status: Valid | null; contact: string; canApply: boolean }) {
  const t = useT();
  const [shown] = useState(status); // 철회한 뒤 화면을 다시 읽으면 링크는 못 쓰게 된다 — 처음 본 값을 지닌다
  const [result, setResult] = useState<'withdrawn' | 'expired' | 'not_allowed' | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  // 날짜는 보는 사람의 시간대로: 서버가 그린 글자와 어긋나지 않게 브라우저에서 적는다
  const [days, setDays] = useState<{ applied: string; until: string } | null>(null);
  useEffect(() => {
    if (!shown) return;
    const f: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' };
    setDays({ applied: t.date(shown.appliedAt, f), until: t.date(shown.expiresAt, f) });
  }, [shown, t]);
  const run = () => start(async () => {
    setFailed(false);
    try { setResult((await withdraw({ token })).code === 'withdrawn' ? 'withdrawn' : 'expired'); } catch { setFailed(true); }
  });

  if (result === 'withdrawn') return (
    <WaitlistState icon={<CircleCheck />} tone="success" title={t('Your application is withdrawn')} text={t('We deleted your email and note.')} note={canApply ? t('To apply again, send a new application any time.') : undefined}>
      <LinkButton href="/" variant="primary" size="lg" full>{t('Go to the Lefa home')}</LinkButton>
      {canApply && <Link href="/apply" className="lf-obt__textlink">{t.ctx('Apply again', 'cbt-apply')}</Link>}
    </WaitlistState>
  );
  if (result === 'expired' || !shown) return (
    <WaitlistState icon={<Clock />} title={t('This link is no longer valid')} text={t('A status link works only for a limited time, and stops working once you withdraw.')} note={t('Get a new link and open it again.')}>
      <LinkButton href={APPLY_MANAGE_PATH} variant="primary" size="lg" full icon={<RefreshCw size={16} />}>{t('Get a new link')}</LinkButton>
      <Link href="/" className="lf-obt__textlink">{t('Go to the Lefa home')}</Link>
    </WaitlistState>
  );

  const tag = shown.status === 'approved' ? <Tag color="success" dot>{t('Approved')}</Tag>
    : shown.status === 'rejected' ? <Tag color="neutral" dot>{t.ctx('Declined', 'cbt-apply')}</Tag>
    : <Tag color="warning" dot>{t('Waiting for review')}</Tag>;
  const steps: [boolean, string][] = shown.status === 'pending'
    ? [[true, t.ctx('Application received', 'cbt-apply')], [false, t('We review it')], [false, t('We email you. If approved, you sign up with this email.')]]
    : shown.status === 'approved'
      ? [[true, t.ctx('Application received', 'cbt-apply')], [true, t('We reviewed it')], [true, t('We emailed you. Sign up with this email to start.')]]
      : [[true, t.ctx('Application received', 'cbt-apply')], [true, t('We reviewed it')], [true, t('We emailed you the result.')]];
  const [before, after] = t('This page is for {email}. Only the link in your email opens it.', { email: '\u0001' }).split('\u0001');

  return (
    <div className="lf-apstatus">
      <div className="lf-wlhead">
        <h1>{t.ctx('Your application', 'cbt-apply')}</h1>
        <p>{before}<b>{shown.email}</b>{after}</p>
      </div>
      <section className="lf-apstatus__box" aria-label={t('Application status')}>
        <div className="lf-apstatus__row"><span>{t('Status')}</span>{tag}</div>
        <dl>
          <div><dt>{t('Applied')}</dt><dd>{days?.applied ?? ''}</dd></div>
          {shown.creatorType && <div><dt>{t('How you build')}</dt><dd>{t(TYPE_LABELS[shown.creatorType])}</dd></div>}
          <div><dt>{t('Kept until')}</dt><dd>{days?.until ?? ''}</dd></div>
        </dl>
        <ol className="lf-apstatus__steps">
          {steps.map(([done, text]) => <li key={text} data-done={done || undefined}>{done ? <CircleCheck size={16} aria-hidden /> : <Circle size={16} aria-hidden />}<span>{text}</span></li>)}
        </ol>
      </section>
      <div className="lf-wlform__actions">
        {(failed || result === 'not_allowed') && <Alert tone="danger" title={t('We couldn’t withdraw it just now')}>{t('Try again in a moment.')}</Alert>}
        {shown.canWithdraw ? (
          <>
            <Button variant="secondary" size="lg" fullWidth loading={pending} leadingIcon={<Undo2 size={16} />} onClick={run}>{t.ctx('Withdraw application', 'cbt-apply')}</Button>
            <p className="lf-apstatus__note">{t('Withdrawing deletes your email and note right away.')}</p>
          </>
        ) : (
          <p className="lf-apstatus__note">{contact ? t('To withdraw, contact {email}.', { email: contact }) : t('To withdraw, contact us.')}</p>
        )}
      </div>
    </div>
  );
}
