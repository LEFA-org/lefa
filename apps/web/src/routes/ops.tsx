import { Outlet, useLoaderData } from 'react-router';
import { TestModeBanner } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { usePathname, useRouter } from '@/lib/navigation';
import { NativeSelect } from '@/ui';
import '@/styles/cbt-access.css';
import type { load } from '@api/loaders/ops';

export const clientLoader = apiClientLoader<typeof load>('ops');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Ops');

// 신고 · Founding 신청 · 혜택 · 피드백(S2) · 지원 · 퍼널(GLB-10) · Media Lab(IA-22) · CBT 참여자 · 공개 검토 · 대기자 · 감사 로그는 늘, 견적 · 주문 · 공급 · 결제는 직접 판매가 켜져 있을 때만
const TABS = [['/ops/reports', 'Reports'], ['/ops/applications', 'Applications'], ['/ops/entitlements', 'Entitlements'], ['/ops/feedback', 'Feedback'], ['/ops/support', 'Support'], ['/ops/funnel', 'Funnel'], ['/ops/media', 'Media'], ['/ops/audit', 'Audit log'], ['/ops/access', 'Access'], ['/ops/publications', 'Publication'], ['/ops/waitlist', 'Waitlist'], ['/ops/launch', 'Launch']] as const;
const COMMERCE_TABS = [['/ops/quotes', 'Quotes'], ['/ops/orders', 'Orders'], ['/ops/suppliers', 'Suppliers'], ['/ops/payments', 'Payments']] as const;

// 운영 화면 — staff만. 공급업체 · 원가 같은 내부 정보는 여기서만 보인다
export default function OpsLayout() {
  const path = usePathname(); const { commerce } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  const tabs = [...TABS, ...(commerce ? COMMERCE_TABS : [])];
  const on = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <main className="lf-page">
      <div className="lf-row lf-row--between" style={{ marginBottom: 16, alignItems: 'flex-end' }}><h1 className="lf-title">Ops</h1><span className="lf-caption">Staff only</span></div>
      <nav className="lf-cm-opstabs lf-ops-tabs" aria-label="Ops">
        {tabs.map(([href, label]) => <Link key={href} href={href} aria-current={on(href) ? 'page' : undefined}>{label}</Link>)}
      </nav>
      <div className="lf-ops-select">
        <NativeSelect aria-label="Ops section" value={tabs.find(([href]) => on(href))?.[0] ?? ''} onChange={(e) => router.push(e.target.value)}>
          {tabs.map(([href, label]) => <option key={href} value={href}>{label}</option>)}
        </NativeSelect>
      </div>
      {commerce && path.match(/^\/ops\/(quotes|orders|suppliers|payments)/) && <TestModeBanner />}
      <Outlet />
    </main>
  );
}
