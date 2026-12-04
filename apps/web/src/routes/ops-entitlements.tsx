import { Award, Image, Link2, Plus, Video } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { grantBenefit, revokeBenefit } from '@/actions/entitlements';
import { CreatorAvatar } from '@/components/CreatorChip';
import { ENT_STATE, FilterChips, OpsSearch, shortDate, StateTag } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Checkbox, Dialog, EmptyState, Field, Input, NativeSelect, Textarea, useToast } from '@/ui';
import { FREE_LIMITS, SIGNED_OUT_SAMPLE_TRIES_PER_DAY } from '@api/lib/founding-config';
import { toneFor } from '@api/lib/view';
import type { load } from '@api/loaders/ops-entitlements';

export const clientLoader = apiClientLoader<typeof load>('ops-entitlements');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Entitlements · Ops');

const KIND: Record<string, [string, typeof Video]> = { founding_badge: ['Founding Creator badge', Award], media_video_monthly: ['Media Lab videos', Video], media_image_monthly: ['Media Lab images', Image], invite_links: ['Invite links at a time', Link2] };
type Row = Awaited<ReturnType<typeof load>>['rows'][number];

// Ops › Entitlements (S2 · Figma OPS-E1 · E2 · E3): 혜택 목록 · 주기 · 거두기 · 무료 한도(보기만 — 바꾸는 것은 founding-config, 코드 리뷰로)
export default function OpsEntitlements() {
  const { tab, q, rows, counts, revokeReasons } = useLoaderData<typeof clientLoader>();
  const [granting, setGranting] = useState(false); const [revoking, setRevoking] = useState<Row | null>(null);
  const chips: [string, string, number][] = [['active', 'Active', counts.active], ['ends', 'Ends in 30 days', counts.ends], ['expired', 'Expired', counts.expired], ['revoked', 'Revoked', counts.revoked], ['all', 'All', counts.all]];
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <FilterChips base="/ops/entitlements" tab={tab} chips={chips} keep={{ q }} />
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <OpsSearch base="/ops/entitlements" q={q} placeholder="Search @handle" keep={{ s: tab }} />
          <Button variant="primary" leadingIcon={<Plus size={14} />} onClick={() => setGranting(true)}>Grant a benefit</Button>
        </div>
      </div>
      {rows.length ? (
        <div className="lf-panel lf-cm-flush lf-fnd-scroll"><table className="lf-table">
          <thead><tr><th>Account</th><th>Kind</th><th>Limit</th><th>Period</th><th>Source</th><th className="lf-num">Starts</th><th className="lf-num">Ends</th><th>State</th><th><span className="lf-fnd-sr">Actions</span></th></tr></thead>
          <tbody>{rows.map((r) => { const [label, Icon] = KIND[r.kind] ?? [r.kind, Award]; return (
            <tr key={r.id}>
              <td><span className="lf-row" style={{ gap: 10 }}><CreatorAvatar c={{ id: r.userId, handle: r.handle, displayName: r.name, avatarUrl: null, tone: toneFor(r.userId) }} size="xs" /><span className="lf-stack" style={{ gap: 0 }}><b>{r.handle ? `@${r.handle}` : r.name}</b><span className="lf-caption">{r.name}</span></span></span></td>
              <td><span className="lf-row" style={{ gap: 6 }}><Icon size={14} aria-hidden className={r.kind === 'founding_badge' ? 'lf-fnd__brand' : undefined} />{label}</span></td>
              <td className="lf-nowrap">{r.limit === null ? '—' : r.period === 'once' ? `${r.limit} once` : `${r.limit} / month`}</td>
              <td>{r.period === null ? '—' : r.period === 'once' ? 'One-off' : 'Monthly'}</td>
              <td className="lf-caption">{r.from}</td>
              <td className="lf-num lf-nowrap">{shortDate(r.startsAt)}</td><td className="lf-num lf-nowrap">{r.endsAt ? shortDate(r.endsAt) : '—'}</td>
              <td><StateTag map={ENT_STATE} s={r.state} /></td>
              <td>{r.state !== 'revoked' && r.state !== 'expired' && <Button variant="ghost" size="sm" aria-label={`Revoke ${label} from ${r.handle ? `@${r.handle}` : r.name}`} onClick={() => setRevoking(r)}>Revoke</Button>}</td>
            </tr>
          ); })}</tbody>
        </table></div>
      ) : <EmptyState title="Nothing here" />}
      <div className="lf-fnd-grid2">
        <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="ops-free">
          <div className="lf-row lf-row--between"><h2 id="ops-free" className="lf-h2">Free plan · everyone</h2><span className="lf-caption">Change: admin only, logged (founding-config)</span></div>
          <dl className="lf-fnd-dl">
            <dt>Media Lab videos</dt><dd>{FREE_LIMITS.media_video_monthly.limit} a month</dd>
            <dt>Media Lab images</dt><dd>{FREE_LIMITS.media_image_monthly.limit} a month</dd>
            <dt>Invite links</dt><dd>{FREE_LIMITS.invite_links.limit} at a time</dd>
            <dt>Sample tries, signed out</dt><dd>{SIGNED_OUT_SAMPLE_TRIES_PER_DAY} a day per IP address or account</dd>
          </dl>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 6 }} aria-labelledby="ops-how">
          <h2 id="ops-how" className="lf-h2">How limits work</h2>
          <p className="lf-caption"><b>Checked on the server</b> when a render starts — the browser can’t skip it.</p>
          <p className="lf-caption"><b>A grant replaces the free limit</b> for its kind while it’s active.</p>
          <p className="lf-caption"><b>Ends on its own:</b> expired grants fall back to the free plan; files already made stay.</p>
          <p className="lf-caption"><b>Every grant and revoke</b> needs a reason and goes to the audit log.</p>
        </section>
      </div>
      {granting && <GrantDialog onClose={() => setGranting(false)} />}
      {revoking && <RevokeDialog row={revoking} reasons={revokeReasons} onClose={() => setRevoking(null)} />}
    </div>
  );
}

const day = (d: Date) => d.toISOString().slice(0, 10);

function GrantDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [handle, setHandle] = useState(''); const [kind, setKind] = useState('media_video_monthly'); const [limit, setLimit] = useState(10); const [period, setPeriod] = useState<'month' | 'once'>('month');
  const [starts, setStarts] = useState(day(new Date())); const [ends, setEnds] = useState(day(new Date(Date.now() + 31 * 86_400_000)));
  const [reason, setReason] = useState(''); const [notify, setNotify] = useState(true); const [error, setError] = useState<string | null>(null);
  const metered = kind !== 'founding_badge';
  const who = handle.trim().replace(/^@/, '') || 'them';
  const submit = () => start(async () => {
    const r = await grantBenefit({ handle, kind, limit: metered ? limit : undefined, period: metered ? period : undefined, startsAt: starts === day(new Date()) ? '' : starts, endsAt: ends, reason, notify });
    if (r && 'ok' in r) { toast({ title: 'Benefit granted', tone: 'success' }); onClose(); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Grant a benefit" dismissible={false}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!handle.trim() || !reason.trim()} onClick={submit}>Grant</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={error} />}
        <Field label="Account"><Input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle" autoComplete="off" /></Field>
        <Field label="Kind"><NativeSelect value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(KIND).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
        {metered && <div className="lf-fnd-grid2">
          <Field label="Limit"><Input type="number" min={0} max={10000} step={1} value={limit} onChange={(e) => setLimit(Number(e.target.value))} /></Field>
          <Field label="Per"><NativeSelect value={period} onChange={(e) => setPeriod(e.target.value as 'month' | 'once')}><option value="month">Month</option><option value="once">One-off (between the dates)</option></NativeSelect></Field>
        </div>}
        <div className="lf-fnd-grid2">
          <Field label="Starts"><Input type="date" value={starts} onChange={(e) => setStarts(e.target.value)} /></Field>
          <Field label="Ends" optional={kind === 'founding_badge' || period === 'month'}><Input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} /></Field>
        </div>
        <Field label="Reason" helper="Required. Goes to the audit log with your name."><Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Checkbox label={`Tell @${who} (notification and email)`} checked={notify} onChange={(e) => setNotify(e.target.checked)} />
      </div>
    </Dialog>
  );
}

function RevokeDialog({ row, reasons, onClose }: { row: Row; reasons: { value: string; label: string }[]; onClose: () => void }) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [reason, setReason] = useState(reasons[0]?.value ?? 'other'); const [message, setMessage] = useState(''); const [also, setAlso] = useState(row.otherFounding > 0);
  const [error, setError] = useState<string | null>(null);
  const label = KIND[row.kind]?.[0] ?? row.kind; const who = row.handle ? `@${row.handle}` : row.name;
  const submit = () => start(async () => {
    const r = await revokeBenefit(row.id, { reason, message, alsoFounding: also });
    if (r && 'ok' in r) { toast({ title: `Revoked ${r.revoked}`, tone: 'success' }); onClose(); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`Revoke the ${label} from ${who}?`} dismissible={false}
      description={row.kind === 'founding_badge' ? 'The badge disappears from their profile and works right away.' : 'Their Media Lab limit goes back to the free plan right away; files they already made stay.'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" loading={pending} onClick={submit}>Revoke</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={error} />}
        <Field label="Reason"><NativeSelect value={reason} onChange={(e) => setReason(e.target.value)}>{reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</NativeSelect></Field>
        <Field label={`Message to ${who}`} optional helper="Shown in their notification. They can reply through Help & support."><Textarea rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
        {row.otherFounding > 0 && <Checkbox label={`Also revoke the other Founding benefits (${row.otherFounding})`} checked={also} onChange={(e) => setAlso(e.target.checked)} />}
      </div>
    </Dialog>
  );
}
