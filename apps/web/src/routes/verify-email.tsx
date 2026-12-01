import { useLoaderData } from 'react-router';
import { LinkButton } from '@/components/LinkButton';
import { Logo } from '@/components/Logo';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/verify-email';

export const loader = apiLoader<typeof load>('verify-email');
export const meta = () => title('Confirm your email');

export default function VerifyEmail() {
  const { result, signedIn } = useLoaderData<typeof loader>(); const t = useT();
  return (
    <div className="lf-auth__card">
      <Logo />
      {result === 'verified' ? (
        <>
          <h1 className="lf-title" style={{ fontSize: 24 }}>{t('Your email is confirmed')}</h1>
          <p className="lf-caption">{t('Thanks — this address is now confirmed for your Lefa account.')}</p>
          <LinkButton href="/explore" variant="primary" size="lg" full>{t('Go to Lefa')}</LinkButton>
        </>
      ) : (
        <>
          <h1 className="lf-title" style={{ fontSize: 24 }}>{t('This link has expired')}</h1>
          <p className="lf-caption">{t('Confirmation links work once and for 3 days.')} {signedIn ? t('Send a new one from your account settings.') : t('Log in to send a new one.')}</p>
          <LinkButton href={signedIn ? '/settings/account' : '/login?next=%2Fsettings%2Faccount'} variant="primary" size="lg" full>{signedIn ? t('Open settings') : t('Log in')}</LinkButton>
        </>
      )}
    </div>
  );
}
