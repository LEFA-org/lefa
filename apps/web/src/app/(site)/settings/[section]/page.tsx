import { ChevronDown } from 'lucide-react';
import { cookies, headers } from 'next/headers';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { apiTokens, media, profiles } from '@lefa/db';
import { revokeToken, logoutOthers } from '@/app/actions/settings';
import { LinkButton } from '@/components/LinkButton';
import { PasswordForm, ProfileForm, TokenForm } from '@/components/SettingsForms';
import { ActionButton } from '@/components/studio/ActionButton';
import { ThemeSwitch } from '@/components/ThemeControls';
import { requireViewer } from '@/lib/auth';
import { db } from '@/lib/db';
import { mediaUrl } from '@/lib/storage';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';
import { timeAgo } from '@/lib/view';
import { FormSection } from '@/ui';

const SECTIONS = [['profile', 'Profile'], ['account', 'Account'], ['connections', 'Connections']] as const;
type Props = { params: Promise<{ section: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const section = (await params).section;
  const s = SECTIONS.find(([k]) => k === section);
  return { title: s ? `${s[1]} settings` : 'Settings' };
}

export default async function SettingsPage({ params }: Props) {
  const { section } = await params;
  if (!SECTIONS.some(([k]) => k === section)) notFound();
  const v = await requireViewer(`/settings/${section}`);
  return (
    <main className="lf-page lf-settings">
      <nav className="lf-settings__nav" aria-label="Settings">
        <h1 className="lf-title" style={{ fontSize: 20, marginBottom: 8 }}>Settings</h1>
        {SECTIONS.map(([k, l]) => <LinkButton key={k} href={`/settings/${k}`} variant={section === k ? 'soft' : 'ghost'} aria-current={section === k ? 'page' : undefined}>{l}</LinkButton>)}
      </nav>
      <div className="lf-stack" style={{ gap: 32, minWidth: 0 }}>
        {section === 'profile' && <ProfileSection userId={v.id} />}
        {section === 'account' && (
          <>
            <FormSection title="Appearance" description="System follows your device’s light or dark setting."><div><ThemeSwitch initial={parseTheme((await cookies()).get(THEME_COOKIE)?.value)} /></div></FormSection>
            <FormSection title="Email" description="Used to log in and for password resets."><p style={{ fontSize: 14 }}>{v.email}</p></FormSection>
            <FormSection title="Password"><PasswordForm /></FormSection>
            <FormSection title="Sessions" description="Log out everywhere except this browser."><div><ActionButton action={logoutOthers}>Log out other devices</ActionButton></div></FormSection>
          </>
        )}
        {section === 'connections' && <Connections userId={v.id} />}
      </div>
    </main>
  );
}

async function ProfileSection({ userId }: { userId: string }) {
  const [p] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  const ids = [p!.avatarMediaId, p!.coverMediaId].filter((x): x is string => !!x);
  const keys = new Map(ids.length ? (await db.select({ id: media.id, key: media.storageKey }).from(media).where(inArray(media.id, ids))).map((m) => [m.id, mediaUrl(m.key)]) : []);
  const img = (id: string | null) => (id ? keys.get(id) ?? null : null);
  return <FormSection title="Profile" description="How you appear on Lefa."><ProfileForm p={{ displayName: p!.displayName, handle: p!.handle, bio: p!.bio, location: p!.location, links: p!.links, avatarUrl: img(p!.avatarMediaId), coverUrl: img(p!.coverMediaId) }} /></FormSection>;
}

async function Connections({ userId }: { userId: string }) {
  const tokens = await db.select().from(apiTokens).where(and(eq(apiTokens.userId, userId))).orderBy(desc(apiTokens.createdAt));
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;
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
