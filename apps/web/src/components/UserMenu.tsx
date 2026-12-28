import { ClipboardList, LayoutDashboard, LogOut, MessageSquarePlus, Package, Settings, User } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { DropdownMenu, MenuItem, MenuSeparator } from 'ultima-ds';
import { logout } from '@/actions/auth';
import { clearMediaQueue } from '@/lib/media/queue';
import type { Viewer } from '@api/lib/auth';
import type { ThemePref } from '@api/lib/theme';
import { profileHref, viewerRef } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { LanguageMenuItems } from './LanguageControls';
import { ThemeMenuItems } from './ThemeControls';
import { CreatorAvatar } from './CreatorChip';
import { setTutorialStep } from '@/lib/tutorial-state';

export function UserMenu({ viewer, theme }: { viewer: Viewer; theme: ThemePref }) {
  const router = useRouter(); const { commerce } = useRoot(); const t = useT();
  return (
    <DropdownMenu aria-label={t('Account')} width={220} trigger={<button type="button" aria-label={t('Account')} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', borderRadius: 99 }}><CreatorAvatar c={viewerRef(viewer)} size="md" /></button>}>
      <MenuItem icon={<User size={16} />} onClick={() => router.push(profileHref(viewerRef(viewer)))}>{t('Your profile')}</MenuItem>
      {/* E4: Studio로 가는 길 (휴대폰 아래 탭은 늘리지 않는다 — 휴대폰은 내 프로필 화면의 메뉴에 있다) */}
      <MenuItem icon={<LayoutDashboard size={16} />} onClick={() => router.push('/studio')}>{t('Studio')}</MenuItem>
      {commerce && <MenuItem icon={<Package size={16} />} onClick={() => router.push('/orders')}>{t('Orders')}</MenuItem>}
      {viewer.role === 'staff' && <MenuItem icon={<ClipboardList size={16} />} onClick={() => router.push('/ops')}>{t('Ops')}</MenuItem>}
      <MenuItem icon={<MessageSquarePlus size={16} />} onClick={() => router.push('/feedback')}>{t('My Feedback')}</MenuItem>
      <MenuItem icon={<Settings size={16} />} onClick={() => router.push('/settings/profile')}>{t('Settings')}</MenuItem>
      <MenuSeparator />
      <div className="lf-menu-label">{t('Theme')}</div>
      <ThemeMenuItems initial={theme} />
      <MenuSeparator />
      <div className="lf-menu-label">{t('Language')}</div>
      <LanguageMenuItems />
      <MenuSeparator />
      <MenuItem icon={<LogOut size={16} />} onClick={async () => { await logout(); clearMediaQueue(); setTutorialStep(null); router.push('/explore'); router.refresh(); }}>{t('Log out')}</MenuItem>
    </DropdownMenu>
  );
}
