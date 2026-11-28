import type { Metadata } from 'next';
import Link from 'next/link';
import { LoginForm } from '@/components/AuthForms';
import { Logo } from '@/components/Logo';
import { safeNext } from '@/lib/auth';
import { returnContext } from '@/lib/queries/returnContext';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const ctx = await returnContext(next);
  return (
    <div className="lf-auth__card">
      <Link href="/explore" aria-label="Lefa home"><Logo /></Link>
      <h1 className="lf-title" style={{ fontSize: 24 }}>Log in</h1>
      {ctx && (
        <div className="lf-auth__return">
          {ctx.image && <img src={ctx.image} alt="" width={40} height={40} style={{ borderRadius: 8, objectFit: 'cover' }} />}
          <div><div style={{ fontWeight: 500, fontSize: 14 }}>{ctx.title}</div>{ctx.detail && <div className="lf-caption">{ctx.detail}</div>}</div>
        </div>
      )}
      <LoginForm next={next} />
    </div>
  );
}
