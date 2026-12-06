// Studio › Analytics › Invites (S3 · FND-06 · Figma AN07): 초대 링크 만들기 · 이름 바꾸기 · 멈추기 · 다시 켜기 · 지우기, 링크마다 연 수 · 가입 · 첫 작품.
// 숫자만 보인다 — 1 ~ 4는 서버가 숫자를 빼고 보내고(null) 여기서는 "<5"로 적는다. 기간과 상관없이 전체 (lib/invites)
import { CheckCircle2, Copy, Link2, Pencil, Play, Plus, UserPlus, X } from 'lucide-react';
import { useState, useTransition, type ReactNode } from 'react';
import { Button, Dialog, EmptyState, Field, IconButton, Input, NativeSelect, Tooltip, useToast } from 'ultima-ds';
import { createInviteLink, deleteInviteLink, renameInviteLink, resumeInviteLink, stopInviteLink, type InviteState } from '@/actions/invites';
import { useConfirm } from '@/components/Confirm';
import { HowWeCount, day } from '@/components/studio/Analytics';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-stats';

type V = NonNullable<Awaited<ReturnType<typeof load>>['invites']>;
type Row = V['links'][number];
const MAX_NAME = 60;

/** 1 ~ 4는 숫자 없이 */
function Count({ n }: { n: number | null }) {
  const t = useT();
  return n === null ? <><span aria-hidden>&lt;5</span><span className="lf-visually-hidden">{t('fewer than 5')}</span></> : <>{t.num(n)}</>;
}
const full = (path: string) => (typeof location === 'undefined' ? path : `${location.origin}${path}`);
const shown = (path: string) => (typeof location === 'undefined' ? path : `${location.host}${path}`);

const STATE: Record<Row['state'], string> = { active: 'Active', paused: 'Stopped by you', review: 'Paused by Lefa', expired: 'Expired', full: 'Full' };

export function InvitesTab({ v }: { v: V }) {
  const t = useT(); const { toast } = useToast(); const router = useRouter(); const ask = useConfirm();
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<{ kind: 'new' } | { kind: 'rename'; row: Row } | null>(null);
  const run = (f: () => Promise<InviteState>, after?: (r: NonNullable<InviteState>) => void) => start(async () => {
    const r = await f();
    if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); return; }
    if (r?.message) toast({ title: t(r.message), tone: 'success' });
    after?.(r!); router.refresh();
  });
  const copy = async (row: Row) => { try { await navigator.clipboard.writeText(full(row.path)); toast({ tone: 'success', title: t('Link copied') }); } catch { toast({ tone: 'danger', title: t('Couldn’t copy. Select the link and copy it.') }); } };
  const k = v.kpis; const l = v.limits;
  const atLimit = l.running >= l.max;
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <div className="lf-an-panelhead">
        <div className="lf-stack" style={{ gap: 2 }}>
          <h2 className="lf-an-h2">{t('Invite links')}</h2>
          <span className="lf-caption">{t('Invite builders you know. When someone signs up through your link, it’s counted here. Invites don’t earn money or points.')}</span>
        </div>
        <span className="lf-row lf-an-invnew">
          {atLimit && <span className="lf-caption" id="lf-an-invfull">{t('{n} of {max} links running', { n: l.running, max: l.max })}</span>}
          <Button variant="primary" leadingIcon={<Plus size={16} />} onClick={() => setDialog({ kind: 'new' })} disabled={atLimit} aria-describedby={atLimit ? 'lf-an-invfull' : undefined}>{t('New invite link')}</Button>
        </span>
      </div>
      <div className="lf-an-kpis lf-an-kpis--three">
        <Total label={t('Opened')} icon={<Link2 size={14} />} g={k.opened} note={t('Visitors who opened one of your invite links')} />
        <Total label={t('Signed up')} icon={<UserPlus size={14} />} g={k.signedUp} note={t('New accounts made through your links')} />
        <Total label={t('Published a first work')} icon={<CheckCircle2 size={14} />} g={k.firstWork} note={k.signedUp.n ? t('Of the {n} who signed up', { n: t.num(k.signedUp.n) }) : t('Of the people who signed up')} />
      </div>
      {v.links.length === 0 ? (
        <div className="lf-panel lf-an-empty">
          <EmptyState icon={<Link2 size={20} />} title={<h3 className="lf-an-empty__h">{t('No invite links yet')}</h3>}
            description={t('Make a link, give it a name like “Brick club” or “Instagram bio”, and share it. You’ll see how many people opened it and signed up.')}
            actions={!atLimit ? <Button variant="secondary" leadingIcon={<Plus size={16} />} onClick={() => setDialog({ kind: 'new' })}>{t('New invite link')}</Button> : undefined} />
        </div>
      ) : (
        <div className="lf-panel lf-an-flush lf-an-tablewrap">
          <table className="lf-an-table lf-an-invites">
            <caption className="lf-visually-hidden">{t('Invite links')}</caption>
            <thead><tr>
              <th scope="col">{t('Link')}</th><th scope="col" className="lf-an-left">{t('Made')}</th><th scope="col">{t('Opened')}</th><th scope="col">{t('Signed up')}</th><th scope="col">{t('First work')}</th>
              <th scope="col" className="lf-an-left">{t('Status')}</th><th scope="col"><span className="lf-visually-hidden">{t('Actions')}</span></th>
            </tr></thead>
            <tbody>
              {v.links.map((r) => (
                <tr key={r.id}>
                  <th scope="row"><span className="lf-stack" style={{ gap: 0 }}><span>{r.name}</span><span className="lf-caption lf-an-invurl">{shown(r.path)}{r.work && <> · {r.work.title}</>}</span></span></th>
                  <td className="lf-an-left">{day(t, r.createdAt.slice(0, 10))}</td>
                  <td><Count n={r.opened} /></td><td><Count n={r.signedUp} /></td><td><Count n={r.firstWork} /></td>
                  <td className="lf-an-left"><span className="lf-an-status" data-status={r.state === 'active' ? 'active' : r.state === 'review' ? 'review' : undefined}>{t.ctx(STATE[r.state], 'invite')}</span></td>
                  <td><span className="lf-row lf-an-invacts">
                    {r.state === 'active' || r.state === 'full' ? <>
                      <Tooltip content={t('Copy link')}><IconButton size="sm" variant="ghost" icon={<Copy size={16} />} aria-label={t('Copy {name}', { name: r.name })} onClick={() => void copy(r)} /></Tooltip>
                      <Tooltip content={t('Rename')}><IconButton size="sm" variant="ghost" icon={<Pencil size={16} />} aria-label={t('Rename {name}', { name: r.name })} onClick={() => setDialog({ kind: 'rename', row: r })} /></Tooltip>
                      <Tooltip content={t('Stop link')}><IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Stop {name}', { name: r.name })} disabled={pending}
                        onClick={async () => { if (await ask({ title: t('Stop “{name}”?', { name: r.name }), description: t('People who open it still reach Lefa, but they aren’t counted. You can turn it back on later.'), confirmLabel: t('Stop link'), tone: 'primary' })) run(() => stopInviteLink(r.id)); }} /></Tooltip>
                    </> : <>
                      {r.state === 'paused' && <Tooltip content={t('Turn back on')}><IconButton size="sm" variant="ghost" icon={<Play size={16} />} aria-label={t('Turn {name} back on', { name: r.name })} disabled={pending || atLimit} onClick={() => run(() => resumeInviteLink(r.id))} /></Tooltip>}
                      <Button size="sm" variant="ghost" disabled={pending}
                        onClick={async () => { if (await ask({ title: t('Delete “{name}”?', { name: r.name }), description: t('The link stops counting sign-ups and its numbers are removed from this page. People who signed up keep their accounts.'), confirmLabel: t('Delete') })) run(() => deleteInviteLink(r.id)); }}
                        aria-label={t('Delete {name}', { name: r.name })}>{t('Delete')}</Button>
                    </>}
                  </span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(k.opened.hidden || k.signedUp.hidden || k.firstWork.hidden) && <p className="lf-caption">{t('Numbers under 5 show as “<5” and aren’t added to the totals, so no one can be identified.')}</p>}
      <div className="lf-an-two">
        <section className="lf-panel lf-an-card" aria-labelledby="lf-an-invlimits">
          <h2 id="lf-an-invlimits" className="lf-an-h2">{t('Limits that keep invites fair')}</h2>
          <ul className="lf-an-invrules">
            <li><b>{t('Up to {n} links at a time.', { n: l.max })}</b> {t('Stop one to make another.')}</li>
            <li><b>{t('Up to {n} sign-ups per link.', { n: l.signupsPerLink })}</b> {t('After that the link still opens Lefa but no longer counts.')}</li>
            <li><b>{t('Links expire after {n} days.', { n: l.expiresDays })}</b></li>
            <li><b>{t('Only one sign-up a day counts from each browser.')}</b> {t('Repeated sign-ups from the same place aren’t counted. If a link gets many of them, Lefa pauses it to check.')}</li>
          </ul>
        </section>
        <section className="lf-panel lf-an-card" aria-labelledby="lf-an-invsee">
          <h2 id="lf-an-invsee" className="lf-an-h2">{t('What you can see')}</h2>
          <p className="lf-caption">{t('Only counts. You don’t see who signed up through your link unless they follow you or make their own profile public.')}</p>
        </section>
      </div>
      <HowWeCount extra={t('A sign-up counts only if it happens in the browser that opened your link, within {n} days.', { n: l.cookieDays })} />
      {dialog?.kind === 'new' && <InviteDialog t={t} works={v.works} pending={pending} onClose={() => setDialog(null)}
        onSave={(name, projectId) => run(() => createInviteLink({ name, projectId }), () => setDialog(null))} />}
      {dialog?.kind === 'rename' && <InviteDialog t={t} row={dialog.row} pending={pending} onClose={() => setDialog(null)} onSave={(name) => run(() => renameInviteLink(dialog.row.id, name), () => setDialog(null))} />}
    </div>
  );
}

function Total({ label, icon, g, note }: { label: string; icon: ReactNode; g: { n: number; hidden: boolean }; note: string }) {
  const t = useT();
  return (
    <div className="lf-panel lf-an-kpi">
      <span className="lf-an-kpi__label">{label}<span aria-hidden className="lf-an-kpi__icon">{icon}</span></span>
      <b className="lf-an-kpi__num">{g.n === 0 && g.hidden ? <Count n={null} /> : t.num(g.n)}</b>
      <span className="lf-caption">{note}</span>
    </div>
  );
}

/** 새 링크 (이름 · 여는 곳) · 이름 바꾸기. 프레임이 없는 대화상자라 Analytics의 다른 입력과 같은 모양으로 작게 */
function InviteDialog({ t, row, works, pending, onClose, onSave }: { t: T; row?: Row; works?: V['works']; pending: boolean; onClose: () => void; onSave: (name: string, projectId: string | null) => void }) {
  const [name, setName] = useState(row?.name ?? ''); const [to, setTo] = useState('');
  const ok = name.trim().length > 0 && name.trim().length <= MAX_NAME;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} size="sm" title={row ? t('Rename invite link') : t('New invite link')}
      description={row ? undefined : t('Name it after where you’ll share it, so you can tell your links apart. Only you see the name.')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" loading={pending} disabled={!ok} onClick={() => onSave(name, to || null)}>{row ? t('Save') : t('Make link')}</Button></>}>
      <form className="lf-stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (ok) onSave(name, to || null); }}>
        <Field label={t('Name')}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} placeholder={t('Brick club Seoul')} autoComplete="off" /></Field>
        {!row && (
          <Field label={t('Where the link goes')}>
            <NativeSelect value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">{t('Your profile')}</option>
              {(works ?? []).map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
            </NativeSelect>
          </Field>
        )}
      </form>
    </Dialog>
  );
}
