import { useEffect, useState, useTransition } from 'react';
import { find, grant, revoke } from '@/actions/cbt';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Dialog, Field, Input, Textarea, useToast } from '@/ui';

// Ops › Access와 Ops › Testers가 함께 쓰는 승인 · 회수 창 (동작은 그대로)

type Found = Awaited<ReturnType<typeof find>>;

export function ApproveDialog({ initial, onClose }: { initial: string; onClose: () => void }) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [input, setInput] = useState(initial); const [found, setFound] = useState<(Found & { for: string }) | null>(null); const [error, setError] = useState<string | null>(null);
  const text = input.trim();
  // 치는 동안은 묻지 않고, 잠깐 멈추면 누구인지 찾는다
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(() => { find(text).then((r) => setFound({ ...r, for: text }), () => setError('Something went wrong.')); }, 300);
    return () => clearTimeout(id);
  }, [text]);
  const who = found?.for === text ? found : null;
  const submit = () => start(async () => {
    if (!who || who.kind === 'none') return;
    const r = await grant(who.kind === 'account' ? { userId: who.userId } : { email: who.email });
    if (r && 'ok' in r) { toast({ title: who.kind === 'account' ? 'Access approved' : 'Invite saved', tone: 'success' }); onClose(); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Approve a tester" dismissible={false}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!who || who.kind === 'none'} onClick={submit}>Approve</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={error} />}
        <Field label="@handle or email"><Input value={input} onChange={(e) => { setInput(e.target.value); setError(null); }} autoComplete="off" /></Field>
        <div aria-live="polite">
          {who?.kind === 'email' && <Alert tone="info" title="No account uses this email yet">They confirm they own the address first. Access is linked to that account. Public sign-up never grants CBT access.</Alert>}
          {who?.kind === 'account' && <p className="lf-caption">Account {who.handle ? `@${who.handle} · ` : ''}{who.email}</p>}
          {who?.kind === 'none' && <p className="lf-caption">No account with that handle. Enter an email address to invite them.</p>}
        </div>
      </div>
    </Dialog>
  );
}

export function RevokeDialog({ id, invite, label, onClose }: { id: string; invite: boolean; label: string; onClose: () => void }) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [reason, setReason] = useState(''); const [error, setError] = useState<string | null>(null);
  const submit = () => start(async () => {
    const r = await revoke({ id, reason });
    if (r && 'ok' in r) { toast({ title: invite ? 'Invite cancelled' : 'Access revoked', tone: 'success' }); onClose(); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} dismissible={false}
      title={invite ? `Cancel the invite for ${label}?` : `Revoke access for ${label}?`}
      description={invite ? 'Signing up with this email no longer gives CBT access.' : 'Studio, Media Lab and files close on their next request. Their works are not deleted.'}
      footer={<><Button variant="ghost" onClick={onClose}>{invite ? 'Keep' : 'Cancel'}</Button><Button variant="danger" loading={pending} disabled={!reason.trim()} onClick={submit}>{invite ? 'Cancel invite' : 'Revoke access'}</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={error} />}
        <Field label="Reason"><Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required. Goes to the audit log with your name." /></Field>
      </div>
    </Dialog>
  );
}
