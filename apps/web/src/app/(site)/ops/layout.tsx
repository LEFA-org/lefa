import type { ReactNode } from 'react';
import { TestModeBanner } from '@/components/commerce/Bits';
import { NavLink } from '@/components/NavLink';
import { requireStaff } from '@/lib/auth';

// 운영 화면 — staff만. 공급업체 · 원가 같은 내부 정보는 여기서만 보인다
export default async function OpsLayout({ children }: { children: ReactNode }) {
  await requireStaff();
  return (
    <main className="lf-page">
      <div className="lf-row lf-row--between" style={{ marginBottom: 12 }}><h1 className="lf-title">Ops</h1><span className="lf-caption">Staff only</span></div>
      <nav className="lf-opsnav" aria-label="Ops">
        <NavLink href="/ops/quotes" match="/ops/quotes">Quotes</NavLink>
        <NavLink href="/ops/orders" match="/ops/orders">Orders</NavLink>
        <NavLink href="/ops/suppliers" match="/ops/suppliers">Suppliers</NavLink>
      </nav>
      <TestModeBanner />
      {children}
    </main>
  );
}
