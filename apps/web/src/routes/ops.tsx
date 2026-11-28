import { Outlet } from 'react-router';
import { TestModeBanner } from '@/components/commerce/Bits';
import { NavLink } from '@/components/NavLink';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops';

export const clientLoader = apiClientLoader<typeof load>('ops');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Ops');

// 운영 화면 — staff만. 공급업체 · 원가 같은 내부 정보는 여기서만 보인다
export default function OpsLayout() {
  return (
    <main className="lf-page">
      <div className="lf-row lf-row--between" style={{ marginBottom: 12 }}><h1 className="lf-title">Ops</h1><span className="lf-caption">Staff only</span></div>
      <nav className="lf-opsnav" aria-label="Ops">
        <NavLink href="/ops/quotes" match="/ops/quotes">Quotes</NavLink>
        <NavLink href="/ops/orders" match="/ops/orders">Orders</NavLink>
        <NavLink href="/ops/suppliers" match="/ops/suppliers">Suppliers</NavLink>
      </nav>
      <TestModeBanner />
      <Outlet />
    </main>
  );
}
