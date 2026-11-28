import { Outlet } from 'react-router';

export default function AuthLayout() {
  return <main className="lf-auth"><Outlet /></main>;
}

export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
