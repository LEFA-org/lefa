'use client';
import { apiFetch } from '@/lib/client';

export function LogoutButton() {
  return (
    <button type="button" className="site-menu__item" onClick={async () => {
      await apiFetch('/auth/logout', { body: {} }).catch(() => {});
      window.location.href = '/';
    }}>로그아웃</button>
  );
}
