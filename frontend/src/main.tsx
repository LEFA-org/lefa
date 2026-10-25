import 'wanted-sans/fonts/webfonts/variable/split/WantedSansVariable.css';
import '@lefa/ui/styles.css';
import './app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { Layout } from './Layout';
import { AppDataProvider } from './lib/api';
import { Admin } from './pages/Admin';
import { Alerts } from './pages/Alerts';
import { Collections } from './pages/Collections';
import { Create } from './pages/Create';
import { CreationPage } from './pages/Creation';
import { CreatorPage } from './pages/Creator';
import { ArticlePage } from './pages/explore/Article';
import { Editorial } from './pages/explore/EditorialList';
import { Explore } from './pages/explore/Explore';
import { Home } from './pages/Home';
import { Legal } from './pages/legal/LegalIndex';
import { PolicyPage } from './pages/legal/Policy';
import { Report } from './pages/legal/Report';
import { Track } from './pages/legal/Track';
import { Litor } from './pages/Litor';
import { Login } from './pages/Login';
import { NotFound } from './pages/NotFound';
import { Parts } from './pages/Parts';
import { PartDetail } from './pages/parts/PartDetail';
import { Prepare } from './pages/Prepare';
import { Plan } from './pages/workshop/Plan';
import { BuildMode } from './pages/workshop/BuildMode';
import { IssueDetail } from './pages/IssueDetail';
import { StudioIssues } from './pages/studio/StudioIssues';
import { StudioAnalytics } from './pages/studio/StudioAnalytics';
import { StudioLitor } from './pages/studio/StudioLitor';
import { StudioSales } from './pages/studio/StudioSales';
import { Checkout } from './pages/commerce/Checkout';
import { Order } from './pages/commerce/Order';
import { SandboxPay } from './pages/commerce/SandboxPay';
import { Kit } from './pages/kits/Kit';
import { KitCheckout } from './pages/kits/KitCheckout';
import { Search } from './pages/Search';
import { Settings } from './pages/Settings';
import { Signup } from './pages/Signup';
import { Studio } from './pages/studio/Studio';
import { StudioCreation } from './pages/studio/StudioCreation';
import { StudioRelease } from './pages/studio/StudioRelease';
import { WorkshopTab } from './pages/Workshop';

// IA (PRD S0 §3): Explore / Parts / Litor at the top, Creation as the hub, Workshop/Studio per user.
const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/explore', element: <Explore /> },
      { path: '/explore/editorial', element: <Editorial /> },
      { path: '/explore/editorial/:slug', element: <ArticlePage /> },
      { path: '/search', element: <Search /> },
      { path: '/creations/:slug', element: <CreationPage /> },
      { path: '/creations/:slug/prepare', element: <Prepare /> },
      { path: '/creators/:handle', element: <CreatorPage /> },
      { path: '/parts', element: <Parts /> },
      { path: '/parts/collections', element: <Collections /> },
      { path: '/parts/:partId', element: <PartDetail /> },
      { path: '/litor', element: <Litor /> },
      { path: '/create', element: <Create /> },
      { path: '/studio', element: <Studio /> },
      { path: '/studio/sales', element: <StudioSales /> },
      { path: '/studio/litor', element: <StudioLitor /> },
      { path: '/studio/:id', element: <StudioCreation /> },
      { path: '/studio/:id/releases/:releaseId', element: <StudioRelease /> },
      { path: '/studio/:id/issues', element: <StudioIssues /> },
      { path: '/studio/:id/analytics', element: <StudioAnalytics /> },
      { path: '/workshop', element: <Navigate to="/workshop/saved" replace /> },
      { path: '/workshop/plans/:id', element: <Plan /> },
      { path: '/workshop/builds/:id', element: <BuildMode /> },
      { path: '/issues/:id', element: <IssueDetail /> },
      { path: '/checkout/:listingId', element: <Checkout /> },
      { path: '/kits/:sku', element: <Kit /> },
      { path: '/kits/:sku/checkout', element: <KitCheckout /> },
      { path: '/pay/sandbox/:orderId', element: <SandboxPay /> },
      { path: '/orders/:id', element: <Order /> },
      { path: '/workshop/:tab', element: <WorkshopTab /> },
      { path: '/alerts', element: <Alerts /> },
      { path: '/settings', element: <Settings /> },
      { path: '/login', element: <Login /> },
      { path: '/signup', element: <Signup /> },
      { path: '/legal', element: <Legal /> },
      { path: '/legal/report', element: <Report /> },
      { path: '/legal/report/track', element: <Track /> },
      { path: '/legal/:doc', element: <PolicyPage /> },
      { path: '/admin', element: <Admin /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppDataProvider>
      <RouterProvider router={router} />
    </AppDataProvider>
  </StrictMode>,
);
