import { Ban, Bell, Blocks, Camera, ChevronDown, Gift, Images, LifeBuoy, Link2, Lock, User } from 'lucide-react';
import { useEffect } from 'react';
import { useLoaderData } from 'react-router';
import { dismissNotYourProject, logoutOthers, resendVerification, revokeToken } from '@/actions/settings';
import Link from '@/components/Link';
import { LegalLinks } from '@/components/LegalLinks';
import { CreatorAvatar } from '@/components/CreatorChip';
import { DataDownload, DeleteAccount } from '@/components/AccountData';
import { BasicProfileForm, BlockedList, NotificationPrefs, PasswordForm, TokenForm } from '@/components/SettingsForms';
import { ContactForm, RequestList } from '@/components/Support';
import { Benefits } from '@/components/Benefits';
import { FeedbackForm, FeedbackList, FeedbackNote } from '@/components/SendFeedback';
import { ActionButton } from '@/components/studio/ActionButton';
import { InterestSettings } from '@/components/InterestPicker';
import { LanguageSwitch } from '@/components/LanguageControls';
import { ThemeSwitch } from '@/components/ThemeControls';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRoot, useSiteHost } from '@/lib/root';
import { Alert, Button, FormSection, Tag } from '@/ui';
import { reasonLabel } from '@api/lib/reports';
import { toneFor } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { STUDIO_PORTFOLIO_PATH } from '@/lib/paths';
import type { load } from '@api/loaders/settings';

export const clientLoader = apiClientLoader<typeof load>('settings');
export { HydrateFallback } from '@/components/PageLoading';
// Figma A01: 왼쪽 세로 메뉴. Connections = 가져오기용 외부 계정(IMP-13) + Litor 토큰 (로그인과는 따로)
const SECTIONS = [
  ['profile', 'Profile', User], ['account', 'Account & privacy', Lock], ['notifications', 'Notifications', Bell],
  ['blocked', 'Blocked & reports', Ban], ['benefits', 'Benefits', Gift], ['connections', 'Connections', Link2], ['help', 'Help & support', LifeBuoy],
] as const;
export const meta = ({ params }: { params: { section?: string } }) => {
  const s = SECTIONS.find(([k]) => k === params.section);
  return title(s ? `${s[1]} · Settings` : 'Settings');
};
type Data = Loaded<typeof load>;
type Tokens = Extract<Data, { section: 'connections' }>['tokens'];
type Refused = Extract<Data, { section: 'connections' }>['refusedSync'];
type Reports = Extract<Data, { section: 'blocked' }>['reports'];

export default function SettingsPage() {
  const d = useLoaderData<typeof clientLoader>();
  const { theme, litor } = useRoot(); const t = useT();
  const section = d.section;
  const label = SECTIONS.find(([k]) => k === section)?.[1] ?? 'Settings';
  // 휴대폰에서는 메뉴가 가로로 흐른다 — 고른 칸이 보이게
  useEffect(() => { document.querySelector('.lf-setnav__item[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [section]);
  return (
    <main className="lf-page lf-settings">
      <h1 className="lf-title lf-mobile-only">{t('Settings')}</h1>
      <nav className="lf-settings__nav lf-setnav" aria-label={t('Settings')}>
        <h1 className="lf-title" style={{ fontSize: 20, marginBottom: 8 }}>{t('Settings')}</h1>
        {SECTIONS.map(([k, l, I]) => (
          <Link key={k} href={`/settings/${k}`} className="lf-setnav__item" aria-current={section === k ? 'page' : undefined}><I size={16} aria-hidden />{t(l)}</Link>
        ))}
      </nav>
      <div className="lf-stack lf-settings__body" style={{ gap: 20, minWidth: 0 }}>
        <h2 className="lf-title lf-settings__title">{t(label)}</h2>
        {d.section === 'profile' && (d.creator
          ? <section className="lf-panel"><FormSection title={t('Public profile')} description={t('How you appear on Lefa.')}><ProfileSummary p={d.profile} /></FormSection></section>
          : <section className="lf-panel"><FormSection title={t('Basic profile')} description={<>{t('Your name, handle and photo. Add a bio, banner and links any time in Portfolio.')} <Link href={STUDIO_PORTFOLIO_PATH} className="lf-link">{t('Arrange your portfolio in Studio')}</Link></>}><BasicProfileForm p={d.profile} /></FormSection></section>)}
        {d.section === 'profile' && <section className="lf-panel"><FormSection title={t('Interests')} description={t('Your feed and the gallery show these first. Only you see them.')}><InterestSettings categories={d.categories} initial={d.interests} /></FormSection></section>}
        {d.section === 'account' && (
          <section className="lf-panel lf-stack" style={{ gap: 32 }}>
            <FormSection title={t('Appearance')} description={t('System follows your device’s light or dark setting.')}><div><ThemeSwitch initial={theme} /></div></FormSection>
            <FormSection title={t('Language')} description={t('Lefa’s menus and screens. What people write stays as they wrote it.')}><div><LanguageSwitch /></div></FormSection>
            <FormSection title={t('Email')} description={t('Used to log in and for password resets.')}><div className="lf-stack" style={{ gap: 8 }}><p style={{ fontSize: 14 }}>{d.email}{d.google && <span className="lf-caption"> · {t('Google sign-in connected')}</span>}</p>
              {d.emailVerified === false && <div className="lf-row lf-row--wrap" style={{ gap: 8, alignItems: 'center' }}><Tag color="warning" dot>{t('Not confirmed')}</Tag><span className="lf-caption">{t('Open the link we emailed you.')}</span><ActionButton action={resendVerification} size="sm" variant="secondary">{t('Send it again')}</ActionButton></div>}</div></FormSection>
            {d.hasPassword === false
              ? <FormSection title={t('Set a password')} description={t('You sign in with Google. Set a password to also log in with your email.')}><PasswordForm hasPassword={false} /></FormSection>
              : <FormSection title={t('Password')}><PasswordForm /></FormSection>}
            <FormSection title={t('Sessions')} description={t('Log out everywhere except this browser.')}><div><ActionButton action={logoutOthers}>{t('Log out other devices')}</ActionButton></div></FormSection>
          </section>
        )}
        {d.section === 'account' && <DataDownload e={d.dataExport} />}
        {d.section === 'account' && <DeleteAccount hasPassword={d.hasPassword !== false} activeOrder={d.activeOrder} />}
        {d.section === 'notifications' && <NotificationPrefs prefs={d.prefs} />}
        {d.section === 'blocked' && (
          <>
            <section className="lf-panel"><FormSection title={t('Blocked people')} description={t('They can’t follow you or comment on your work, and you won’t see their posts.')}><BlockedList blocked={d.blocked} /></FormSection></section>
            <section className="lf-panel"><FormSection title={t('Your reports')} description={t('What you reported and where it stands. Reports are private.')}><ReportList reports={d.reports} /></FormSection></section>
          </>
        )}
        {d.section === 'help' && (
          // Contact Lefa (13-11) · Send feedback (S2 · FND11 ~ 13)
          <nav className="lf-cm-opstabs lf-help-tabs" aria-label={t('Help & support')}>
            <Link href="/settings/help" aria-current={d.tab === 'contact' ? 'page' : undefined}>{t('Contact Lefa')}</Link>
            <Link href="/settings/help?tab=feedback" aria-current={d.tab === 'feedback' ? 'page' : undefined}>{t('Send feedback')}</Link>
          </nav>
        )}
        {d.section === 'help' && d.tab === 'contact' && (
          <>
            <section className="lf-panel"><FormSection title={t('Contact Lefa')} description={t('Hidden content? Open it and press Appeal — that goes straight to review.')}><ContactForm topics={d.topics} /></FormSection></section>
            <section className="lf-panel"><FormSection title={t('Your requests')} description={t('Only Lefa staff who handle your request read it.')}><RequestList rows={d.requests} /></FormSection></section>
          </>
        )}
        {d.section === 'help' && d.tab === 'feedback' && d.feedback && (
          <>
            <FeedbackNote />
            <section className="lf-panel"><FormSection title={t('Send feedback to Lefa')} description={t('Ideas, things that feel off, things you miss. The Lefa team reads all of it — you won’t always get a reply.')}><FeedbackForm works={d.feedback.works} sentToday={d.feedback.sentToday} /></FormSection></section>
            <section className="lf-panel"><FormSection title={t('Your feedback')} description={t('Only you and the Lefa team see it.')}><FeedbackList rows={d.feedback.list} /></FormSection></section>
          </>
        )}
        {d.section === 'benefits' && <Benefits d={d} />}
        {d.section === 'connections' && (
          <>
            <ConnectedAccounts />
            {litor && <section className="lf-panel"><Connections tokens={d.tokens} refused={d.refusedSync} /></section>}
          </>
        )}
        <LegalLinks />
      </div>
    </main>
  );
}

/** 창작자의 Settings › Profile: 공개 프로필은 Studio › Portfolio에서 고치고, 여기서는 지금 모습만 보여 준다 (같은 칸을 두 곳에서 고치지 않게) */
function ProfileSummary({ p }: { p: Extract<Data, { section: 'profile' }>['profile'] }) {
  const t = useT(); const host = useSiteHost(); const { viewer } = useRoot();
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <div className="lf-row" style={{ gap: 12, alignItems: 'center' }}>
        <CreatorAvatar c={{ id: viewer?.id ?? '', handle: p.handle, displayName: p.displayName, avatarUrl: p.avatarUrl, tone: toneFor(viewer?.id ?? '') }} size="lg" />
        <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}>
          <b className="lf-clamp1" style={{ fontSize: 16, fontWeight: 600 }}>{p.displayName}</b>
          <span className="lf-caption">{p.handle ? `@${p.handle} · ${host}/@${p.handle}` : t('Pick a handle to get a profile address and appear in Creators.')}</span>
        </span>
      </div>
      <p className="lf-caption">{t('Name, handle, bio, photo, banner, links and featured works are edited in Studio › Portfolio, next to a live preview of your public page.')}</p>
      <div><Link href={STUDIO_PORTFOLIO_PATH} className="ult-button" data-variant="primary" data-size="md"><span className="ult-button__label">{t('Edit in Portfolio')}</span></Link></div>
    </div>
  );
}

const STATUS = { open: ['In review', 'info'], reviewed: ['Action taken', 'success'], dismissed: ['No action', 'neutral'] } as const;

function ReportList({ reports }: { reports: Reports }) {
  const t = useT();
  if (!reports.length) return <p className="lf-caption">{t('You haven’t reported anything. Use “Report” in a post, work or profile menu when something breaks the rules.')}</p>;
  return (
    <ul className="lf-blocklist">{reports.map((r) => {
      const [s, tone] = STATUS[r.status];
      const what = r.label ?? t('No longer available');
      return (
        <li key={r.id} className="lf-row" style={{ gap: 12 }}>
          <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}>
            <span className="lf-clamp1" style={{ fontSize: 14, fontWeight: 500 }}>{r.href ? <Link href={r.href}>{what}</Link> : what}</span>
            <span className="lf-caption">{t.ctx(r.kind[0]!.toUpperCase() + r.kind.slice(1), 'kind')} · {t(reasonLabel(r.reason))} · {t.ago(r.createdAt)}</span>
          </span>
          <Tag color={tone}>{t(s)}</Tag>
        </li>
      );
    })}</ul>
  );
}

// 가져오기에 쓰는 외부 계정 (Figma IMP-13). 직접 연결은 아직 — 지금은 Studio › Import에서 압축을 올린다
const ACCOUNTS = [
  ['Instagram', Camera, 'Upload your archive in Studio › Import — direct connection is coming'],
  ['Flickr', Images, 'Not connected'],
  ['Rebrickable', Blocks, 'Not connected'],
] as const;

function ConnectedAccounts() {
  const t = useT();
  return (
    <section className="lf-panel lf-accounts" aria-label={t('Connected accounts')}>
      <div className="lf-accounts__head"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Connected accounts')}</h2><p className="lf-caption">{t('Accounts you import creations from. Separate from how you log in to Lefa.')}</p></div>
      <ul className="lf-accounts__list">{ACCOUNTS.map(([name, Icon, sub]) => (
        <li key={name} className="lf-row" style={{ gap: 12 }}>
          <span className="lf-accounts__icon" aria-hidden><Icon size={18} /></span>
          <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}><b style={{ fontSize: 14, fontWeight: 500 }}>{name}</b><span className="lf-caption">{t(sub)}</span></span>
          <Tag color="neutral" dot={false}>{t('Coming soon')}</Tag>
          <Button size="sm" variant="secondary" disabled>{t('Connect')}</Button>
        </li>
      ))}</ul>
    </section>
  );
}

function Connections({ tokens, refused }: { tokens: Tokens; refused: Refused }) {
  // 이 화면은 브라우저에서만 그린다 — 보이는 주소 그대로 (프록시 뒤의 API 주소가 아니라)
  const origin = window.location.origin; const t = useT();
  return (
    <FormSection title="Litor" description={t('Publish new versions straight from Litor, and bring pinned comments back into it. Create a personal token, then use it from Litor or the lefa command.')}>
      <div className="lf-stack" style={{ gap: 20 }}>
        {/* PT05 "Not your project": 이 계정의 Litor가 남의 작품 · 없는 작품에 Sync하려다 거절됐다. 어느 작품인지 · 누구 것인지는 남기지 않는다 (lib/refused-syncs) */}
        {refused && (
          <section className="lf-stack" style={{ gap: 8 }} aria-label={t('Not your project')}>
            <Alert tone="danger" title={t('A Litor project isn’t in this account')}>
              {t('{device} tried to sync it on {date}. It belongs to another account, or it was deleted. Sign in to Litor with the account that owns it, or save a copy as a new project in Litor.', { device: refused.device, date: t.date(refused.at, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })}
            </Alert>
            <div><ActionButton variant="ghost" action={dismissNotYourProject}>{t('Dismiss')}</ActionButton></div>
          </section>
        )}
        <TokenForm origin={origin} />
        {tokens.length > 0 && (
          <table className="lf-table lf-tokens">
            <thead><tr><th>{t('Name')}</th><th>{t('Token')}</th><th>{t('Last used')}</th><th /></tr></thead>
            <tbody>{tokens.map((tk) => (
              <tr key={tk.id}><td>{tk.name}{tk.scope === 'read' && <> <Tag color="neutral">{t('Read only')}</Tag></>}</td><td><code className="lf-code">{tk.prefix}…</code></td><td className="lf-caption">{tk.lastUsedAt ? t.ago(tk.lastUsedAt.toISOString()) : t.ctx('Never', 'used')}</td>
                <td style={{ textAlign: 'right' }}><ActionButton variant="ghost" confirm={t('Revoke “{name}”? Anything using it stops working.', { name: tk.name })} action={revokeToken.bind(null, tk.id)}>{t('Revoke')}</ActionButton></td></tr>
            ))}</tbody>
          </table>
        )}
        <details className="lf-panel lf-details">
          <summary>{t('API reference')}<ChevronDown size={16} aria-hidden /></summary>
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
