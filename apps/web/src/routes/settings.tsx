import { ChevronDown } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { logoutOthers, revokeToken } from '@/actions/settings';
import { LinkButton } from '@/components/LinkButton';
import { PasswordForm, ProfileForm, TokenForm } from '@/components/SettingsForms';
import { ActionButton } from '@/components/studio/ActionButton';
import { ThemeSwitch } from '@/components/ThemeControls';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRoot } from '@/lib/root';
import { FormSection } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/settings';

export const clientLoader = apiClientLoader<typeof load>('settings');
export { HydrateFallback } from '@/components/PageLoading';
const SECTIONS = [['profile', 'Profile'], ['account', 'Account'], ['connections', 'Connections']] as const;
export const meta = ({ params }: { params: { section?: string } }) => {
  const s = SECTIONS.find(([k]) => k === params.section);
  return title(s ? `${s[1]} settings` : 'Settings');
};
type Tokens = Extract<Loaded<typeof load>, { section: 'connections' }>['tokens'];

export default function SettingsPage() {
  const d = useLoaderData<typeof clientLoader>();
  const { theme } = useRoot();
  const section = d.section;
  return (
    <main className="lf-page lf-settings">
      <nav className="lf-settings__nav" aria-label="Settings">
        <h1 className="lf-title" style={{ fontSize: 20, marginBottom: 8 }}>Settings</h1>
        {SECTIONS.map(([k, l]) => <LinkButton key={k} href={`/settings/${k}`} variant={section === k ? 'soft' : 'ghost'} aria-current={section === k ? 'page' : undefined}>{l}</LinkButton>)}
      </nav>
      <div className="lf-stack" style={{ gap: 32, minWidth: 0 }}>
        {d.section === 'profile' && <FormSection title="Profile" description="How you appear on Lefa."><ProfileForm p={d.profile} /></FormSection>}
        {section === 'account' && (
          <>
            <FormSection title="Appearance" description="System follows your device’s light or dark setting."><div><ThemeSwitch initial={theme} /></div></FormSection>
            <FormSection title="Email" description="Used to log in and for password resets."><p style={{ fontSize: 14 }}>{d.email}</p></FormSection>
            <FormSection title="Password"><PasswordForm /></FormSection>
            <FormSection title="Sessions" description="Log out everywhere except this browser."><div><ActionButton action={logoutOthers}>Log out other devices</ActionButton></div></FormSection>
          </>
        )}
        {d.section === 'connections' && <Connections tokens={d.tokens} />}
      </div>
    </main>
  );
}

function Connections({ tokens }: { tokens: Tokens }) {
  // 이 화면은 브라우저에서만 그린다 — 보이는 주소 그대로 (프록시 뒤의 API 주소가 아니라)
  const origin = window.location.origin;
  return (
    <FormSection title="Litor" description="Publish new versions straight from Litor, and bring pinned comments back into it. Create a personal token, then use it from Litor or the lefa command.">
      <div className="lf-stack" style={{ gap: 20 }}>
        <TokenForm origin={origin} />
        {tokens.length > 0 && (
          <table className="lf-table">
            <thead><tr><th>Name</th><th>Token</th><th>Last used</th><th /></tr></thead>
            <tbody>{tokens.map((t) => (
              <tr key={t.id}><td>{t.name}</td><td><code className="lf-code">{t.prefix}…</code></td><td className="lf-caption">{t.lastUsedAt ? timeAgo(t.lastUsedAt.toISOString()) : 'Never'}</td>
                <td style={{ textAlign: 'right' }}><ActionButton variant="ghost" confirm={`Revoke “${t.name}”? Anything using it stops working.`} action={revokeToken.bind(null, t.id)}>Revoke</ActionButton></td></tr>
            ))}</tbody>
          </table>
        )}
        <details className="lf-panel lf-details">
          <summary>API reference<ChevronDown size={16} aria-hidden /></summary>
          <pre className="lf-code" style={{ whiteSpace: 'pre-wrap', marginTop: 12 }}>{`Authorization: Bearer <token>

GET  ${origin}/api/litor/v1/projects
POST ${origin}/api/litor/v1/projects/<id>/revisions   multipart: file, label?, current?=false
GET  ${origin}/api/litor/v1/projects/<id>/revisions?id=<revision id>
GET  ${origin}/api/litor/v1/projects/<id>/feedback[?revision=N]`}</pre>
        </details>
      </div>
    </FormSection>
  );
}
