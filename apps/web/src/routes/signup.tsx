import { SignupForm } from '@/components/AuthForms';
import Link from '@/components/Link';
import { Logo } from '@/components/Logo';
import { title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { safeNext } from '@api/lib/redirect';

export const meta = () => title('Sign up');

export default function SignupPage() {
  const next = safeNext(useSearchParams().get('next') ?? undefined);
  return (
    <div className="lf-auth__card">
      <Link href="/explore" aria-label="Lefa home"><Logo /></Link>
      <h1 className="lf-title" style={{ fontSize: 24 }}>Create your account</h1>
      <p className="lf-muted" style={{ fontSize: 14 }}>Share builds, follow creators and talk about models in 3D.</p>
      <SignupForm next={next} />
    </div>
  );
}
