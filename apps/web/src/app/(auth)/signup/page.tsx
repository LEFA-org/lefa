import type { Metadata } from 'next';
import Link from 'next/link';
import { SignupForm } from '@/components/AuthForms';
import { Logo } from '@/components/Logo';
import { safeNext } from '@/lib/auth';

export const metadata: Metadata = { title: 'Sign up' };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  return (
    <div className="lf-auth__card">
      <Link href="/explore" aria-label="Lefa home"><Logo /></Link>
      <h1 className="lf-title" style={{ fontSize: 24 }}>Create your account</h1>
      <p className="lf-muted" style={{ fontSize: 14 }}>Share builds, follow creators and talk about models in 3D.</p>
      <SignupForm next={next} />
    </div>
  );
}
