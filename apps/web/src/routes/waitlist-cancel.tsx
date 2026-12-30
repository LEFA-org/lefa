// /waitlist/cancel — 토큰이 없으면 관리 링크 요청, 메일의 링크로 오면 철회 확인. 링크를 열기만 해서는 철회되지 않는다
import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { useLoaderData, useSearchParams, type LoaderFunctionArgs } from 'react-router';
import { Bell, CircleAlert, CircleCheck, Clock, Mail, RefreshCw, Send } from 'lucide-react';
import { Alert, Button, Field, Input } from 'ultima-ds';
import { cancel, requestManageLink } from '@/actions/waitlist';
import { LinkButton } from '@/components/LinkButton';
import Link from '@/components/Link';
import { EMAIL } from '@/components/waitlist/WaitlistForm';
import { WaitlistShell } from '@/components/waitlist/WaitlistShell';
import { WaitlistState } from '@/components/waitlist/WaitlistState';
import { apiFetch } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import type { load as loadInfo } from '@api/loaders/waitlist';
import type { load as loadLink } from '@api/loaders/waitlist-cancel';

export async function loader({ request }: LoaderFunctionArgs) {
  const [info, link] = await Promise.all([
    apiFetch<Awaited<ReturnType<typeof loadInfo>>>('waitlist', request),
    apiFetch<Awaited<ReturnType<typeof loadLink>>>('waitlist-cancel', request),
  ]);
  return { info, link };
}
// 주소에 토큰이 있다 (계약 §1.5)
export const headers = () => ({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
export const meta = () => title('Manage sign-up');

export default function WaitlistCancel() {
  const { info, link } = useLoaderData<typeof loader>();
  const token = useSearchParams()[0].get('token');
  return (
    <WaitlistShell betaUrl={info.betaUrl} contact={info.contact}>
      <div className="lf-obt">
        {token
          ? <Confirm key={token} token={token} signup={link.valid ? link.signup : null} />
          : <Request key="request" hours={info.linkHours} />}
      </div>
    </WaitlistShell>
  );
}

function Request({ hours }: { hours: number }) {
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
        const r = await requestManageLink({ email });
        if (r.code === 'accepted') setSent(true);
        else if (r.code === 'invalid_email') setError(true);
        else setFail(r.code);
      } catch { setFail('unavailable'); }
    });
  };

  if (sent) return (
    <WaitlistState icon={<Mail />} title={t('Check your inbox')} text={t('If there’s a sign-up for that address, we’ve sent a link to manage it.')}
      note={t('The link works once and expires after {hours} hours. If you don’t see the email, check your spam folder.', { hours })}>
      <LinkButton href="/" size="lg" full>{t('Go to the Lefa home')}</LinkButton>
      <button type="button" className="lf-obt__textlink lf-obt__plain" onClick={() => { setSent(false); setEmail(''); }}>{t('Send to another email')}</button>
    </WaitlistState>
  );
  return (
    <form className="lf-wlform" onSubmit={submit} noValidate>
      <div className="lf-wlhead">
        <h1>{t('Manage sign-up')}</h1>
        <p>{t('Tell us the email you signed up with and we’ll send a link to cancel it.')}</p>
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

function Confirm({ token, signup }: { token: string; signup: { email: string; createdAt: Date } | null }) {
  const t = useT();
  const [result, setResult] = useState<'cancelled' | 'expired' | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const [shown] = useState(signup); // 철회한 뒤 화면을 다시 읽으면 링크는 못 쓰게 된다 — 처음 본 값을 지닌다
  // 날짜는 보는 사람의 시간대로: 서버가 그린 글자와 어긋나지 않게 브라우저에서 적는다
  const [day, setDay] = useState('');
  useEffect(() => { if (shown) setDay(t.date(shown.createdAt, { year: 'numeric', month: 'long', day: 'numeric' })); }, [shown, t]);
  const run = () => start(async () => {
    setFailed(false);
    try { setResult((await cancel({ token })).code); } catch { setFailed(true); }
  });

  if (result === 'cancelled') return (
    <WaitlistState icon={<CircleCheck />} tone="success" title={t('Your sign-up is cancelled')} text={t('We won’t send you the alert email.')} note={t('To get it again, sign up anew: we’ll check your email and ask for your consent.')}>
      <LinkButton href="/" variant="primary" size="lg" full>{t('Go to the Lefa home')}</LinkButton>
      <Link href="/waitlist" className="lf-obt__textlink">{t('Sign up again')}</Link>
    </WaitlistState>
  );
  if (result === 'expired' || !shown) return (
    <WaitlistState icon={<Clock />} title={t('This link is no longer valid')} text={t('A manage link works only once, and only for a limited time.')} note={t('Get a new link and open it again.')}>
      <LinkButton href="/waitlist/cancel" variant="primary" size="lg" full icon={<RefreshCw size={16} />}>{t('Get a new link')}</LinkButton>
      <Link href="/" className="lf-obt__textlink">{t('Go to the Lefa home')}</Link>
    </WaitlistState>
  );
  return (
    <WaitlistState icon={<Bell />} title={t('Cancel your alert sign-up?')} text={t('If you cancel, we won’t email you when the Open Beta opens.')}>
      <dl className="lf-wlstate__facts">
        <div><dt>{t('Email')}</dt><dd>{shown.email}</dd></div>
        <div><dt>{t('Signed up on')}</dt><dd>{day}</dd></div>
      </dl>
      {failed && <Alert tone="danger" title={t('We couldn’t cancel it just now')}>{t('Try again in a moment.')}</Alert>}
      <Button variant="danger" size="lg" fullWidth loading={pending} onClick={run}>{t('Cancel my sign-up')}</Button>
      <LinkButton href="/" size="lg" full>{t('Leave it as it is')}</LinkButton>
    </WaitlistState>
  );
}
