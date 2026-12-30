import { Outlet, useLoaderData } from 'react-router';
import { TestModeBanner } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { usePathname } from '@/lib/navigation';
import type { load } from '@api/loaders/ops';

export const clientLoader = apiClientLoader<typeof load>('ops');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Ops');

// 신고 · Founding 신청 · 혜택 · 피드백(S2) · 지원 · 퍼널(GLB-10) · Media Lab(IA-22) · CBT 참여자 · 공개 검토 · 대기자 · 감사 로그는 늘, 견적 · 주문 · 공급 · 결제는 직접 판매가 켜져 있을 때만
const TABS = [['/ops/reports', 'Reports'], ['/ops/applications', 'Applications'], ['/ops/entitlements', 'Entitlements'], ['/ops/feedback', 'Feedback'], ['/ops/support', 'Support'], ['/ops/funnel', 'Funnel'], ['/ops/media', 'Media'], ['/ops/access', 'Access'], ['/ops/publications', 'Publications'], ['/ops/waitlist', 'Waitlist'], ['/ops/audit', 'Audit log']] as const;
const COMMERCE_TABS = [['/ops/quotes', 'Quotes'], ['/ops/orders', 'Orders'], ['/ops/suppliers', 'Suppliers'], ['/ops/payments', 'Payments']] as const;

// 운영 화면 — staff만. 공급업체 · 원가 같은 내부 정보는 여기서만 보인다
export default function OpsLayout() {
  const path = usePathname(); const { commerce } = useLoaderData<typeof clientLoader>();
  return (
    <main className="lf-page">
      <div className="lf-row lf-row--between" style={{ marginBottom: 16, alignItems: 'flex-end' }}><h1 className="lf-title">Ops</h1><span className="lf-caption">Staff only</span></div>
      <nav className="lf-cm-opstabs" aria-label="Ops">
        {[...TABS, ...(commerce ? COMMERCE_TABS : [])].map(([href, label]) => <Link key={href} href={href} aria-current={path === href || path.startsWith(`${href}/`) ? 'page' : undefined}>{label}</Link>)}
      </nav>
      {commerce && path.match(/^\/ops\/(quotes|orders|suppliers|payments)/) && <TestModeBanner />}
      <Outlet />
    </main>
  );
}
