// /waitlist/confirm?token= — 철회했던 메일의 재신청 확인 (메일 주인 확인 + 새 동의). 링크를 열기만 해서는 신청되지 않는다
import { useState, useTransition } from 'react';
import { useLoaderData, useSearchParams, type LoaderFunctionArgs } from 'react-router';
import { ArrowRight, Bell, CircleCheck, Clock, Send } from 'lucide-react';
import { Alert, Button } from 'ultima-ds';
import { confirm } from '@/actions/waitlist';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { PrivacyNotice, type WaitlistInfo } from '@/components/waitlist/WaitlistForm';
import { WaitlistShell } from '@/components/waitlist/WaitlistShell';
import { WaitlistState } from '@/components/waitlist/WaitlistState';
import { apiFetch } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import type { load as loadLink } from '@api/loaders/waitlist-confirm';

export async function loader({ request }: LoaderFunctionArgs) {
  const [info, link] = await Promise.all([
    apiFetch<WaitlistInfo>('waitlist', request),
    apiFetch<Awaited<ReturnType<typeof loadLink>>>('waitlist-confirm', request),
  ]);
  return { info, link };
}
// 주소에 토큰이 있다 (계약 §1.5)
export const headers = () => ({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
export const meta = () => title('Open Beta alert');

export default function WaitlistConfirm() {
  const { info, link } = useLoaderData<typeof loader>();
  const token = useSearchParams()[0].get('token') ?? '';
  return (
    <WaitlistShell betaUrl={info.betaUrl} contact={info.contact}>
      <div className="lf-obt"><Confirm key={token} token={token} valid={link.valid} info={info} /></div>
    </WaitlistShell>
  );
}

function Confirm({ token, valid, info }: { token: string; valid: boolean; info: WaitlistInfo }) {
  const t = useT();
  const [wasValid] = useState(valid); // 확인한 뒤 화면을 다시 읽으면 링크는 못 쓰게 된다
  const [result, setResult] = useState<'accepted' | 'expired' | 'closed' | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const run = () => start(async () => {
    setFailed(false);
    try { setResult((await confirm({ token })).code); } catch { setFailed(true); }
  });

  if (result === 'accepted') return (
    <WaitlistState icon={<CircleCheck />} tone="success" title={t('We got your sign-up')} text={t('We’ll email you when the Open Beta opens.')} note={t('Signing up doesn’t create an account or give closed beta access.')}>
      <LinkButton href="/" variant="primary" size="lg" full>{t('Go to the Lefa home')}</LinkButton>
      <Link href="/waitlist/cancel" className="lf-obt__textlink">{t('Manage sign-up')}</Link>
    </WaitlistState>
  );
  if (result === 'closed' || info.phase === 'OBT' || info.phase === 'RELEASE') return (
    <WaitlistState icon={<Send />} tone="brand" title={t('The Open Beta is open')} text={t('Alert sign-ups have ended. You can create an account and start right now.')}>
      <LinkButton href={`${info.serviceUrl}/signup`} variant="primary" size="lg" full trailing={<ArrowRight size={16} />}>{t('Sign up and start')}</LinkButton>
      <LinkButton href={`${info.serviceUrl}/explore`} size="lg" full>{t('Look around first')}</LinkButton>
    </WaitlistState>
  );
  if (result === 'expired' || !wasValid) return (
    <WaitlistState icon={<Clock />} title={t('This link is no longer valid')} text={t('A confirmation link works only once, and only for a limited time.')} note={t('Sign up again and we’ll send you a new one.')}>
      <LinkButton href="/waitlist" variant="primary" size="lg" full>{t('Sign up again')}</LinkButton>
      <Link href="/" className="lf-obt__textlink">{t('Go to the Lefa home')}</Link>
    </WaitlistState>
  );
  if (!info.open) return (
    <WaitlistState icon={<Clock />} title={t('Alert sign-ups aren’t open right now')} text={t('Please check back in a little while.')}>
      <LinkButton href="/" size="lg" full>{t('Go to the Lefa home')}</LinkButton>
    </WaitlistState>
  );
  return (
    <WaitlistState icon={<Bell />} title={t('Turn your alert back on?')} text={t('You had cancelled. Agree again and we’ll email you when the Open Beta opens.')}>
      <PrivacyNotice info={info} />
      {failed && <Alert tone="danger" title={t('We couldn’t take your sign-up just now')}>{t('Try again in a moment.')}</Alert>}
      <Button variant="primary" size="lg" fullWidth loading={pending} onClick={run}>{t('Agree and sign up again')}</Button>
      <LinkButton href="/" size="lg" full>{t('Keep it cancelled')}</LinkButton>
    </WaitlistState>
  );
}
