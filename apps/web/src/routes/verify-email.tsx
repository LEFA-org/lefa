import { useLoaderData } from 'react-router';
import { LinkButton } from '@/components/LinkButton';
import { Logo } from '@/components/Logo';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/verify-email';

export const loader = apiLoader<typeof load>('verify-email');
export const meta = () => title('Confirm your email');

export default function VerifyEmail() {
  const { result, signedIn } = useLoaderData<typeof loader>();
  return (
    <div className="lf-auth__card">
      <Logo />
      {result === 'verified' ? (
        <>
          <h1 className="lf-title" style={{ fontSize: 24 }}>Your email is confirmed</h1>
          <p className="lf-caption">Thanks — this address is now confirmed for your Lefa account.</p>
          <LinkButton href="/explore" variant="primary" size="lg" full>Go to Lefa</LinkButton>
        </>
      ) : (
        <>
          <h1 className="lf-title" style={{ fontSize: 24 }}>This link has expired</h1>
          <p className="lf-caption">Confirmation links work once and for 3 days. {signedIn ? 'Send a new one from your account settings.' : 'Log in to send a new one.'}</p>
          <LinkButton href={signedIn ? '/settings/account' : '/login?next=%2Fsettings%2Faccount'} variant="primary" size="lg" full>{signedIn ? 'Open settings' : 'Log in'}</LinkButton>
        </>
      )}
    </div>
  );
}
