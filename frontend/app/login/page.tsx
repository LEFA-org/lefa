import { redirect } from 'next/navigation';
import { Panel } from '@lefa/ui';
import { AuthForm } from '@/components/AuthForm';
import { getMe } from '@/lib/api';
import { safeNext } from '@/lib/safe-next';

export const metadata = { title: '로그인' };

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const next = safeNext((await searchParams).next);
  if (await getMe()) redirect(next);
  return (
    <div className="auth-box">
      <Panel>
        <h1>로그인</h1>
        <AuthForm mode="login" next={next} />
      </Panel>
    </div>
  );
}
