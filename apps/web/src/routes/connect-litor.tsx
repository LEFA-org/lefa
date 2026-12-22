import { Boxes, KeyRound, MessageSquare, Upload } from 'lucide-react';
import { Fragment, useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { logout } from '@/actions/auth';
import { clearMediaQueue } from '@/lib/media/queue';
import { connectLitor } from '@/actions/settings';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { Logo } from '@/components/Logo';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import { Alert, Button } from '@/ui';
import type { load } from '@api/loaders/connect-litor';
import { setTutorialStep } from '@/lib/tutorial-state';

// Litor 브라우저 로그인 (docs/litor-api.md): Litor가 연 이 화면에서 Connect → 일회용 코드를 들고 Litor(이 컴퓨터의 주소)로 돌아간다
export const clientLoader = apiClientLoader<typeof load>('connect-litor');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Connect Litor');

const CAN = [
  [Boxes, 'See your works and their versions'],
  [Upload, 'Upload new versions, and publish the ones you choose'],
  [MessageSquare, 'Read the feedback on your works and reply'],
] as const;

export default function ConnectLitorPage() {
  const d = useLoaderData<typeof clientLoader>(); const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<'connected' | 'cancelled' | null>(null);

  if (!d.ok) {
    return (
      <main className="lf-page lf-connect">
        <section className="lf-panel lf-stack">
          {d.reason === 'update'
            ? <Alert tone="warning" title={t('Update Litor to connect')}>
                {t('This version of Litor signs in a way Lefa no longer accepts. Update Litor, then connect again from its Account settings.')}
              </Alert>
            : <Alert tone="danger" title={t('This link can’t connect Litor')}>
                {t('It would send you to an address that isn’t on this computer, so Lefa won’t follow it. Start again from Litor’s Account settings.')}
              </Alert>}
          <p className="lf-caption">{withSettingsLink(t('You can also create a token yourself in {settings}.'), t)}</p>
        </section>
      </main>
    );
  }

  const back = (q: Record<string, string>) => { const u = new URL(d.redirectUri); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v); return u.toString(); };
  const connect = () => start(async () => {
    setError(null);
    const r = await connectLitor(d.redirectUri, d.state, d.device, d.challenge).catch((e: Error) => ({ error: e.message, url: undefined }));
    if (!r?.url) { setError(r?.error ?? t('Something went wrong. Try again.')); return; }
    setLeaving('connected');
    window.location.assign(r.url);
  });
  const cancel = () => { setLeaving('cancelled'); window.location.assign(back({ error: 'cancelled', state: d.state })); };
  const next = `/connect/litor${window.location.search}`;

  return (
    <main className="lf-page lf-connect">
      <section className="lf-panel lf-accounts" aria-labelledby="connect-title">
        <div className="lf-accounts__head lf-connect__head">
          <span className="lf-connect__mark" aria-hidden><Logo size={22} /></span>
          <h1 id="connect-title" className="lf-h2">{t('Connect Litor on {device}?', { device: d.device })}</h1>
          <p className="lf-caption">{t('Litor will work on Lefa as you. Nothing is shared until you publish it.')}</p>
        </div>
        <div className="lf-connect__who lf-row">
          <CreatorAvatar c={d.viewer} size="sm" />
          <span className="lf-grow lf-stack" style={{ gap: 0 }}>
            <b style={{ fontSize: 14, fontWeight: 500 }}>{d.viewer.displayName}</b>
            {d.viewer.handle && <span className="lf-caption">@{d.viewer.handle}</span>}
          </span>
          <Button size="sm" variant="ghost" onClick={async () => { await logout(); clearMediaQueue(); setTutorialStep(null); window.location.assign(`/login?next=${encodeURIComponent(next)}`); }}>{t('Not you?')}</Button>
        </div>
        <ul className="lf-accounts__list" aria-label={t('Litor will be able to')}>{CAN.map(([Icon, text]) => (
          <li key={text} className="lf-row" style={{ gap: 12 }}>
            <span className="lf-accounts__icon" aria-hidden><Icon size={18} /></span>
            <span className="lf-grow" style={{ fontSize: 14 }}>{t(text)}</span>
          </li>
        ))}</ul>
        <div className="lf-connect__foot lf-stack">
          <p className="lf-caption lf-row" style={{ gap: 6, alignItems: 'flex-start' }}>
            <KeyRound size={14} aria-hidden style={{ flex: 'none', marginTop: 1 }} />
            <span>{withSettingsLink(t('This adds a token named “Litor on {device}” to {settings}. Revoke it there, or disconnect in Litor, any time.', { device: d.device }), t)}</span>
          </p>
          {error && <Alert tone="danger" title={error} />}
          {leaving === 'connected' && <Alert tone="success" title={t('Connected')}>{t('Going back to Litor… You can close this tab once Litor shows your account.')}</Alert>}
          {leaving === 'cancelled' && <Alert tone="info" title={t('Not connected')}>{t('Going back to Litor…')}</Alert>}
          <div className="lf-row lf-connect__actions">
            <Button variant="secondary" onClick={cancel} disabled={pending || !!leaving}>{t('Cancel')}</Button>
            <Button variant="primary" onClick={connect} loading={pending} disabled={!!leaving}>{t('Connect')}</Button>
          </div>
        </div>
      </section>
    </main>
  );
}

/** 번역문의 {settings} 자리에 Settings › Connections 링크를 끼운다 */
function withSettingsLink(s: string, t: (s: string) => string) {
  return s.split('{settings}').map((part, i) => (i === 0 ? part : <Fragment key={i}><Link href="/settings/connections" className="lf-link">{t('Settings › Connections')}</Link>{part}</Fragment>));
}
