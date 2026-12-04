// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/settings.ts를 부른다)
import type * as M from '@api/actions/settings';
import { rpc } from '@/lib/api';
export type { SettingsState } from '@api/actions/settings';
export const { saveProfile, changePassword, requestDataExport, deleteMyAccount, logoutOthers, resendVerification, newToken, revokeToken, dismissNotYourProject, connectLitor, setNotificationPref, blockUser, unblockUser, reportContent, dismissHint, restoreHint, saveInterests, saveOnboarding } = rpc<typeof M>('settings');
