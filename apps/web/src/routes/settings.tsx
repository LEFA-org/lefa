import { Ban, Bell, ChevronDown, Link2, Lock, User } from 'lucide-react';
import { useEffect } from 'react';
import { useLoaderData } from 'react-router';
import { logoutOthers, revokeToken } from '@/actions/settings';
import Link from '@/components/Link';
import { BlockedList, NotificationPrefs, PasswordForm, ProfileForm, TokenForm } from '@/components/SettingsForms';
import { ActionButton } from '@/components/studio/ActionButton';
import { ThemeSwitch } from '@/components/ThemeControls';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRoot } from '@/lib/root';
import { FormSection, Tag } from '@/ui';
import { reasonLabel } from '@api/lib/reports';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/settings';

export const clientLoader = apiClientLoader<typeof load>('settings');
export { HydrateFallback } from '@/components/PageLoading';
// Figma A01: 왼쪽 세로 메뉴. Connected apps는 Litor 토큰 (이미 있어서 Later 표시 없이 연다)
const SECTIONS = [
  ['profile', 'Profile', User], ['account', 'Account & privacy', Lock], ['notifications', 'Notifications', Bell],
  ['blocked', 'Blocked & reports', Ban], ['connections', 'Connected apps', Link2],
] as const;
export const meta = ({ params }: { params: { section?: string } }) => {
  const s = SECTIONS.find(([k]) => k === params.section);
  return title(s ? `${s[1]} · Settings` : 'Settings');
};
type Data = Loaded<typeof load>;
type Tokens = Extract<Data, { section: 'connections' }>['tokens'];
type Reports = Extract<Data, { section: 'blocked' }>['reports'];

export default function SettingsPage() {
  const d = useLoaderData<typeof clientLoader>();
  const { theme } = useRoot();
  const section = d.section;
  const label = SECTIONS.find(([k]) => k === section)?.[1] ?? 'Settings';
  // 휴대폰에서는 메뉴가 가로로 흐른다 — 고른 칸이 보이게
  useEffect(() => { document.querySelector('.lf-setnav__item[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [section]);
  return (
    <main className="lf-page lf-settings">
      <nav className="lf-settings__nav lf-setnav" aria-label="Settings">
        <h1 className="lf-title" style={{ fontSize: 20, marginBottom: 8 }}>Settings</h1>
        {SECTIONS.map(([k, l, I]) => (
          <Link key={k} href={`/settings/${k}`} className="lf-setnav__item" aria-current={section === k ? 'page' : undefined}><I size={16} aria-hidden />{l}</Link>
        ))}
      </nav>
      <div className="lf-stack lf-settings__body" style={{ gap: 20, minWidth: 0 }}>
        <h2 className="lf-title lf-settings__title">{label}</h2>
        {d.section === 'profile' && <section className="lf-panel"><FormSection title="Public profile" description="How you appear on Lefa."><ProfileForm p={d.profile} projects={d.projects} /></FormSection></section>}
        {d.section === 'account' && (
          <section className="lf-panel lf-stack" style={{ gap: 32 }}>
            <FormSection title="Appearance" description="System follows your device’s light or dark setting."><div><ThemeSwitch initial={theme} /></div></FormSection>
            <FormSection title="Email" description="Used to log in and for password resets."><p style={{ fontSize: 14 }}>{d.email}{d.google && <span className="lf-caption"> · Google sign-in connected</span>}</p></FormSection>
            <FormSection title="Password"><PasswordForm /></FormSection>
            <FormSection title="Sessions" description="Log out everywhere except this browser."><div><ActionButton action={logoutOthers}>Log out other devices</ActionButton></div></FormSection>
          </section>
        )}
        {d.section === 'notifications' && <NotificationPrefs prefs={d.prefs} />}
        {d.section === 'blocked' && (
          <>
            <section className="lf-panel"><FormSection title="Blocked people" description="They can’t follow you or comment on your work, and you won’t see their posts."><BlockedList blocked={d.blocked} /></FormSection></section>
            <section className="lf-panel"><FormSection title="Your reports" description="What you reported and where it stands. Reports are private."><ReportList reports={d.reports} /></FormSection></section>
          </>
        )}
        {d.section === 'connections' && <section className="lf-panel"><Connections tokens={d.tokens} /></section>}
      </div>
    </main>
  );
}

const STATUS = { open: ['In review', 'info'], reviewed: ['Action taken', 'success'], dismissed: ['No action', 'neutral'] } as const;

function ReportList({ reports }: { reports: Reports }) {
  if (!reports.length) return <p className="lf-caption">You haven’t reported anything. Use “Report” in a post, project or profile menu when something breaks the rules.</p>;
  return (
    <ul className="lf-blocklist">{reports.map((r) => {
      const [s, tone] = STATUS[r.status];
      const what = r.label ?? 'No longer available';
      return (
        <li key={r.id} className="lf-row" style={{ gap: 12 }}>
          <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}>
            <span className="lf-clamp1" style={{ fontSize: 14, fontWeight: 500 }}>{r.href ? <Link href={r.href}>{what}</Link> : what}</span>
            <span className="lf-caption">{r.kind[0]!.toUpperCase() + r.kind.slice(1)} · {reasonLabel(r.reason)} · {timeAgo(r.createdAt)}</span>
          </span>
          <Tag color={tone}>{s}</Tag>
        </li>
      );
    })}</ul>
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
