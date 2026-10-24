import { useEffect } from 'react';
import { Loading } from '@/components/Loading';
import { useSession } from '@/lib/api';
import { NotFound } from './NotFound';

const DASHBOARD_URL = import.meta.env.VITE_DASHBOARD_URL ?? 'http://localhost:5174';

/** Ops console lives in the separate dashboard app. Non-staff get a plain 404 (existence not revealed). */
export function Admin() {
  const { me, ready } = useSession();
  const staff = !!me?.roles.some((r) => r === 'moderator' || r === 'admin');
  useEffect(() => { if (staff) window.location.replace(DASHBOARD_URL); }, [staff]);
  if (!ready || staff) return <Loading />;
  return <NotFound />;
}
