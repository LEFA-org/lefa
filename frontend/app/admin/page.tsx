import { notFound, redirect } from 'next/navigation';
import { getMe } from '@/lib/api';

/** Ops console lives in the separate dashboard app. Non-staff get a plain 404 (existence not revealed). */
export default async function Admin() {
  const me = await getMe();
  if (!me || !me.roles.some((r) => r === 'moderator' || r === 'admin')) notFound();
  redirect(process.env.NEXT_PUBLIC_DASHBOARD_URL ?? 'http://localhost:5174');
}
