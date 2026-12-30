import { ChevronRight, Send } from 'lucide-react';
import { Fragment, useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { confirmPhase, pauseCampaign, resumeCampaign, startCampaign } from '@/actions/ops-waitlist';
import Link from '@/components/Link';
import { StateTag, when } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useSiteHost } from '@/lib/root';
import { Alert, Button, Checkbox, Dialog, Tag, useToast } from '@/ui';
import type { load } from '@api/loaders/ops-waitlist';

export const clientLoader = apiClientLoader<typeof load>('ops-waitlist');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Launch · Ops');

const PHASES = ['CBT', 'OBT', 'RELEASE'] as const;
const RESULT: Record<string, [string, 'success' | 'danger' | 'warning' | 'neutral']> = { ok: ['OK', 'success'], failed: ['Failed', 'danger'], rolled_back: ['Rolled back', 'warning'], none: ['Not checked', 'neutral'] };
const REASONS: Record<string, string> = {
  not_open: 'The open beta isn’t open, so nothing was sent.', unconfirmed: 'The phase change isn’t confirmed yet.', no_mail: 'Mail sending isn’t set up, so nothing was sent.', bad_state: 'The campaign is already sending or paused.',
};

// Ops › Launch (OP08 · OP09): 지금 단계 · 단계 이력 · 열기 전 점검 · 개방 알림 시작 · 멈춤 · 이어 보내기. 운영 화면은 영어만
export default function OpsLaunch() {
  const d = useLoaderData<typeof clientLoader>();
  const host = useSiteHost();
  const checks = [`Explore opens on ${host}`, '/about opens', 'Public work and gallery links still open', 'Saved beta work links return to the same work', 'A new account can sign up', 'A new account can start a first project'];
  const [done, setDone] = useState<boolean[]>(() => checks.map(() => false));
  const [asking, setAsking] = useState(false); const [pending, start] = useTransition(); const { toast } = useToast();
  const active = d.signups.byStatus.find((x) => x.key === 'active')?.n ?? 0;
  const status = d.campaign?.status;
  const open = (d.phase === 'OBT' || d.phase === 'RELEASE') && !!d.obt;
  const ready = open && done.every(Boolean) && status !== 'sending' && status !== 'paused';
  const act = (f: () => Promise<string>, ok: string) => start(async () => {
    const r = await f();
    toast(r === 'ok' ? { title: ok, tone: 'success' } : { title: REASONS[r] ?? 'Something went wrong.', tone: 'danger' });
  });
  /** 점검을 다 했다는 것이 이번 OBT 전환의 확인 기록이다 */
  const send = () => {
    setAsking(false);
    act(async () => {
      const r = await confirmPhase({ id: d.obt!.id, result: 'ok', note: 'Opening checks done' });
      return r === 'ok' ? startCampaign() : r;
    }, 'Sending started');
  };
  return (
    <div className="lf-ops-halves">
      <div className="lf-stack" style={{ gap: 16 }}>
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="ops-phase">
          <h2 id="ops-phase" className="lf-h2">Service phase</h2>
          <div className="lf-ops-phase">{PHASES.map((p, i) => (
            <Fragment key={p}>{i > 0 && <ChevronRight size={14} aria-hidden />}<Tag color={d.phase === p ? 'warning' : 'neutral'} dot={d.phase === p}>{d.phase === p ? `${p} · now` : p}</Tag></Fragment>
          ))}</div>
          <p className="lf-muted" style={{ fontSize: 14 }}>Set by deployment (SERVICE_PHASE). This page only shows it. Changing the phase never sends email.</p>
          {d.phase === 'CLOSED'
            ? <Alert tone="danger" title="The server can’t read the phase">New sign-ups and the waitlist are closed. Check SERVICE_PHASE, APP_URL and BETA_URL.</Alert>
            : d.phase === 'CBT' && <Alert tone="info" title="Missing or invalid value closes new access">Staff see an error here if the server can’t read the phase.</Alert>}
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="ops-phases">
          <h2 id="ops-phases" className="lf-h2">Phase history</h2>
          {d.history.length ? (
            <table className="lf-table lf-opsc" aria-labelledby="ops-phases">
              <thead><tr><th>Change</th><th>By</th><th>When</th><th>Result</th></tr></thead>
              <tbody>{d.history.map((h) => (
                <tr key={h.id}>
                  <td>{h.fromPhase ?? '(unset)'} → {h.toPhase}</td><td data-label="By">{h.actor ?? '—'}</td>
                  <td data-label="When" className="lf-nowrap">{when(h.observedAt)}</td><td><StateTag map={RESULT} s={h.result ?? 'none'} /></td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="lf-caption">No phase changes recorded yet.</p>}
        </section>
      </div>
      <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="ops-before">
        <h2 id="ops-before" className="lf-h2">Before you send the opening email</h2>
        <ul className="lf-ops-checks">{checks.map((c, i) => (
          <li key={c}><Checkbox label={c} checked={done[i]} onChange={(e) => setDone(done.map((x, j) => (j === i ? e.target.checked : x)))} /></li>
        ))}</ul>
        <p className="lf-muted" style={{ fontSize: 14, borderTop: '1px solid var(--color-border-subtle)', paddingTop: 12 }}>{active.toLocaleString('en-US')} active sign-ups now. Cancelled ones are removed again right before sending.</p>
        {status === 'sending' || status === 'paused' ? (
          <>
            <Alert tone={status === 'paused' ? 'warning' : 'info'} title={status === 'paused' ? 'Sending is paused' : 'Sending now'}><Link className="lf-link" href="/ops/waitlist?view=sending">See sending status</Link></Alert>
            {status === 'sending'
              ? <Button variant="secondary" size="lg" fullWidth loading={pending} onClick={() => act(() => pauseCampaign(), 'Paused')}>Pause sending</Button>
              : <Button variant="primary" size="lg" fullWidth loading={pending} disabled={!open} onClick={() => act(() => resumeCampaign(), 'Sending again')}>Resume sending</Button>}
          </>
        ) : (
          <Button variant="primary" size="lg" fullWidth leadingIcon={<Send size={16} />} loading={pending} disabled={!ready} onClick={() => setAsking(true)}>Start sending</Button>
        )}
        {d.sendState === 'no_mail' && <Alert tone="warning" title="Mail sending isn’t set up" />}
        <p className="lf-caption">Unlocks when the phase is OBT and every check is done.</p>
      </section>
      <Dialog open={asking} onOpenChange={setAsking} title={`Send the opening email to ${active.toLocaleString('en-US')} people?`} description={`${host} is open and all checks are done. Sent emails can’t be taken back.`}
        footer={<><Button variant="ghost" onClick={() => setAsking(false)}>Cancel</Button><Button variant="primary" leadingIcon={<Send size={16} />} onClick={send}>Start sending</Button></>} />
    </div>
  );
}
