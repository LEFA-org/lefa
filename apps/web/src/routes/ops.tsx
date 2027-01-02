import { Outlet, useLoaderData } from 'react-router';
import { TestModeBanner } from '@/components/commerce/Bits';
import { activeItem, navGroups, subLabel } from '@/components/ops/nav';
import { OpsShell } from '@/components/ops/Shell';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { usePathname } from '@/lib/navigation';
import type { load } from '@api/loaders/ops';
import '@/styles/cbt-access.css';

export const clientLoader = apiClientLoader<typeof load>('ops');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Ops');

// 새 화면(Today · Testers · Inbox)은 자기 제목 · 칸을 그린다. 그 밖의 옛 화면은 같은 틀 안에서 제목 하나만 더 얹는다 (기능 · 주소는 그대로)
const OWN = /^\/ops(\/(testers|inbox)(\/.*)?)?$/;

// 운영 화면 — staff만. 공급업체 · 원가 같은 내부 정보는 여기서만 보인다. 견적 · 주문 · 공급 · 결제는 직접 판매가 켜져 있을 때만
export default function OpsLayout() {
  const path = usePathname(); const { commerce, badges } = useLoaderData<typeof clientLoader>();
  const own = OWN.test(path);
  const label = subLabel(path) ?? activeItem(path, navGroups(commerce))?.item.label ?? 'Ops';
  return (
    <OpsShell commerce={commerce} badges={badges}>
      {own ? <Outlet /> : (
        <div className="ops-legacy">
          <div className="ops-titlebar"><h1 className="ops-h1">{label}</h1><span className="ops-meta">Staff only</span></div>
          {commerce && /^\/ops\/(quotes|orders|suppliers|payments)/.test(path) && <TestModeBanner />}
          <Outlet />
        </div>
      )}
    </OpsShell>
  );
}
