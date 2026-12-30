import { Bell, LogIn, Lock, Mail } from 'lucide-react';
import { useState, useTransition } from 'react';
import { redirect, useLoaderData, type ClientLoaderFunctionArgs } from 'react-router';
import { logout } from '@/actions/auth';
import { resendVerification } from '@/actions/settings';
import Link from '@/components/Link';
import { WaitlistButton } from '@/components/waitlist/WaitlistButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { Avatar, Button, useToast } from '@/ui';
import type { load } from '@api/loaders/access';
import '@/styles/cbt-access.css';

const read = apiClientLoader<typeof load>('access');
export async function clientLoader(args: ClientLoaderFunctionArgs) {
  const d = await read(args);
  // 그 사이 참여자가 됐으면 (메일 확인 · 승인) 작업 화면으로. 핸들이 없으면 첫 설정부터
  if (d.access === 'member' || d.access === 'staff') throw redirect(d.needsHandle ? '/welcome' : '/explore');
  return d;
}
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Access');

// B03 /access (AC02 · AC03): 로그인했지만 참여 권한이 없는 계정
export default function Access() {
  const d = useLoaderData<typeof clientLoader>(); const t = useT(); const { toast } = useToast();
  const [leaving, leave] = useTransition(); const [sending, send] = useTransition(); const [sent, setSent] = useState(false);
  const verify = d.access === 'verify_email';
  const [heading, lead] = d.maintenance
    ? [t('Down for a short maintenance'), t('The open beta is paused for now. Your account and works are kept, so come back a little later.')]
    : verify ? [t('Confirm your email first'), t('Open the link we emailed to this address. Then you can start right away.')]
      : d.revoked ? [t('Your closed beta access has ended'), t('This account can no longer open the workspace. Your uploaded works haven’t been deleted.')]
        : [t('This account can’t join yet'), t('Only invited creators can use the workspace for now.')];
  const other = () => leave(async () => { await logout(); window.location.assign('/login'); });
  const resend = () => send(async () => {
    const r = await resendVerification();
    if (r && 'ok' in r) setSent(true);
    else toast({ title: t(r?.error ?? 'Something went wrong.'), tone: 'danger' });
  });
  return (
    <div className="lf-auth__card lf-access">
      <span className="lf-access__icon" aria-hidden>{verify ? <Mail size={24} /> : <Lock size={24} />}</span>
      <h1>{heading}</h1>
      <p className="lf-access__lead">{lead}</p>
      <div className="lf-access__who">
        <span aria-hidden><Avatar name={d.email.slice(0, 2).toUpperCase()} size="md" /></span>
        <span className="lf-grow"><b>{d.email}</b><span className="lf-caption">{t('You’re logged in with this account')}</span></span>
      </div>
      {verify && (sent
        ? <p className="lf-caption" role="status">{t('We sent the link again.')}</p>
        : <Button variant="primary" size="lg" fullWidth loading={sending} onClick={resend}>{t('Send it again')}</Button>)}
      <Button variant={verify ? 'secondary' : 'primary'} size="lg" fullWidth leadingIcon={<LogIn size={16} />} loading={leaving} onClick={other}>{t('Log in with another account')}</Button>
      {d.contact && <a className="ult-button" data-variant="secondary" data-size="lg" data-full href={`mailto:${d.contact}`}>
        <span className="ult-button__icon" aria-hidden><Mail size={16} /></span><span className="ult-button__label">{t('Contact the team')}</span>
      </a>}
      <a className="ult-button" data-variant="ghost" data-size="lg" data-full href={d.publicUrl || '/'}><span className="ult-button__label">{t('Go to the public home')}</span></a>
      <Link className="lf-access__settings" href="/settings/account">{t('Account settings (delete or download your data)')}</Link>
      <div className="lf-access__wait">
        <p className="lf-caption">{t('Curious about the open beta?')}</p>
        <WaitlistButton entry="direct" variant="ghost" size="lg" fullWidth leadingIcon={<Bell size={16} />} />
      </div>
    </div>
  );
}
