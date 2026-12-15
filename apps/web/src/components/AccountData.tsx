import { Download, LoaderCircle, Lock, X } from 'lucide-react';
import { useState, useTransition } from 'react';
import { deleteMyAccount, requestDataExport } from '@/actions/settings';
import { ActionButton } from '@/components/studio/ActionButton';
import { bytes } from '@/components/studio/Bits';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import type { ExportState } from '@api/lib/data-export';
import { useT } from '@/lib/i18n';
import { LinkButton } from '@/components/LinkButton';
import { Alert, Button, Checkbox, Dialog, Field, Input, Tag } from '@/ui';

const REMOVED = ['Your login, sessions and Litor tokens', 'Your profile and @handle', 'Works, versions and source files', 'Posts, photos and comments — replies to others show “Deleted account”', 'Saves, follows and parts lists'];
const KEPT = ['Orders and payments, as the law on e-commerce requires', 'Your name, phone and address on them are hidden'];

/** 내 데이터 내보내기 (Figma A01 · Account & privacy, Data download ready) — 만드는 동안은 몇 초마다 다시 본다 */
export function DataDownload({ e }: { e: ExportState | null }) {
  const ready = e?.status === 'ready'; const t = useT();
  const until = e?.expiresAt ? t.date(e.expiresAt, { month: 'short', day: 'numeric' }) : '';
  return (
    <section className="lf-panel lf-stack" aria-label={t('Your data')} style={{ gap: 12 }}>
      <RefreshWhile active={e?.status === 'preparing'} ms={4000} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16 }}>
        <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 240 }}>
          <h3 className="lf-settings__h">{t('Download your data')}</h3>
          <p className="lf-caption">{t('Your profile, works, versions and their source files, posts, comments, parts lists and orders, in a .zip of JSON and the original files.')}</p>
        </div>
        {ready
          ? <div className="lf-row" style={{ gap: 8 }}><Tag color="success" dot>{t('Ready')} · {bytes(e!.bytes)}</Tag><a className="ult-button" data-variant="primary" data-size="sm" href={`/api/account/exports/${e!.id}`} download><span className="ult-button__icon" aria-hidden><Download size={14} /></span>{t('Download .zip')}</a></div>
          : e?.status !== 'preparing' && <ActionButton action={requestDataExport} size="sm" variant="secondary">{e?.status === 'failed' ? t('Try again') : t('Request download')}</ActionButton>}
      </div>
      {e?.status === 'preparing' && <p className="lf-caption lf-row" style={{ gap: 8 }}><LoaderCircle size={14} className="lf-spin" aria-hidden />{t('Preparing your download — we’ll email you when it’s ready. This can take a few minutes.')}</p>}
      {ready && <p className="lf-caption">{(() => { const at = new Date(e!.readyAt!); return Date.now() - at.getTime() < 60_000 ? t('Made just now. The link works until {date}. Request it again any time after a day.', { date: until }) : t('Made {ago} ago. The link works until {date}. Request it again any time after a day.', { ago: t.ago(at.toISOString()), date: until }); })()}</p>}
      {e?.status === 'failed' && <p className="lf-caption" data-tone="warning">{t('We couldn’t make your download. Try again, and tell us if it keeps failing.')}</p>}
    </section>
  );
}

/** Settings › Account & privacy 맨 아래: 탈퇴 (Figma A01 · Delete account) */
export function DeleteAccount({ hasPassword, activeOrder }: { hasPassword: boolean; activeOrder: { id: string; orderNo: string } | null }) {
  const [open, setOpen] = useState(false); const [confirm, setConfirm] = useState(''); const [kept, setKept] = useState(false);
  const [error, setError] = useState<string | null>(null); const [blocked, setBlocked] = useState(activeOrder); const [pending, start] = useTransition(); const t = useT();
  const close = (o: boolean) => { setOpen(o); if (!o) { setConfirm(''); setKept(false); setError(null); } };
  const submit = () => start(async () => {
    const r = await deleteMyAccount(confirm, kept);
    if (r?.ok) { window.location.assign('/account-deleted'); return; }
    if (r?.activeOrder) setBlocked(r.activeOrder); else setError(r?.error ?? t('Something went wrong.'));
  });
  const ready = kept && (hasPassword ? confirm.length > 0 : confirm.trim() === 'DELETE');
  return (
    <section className="lf-panel lf-settings__danger" aria-label={t('Delete account')}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16 }}>
        <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 240 }}>
          <h3 className="lf-settings__h">{t('Delete account')}</h3>
          <p className="lf-caption">{t('Your account, profile and everything you shared on Lefa are removed for good. Download your data first if you want a copy.')}</p>
        </div>
        <Button variant="danger" size="sm" onClick={() => setOpen(true)}>{t('Delete account…')}</Button>
      </div>
      <Dialog open={open} onOpenChange={close} title={t('Delete your account?')} size="md"
        footer={blocked
          ? <><Button variant="ghost" onClick={() => close(false)}>{t('Close')}</Button><LinkButton href={`/orders/${blocked.id}`}>{t('View order')}</LinkButton></>
          : <><Button variant="ghost" onClick={() => close(false)}>{t('Cancel')}</Button><Button variant="danger" disabled={!ready} loading={pending} onClick={submit}>{t('Delete account')}</Button></>}>
        {blocked
          ? <Alert tone="warning" title={t('You have an order on its way')}>{t('Order {no} isn’t finished yet. You can delete your account once it’s delivered or cancelled.', { no: blocked.orderNo })}</Alert>
          : <div className="lf-stack" style={{ gap: 20 }}>
              <div className="lf-settings__fate">
                <div className="lf-stack" style={{ gap: 10 }}><b className="lf-settings__h">{t('Removed right away')}</b>
                  <ul className="lf-settings__list">{REMOVED.map((x) => <li key={x}><X size={14} aria-hidden />{t(x)}</li>)}</ul></div>
                <div className="lf-stack" style={{ gap: 10 }}><b className="lf-settings__h">{t('Kept for 5 years')}</b>
                  <ul className="lf-settings__list">{KEPT.map((x) => <li key={x}><Lock size={14} aria-hidden />{t(x)}</li>)}</ul></div>
              </div>
              <hr className="lf-settings__rule" />
              {error && <Alert tone="danger" title={error} />}
              {hasPassword
                ? <Field label={t('Enter your password to confirm')}><Input type="password" autoComplete="current-password" value={confirm} onChange={(e) => setConfirm(e.currentTarget.value)} /></Field>
                : <Field label={t('Type DELETE to confirm')} helper={t('You sign in with Google, so there’s no password to ask for.')}><Input value={confirm} onChange={(e) => setConfirm(e.currentTarget.value)} autoComplete="off" /></Field>}
              <Checkbox label={t('I’ve downloaded what I want to keep, or don’t need a copy')} checked={kept} onChange={(e) => setKept(e.currentTarget.checked)} />
            </div>}
      </Dialog>
    </section>
  );
}
