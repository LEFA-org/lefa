// /apply/status?token= — 신청 상태 · 철회 (승인 시안 11-3 · 12c). 토큰이 없으면 상태 링크를 메일로 받는 폼. 링크를 열기만 해서는 철회되지 않는다
import { useLoaderData, useSearchParams, type LoaderFunctionArgs } from 'react-router';
import { ApplyStatus } from '@/components/cbt-apply/ApplyStatus';
import { WaitlistShell } from '@/components/waitlist/WaitlistShell';
import { apiFetch } from '@/lib/api.server';
import { title } from '@/lib/meta';
import type { load as loadInfo } from '@api/loaders/cbt-apply';
import type { load as loadStatus } from '@api/loaders/cbt-apply-status';

export async function loader({ request }: LoaderFunctionArgs) {
  // 새 신청을 받는 화면(cbt-apply)은 스위치가 꺼지면 404다 — 그래도 상태 확인 · 철회는 열려 있어야 하므로 없어도 그린다
  const [info, status] = await Promise.all([
    apiFetch<Awaited<ReturnType<typeof loadInfo>>>('cbt-apply', request).catch(() => null),
    apiFetch<Awaited<ReturnType<typeof loadStatus>>>('cbt-apply-status', request),
  ]);
  return { info, status };
}
// 주소에 토큰이 있다: 캐시하지 않고, 다른 곳으로 주소를 새지 않게 한다
export const headers = () => ({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
export const meta = () => [...title('Your application'), { name: 'robots', content: 'noindex' }];

export default function CbtApplyStatus() {
  const { info, status } = useLoaderData<typeof loader>();
  const token = useSearchParams()[0].get('token');
  // 문의처 · 링크 기간: 신청 화면 데이터가 있으면 그것, 없으면(스위치가 꺼진 때) 상태 화면 데이터가 같이 주는 값
  const extra = status as { contact?: string; linkDays?: number };
  const contact = info?.contact ?? extra.contact ?? '';
  const linkDays = info?.linkDays ?? extra.linkDays ?? 0;
  return (
    <WaitlistShell contact={contact}>
      <ApplyStatus token={token} status={status} contact={contact} linkDays={linkDays} canApply={!!info?.open} />
    </WaitlistShell>
  );
}
