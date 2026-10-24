import { redirect } from 'next/navigation';
import { Panel } from '@lefa/ui';
import { AuthForm } from '@/components/AuthForm';
import { getMe } from '@/lib/api';
import { safeNext } from '@/lib/safe-next';

export const metadata = { title: '가입하기' };

export default async function Signup({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const next = safeNext((await searchParams).next);
  if (await getMe()) redirect(next);
  return (
    <div className="auth-box">
      <Panel>
        <h1>가입하기</h1>
        <AuthForm mode="signup" next={next} />
      </Panel>
    </div>
  );
}
