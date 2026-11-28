'use client';
import { LogOut, Settings, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { DropdownMenu, MenuItem, MenuSeparator } from 'ultima-ds';
import { logout } from '@/app/(auth)/actions';
import type { Viewer } from '@/lib/auth';
import { viewerRef } from '@/lib/view';
import { CreatorAvatar } from './CreatorChip';

export function UserMenu({ viewer }: { viewer: Viewer }) {
  const router = useRouter();
  return (
    <DropdownMenu aria-label="Account" width={220} trigger={<button type="button" aria-label="Account" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', borderRadius: 99 }}><CreatorAvatar c={viewerRef(viewer)} size="md" /></button>}>
      <MenuItem icon={<User size={16} />} onClick={() => router.push(viewer.handle ? `/@${viewer.handle}` : '/settings/profile')}>Your profile</MenuItem>
      <MenuItem icon={<Settings size={16} />} onClick={() => router.push('/settings/profile')}>Settings</MenuItem>
      <MenuSeparator />
      <MenuItem icon={<LogOut size={16} />} onClick={async () => { await logout(); router.push('/explore'); router.refresh(); }}>Log out</MenuItem>
    </DropdownMenu>
  );
}
