import { ClipboardList, LogOut, Package, Settings, User } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { DropdownMenu, MenuItem, MenuSeparator } from 'ultima-ds';
import { logout } from '@/actions/auth';
import type { Viewer } from '@api/lib/auth';
import type { ThemePref } from '@api/lib/theme';
import { viewerRef } from '@api/lib/view';
import { ThemeMenuItems } from './ThemeControls';
import { CreatorAvatar } from './CreatorChip';

export function UserMenu({ viewer, theme }: { viewer: Viewer; theme: ThemePref }) {
  const router = useRouter(); const { commerce } = useRoot();
  return (
    <DropdownMenu aria-label="Account" width={220} trigger={<button type="button" aria-label="Account" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', borderRadius: 99 }}><CreatorAvatar c={viewerRef(viewer)} size="md" /></button>}>
      <MenuItem icon={<User size={16} />} onClick={() => router.push(viewer.handle ? `/@${viewer.handle}` : '/settings/profile')}>Your profile</MenuItem>
      {commerce && <MenuItem icon={<Package size={16} />} onClick={() => router.push('/orders')}>Orders</MenuItem>}
      {commerce && viewer.role === 'staff' && <MenuItem icon={<ClipboardList size={16} />} onClick={() => router.push('/ops')}>Ops</MenuItem>}
      <MenuItem icon={<Settings size={16} />} onClick={() => router.push('/settings/profile')}>Settings</MenuItem>
      <MenuSeparator />
      <div className="lf-menu-label">Theme</div>
      <ThemeMenuItems initial={theme} />
      <MenuSeparator />
      <MenuItem icon={<LogOut size={16} />} onClick={async () => { await logout(); router.push('/explore'); router.refresh(); }}>Log out</MenuItem>
    </DropdownMenu>
  );
}
