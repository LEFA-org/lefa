import { Alert, Button, Panel } from '@lefa/ui';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { isStaff } from './api';
import { useAuth } from './auth';
import { AuditPage } from './pages/Audit';
import { BuildIssuesPage } from './pages/BuildIssues';
import { KitsOpsPage } from './pages/KitsOps';
import { PaymentsPage } from './pages/Payments';
import { SalesReviewPage } from './pages/SalesReview';
import { CaseDetailPage } from './pages/CaseDetail';
import { CasesPage } from './pages/Cases';
import { EditorialPage } from './pages/Editorial';
import { EditorialEditPage } from './pages/EditorialEdit';
import { FeaturedPage } from './pages/Featured';
import { LoginPage } from './pages/Login';
import { PartsDataPage } from './pages/PartsData';
import { ReleaseDetailPage } from './pages/ReleaseDetail';
import { ReleasesPage } from './pages/Releases';
import { RightsPage } from './pages/Rights';

const NAV = [
  { to: '/cases', label: '신고 큐' },
  { to: '/rights', label: '권리 검토' },
  { to: '/releases', label: '릴리즈 검토' },
  { to: '/build-issues', label: '조립 문제' },
  { to: '/sales', label: '판매 심사' },
  { to: '/payments', label: '결제·정산' },
  { to: '/kits', label: '키트 운영' },
  { to: '/editorial', label: '매거진' },
  { to: '/featured', label: '추천 큐레이션' },
  { to: '/parts', label: '부품 데이터' },
  { to: '/audit', label: '감사 로그' },
];

export function App() {
  const { me, ready, logout } = useAuth();
  if (!ready) return <p className="lefa-container ops-main lefa-muted">불러오는 중…</p>;
  if (!me) return <LoginPage />;

  return (
    <>
      <header className="ops-top">
        <div className="lefa-container">
          <div className="ops-top__bar">
            <a className="ops-brand" href="/">LEFA <span>Ops</span></a>
            <div className="ops-user">
              <span className="ops-user__handle" title={me.user.email}>@{me.profile.handle}</span>
              <Button variant="secondary" size="sm" onClick={() => void logout()}>로그아웃</Button>
            </div>
          </div>
          {isStaff(me) && (
            <nav className="ops-nav" aria-label="운영 메뉴">
              {NAV.map((n) => <NavLink key={n.to} to={n.to}>{n.label}</NavLink>)}
            </nav>
          )}
        </div>
      </header>
      <main className="lefa-container ops-main">
        {isStaff(me) ? (
          <Routes>
            <Route path="/" element={<Navigate to="/cases" replace />} />
            <Route path="/cases" element={<CasesPage />} />
            <Route path="/cases/:id" element={<CaseDetailPage />} />
            <Route path="/rights" element={<RightsPage />} />
            <Route path="/releases" element={<ReleasesPage />} />
            <Route path="/releases/:id" element={<ReleaseDetailPage />} />
            <Route path="/editorial" element={<EditorialPage />} />
            <Route path="/editorial/:id" element={<EditorialEditPage />} />
            <Route path="/featured" element={<FeaturedPage />} />
            <Route path="/parts" element={<PartsDataPage />} />
            <Route path="/build-issues" element={<BuildIssuesPage />} />
            <Route path="/sales" element={<SalesReviewPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/kits" element={<KitsOpsPage />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="*" element={<Navigate to="/cases" replace />} />
          </Routes>
        ) : (
          <Panel>
            <h1>권한이 없습니다</h1>
            <Alert tone="warning">
              운영 대시보드는 검토자(moderator) 또는 관리자(admin) 역할이 있는 계정만 사용할 수 있습니다. 현재 계정: {me.user.email}
            </Alert>
          </Panel>
        )}
      </main>
    </>
  );
}
