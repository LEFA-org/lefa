import { useState, useTransition } from 'react';
import { Alert, Button, Dialog, Field, Textarea, useToast } from 'ultima-ds';
import { appealDecision } from '@/actions/moderation';
import { useRouter } from '@/lib/navigation';

type Hidden = { reason: string; message: string; appeal: 'open' | 'accepted' | 'rejected' | null };

// 운영자가 숨긴 내 게시물 · 프로젝트 (Figma MOD04 · MOD05): 주인에게만 보이는 사유와 이의 제기
export function HiddenBanner({ kind, id, hidden }: { kind: 'post' | 'project'; id: string; hidden: Hidden }) {
  const [open, setOpen] = useState(false);
  const status = hidden.appeal === 'open' ? 'Your appeal is with us — a different person will look at it.'
    : hidden.appeal === 'rejected' ? 'Your appeal was reviewed and the decision stands.' : null;
  return (
    <div className="lf-stack lf-mod-banner" style={{ gap: 8 }}>
      <Alert tone="warning" title={`Hidden by Lefa — ${hidden.reason}`}>
        Only you can see this {kind}.{hidden.message ? ` “${hidden.message}”` : ''} {status ?? 'If you think this is a mistake, appeal and someone will look again.'}
      </Alert>
      {!hidden.appeal && <div><Button variant="secondary" size="sm" onClick={() => setOpen(true)}>Appeal</Button></div>}
      <AppealDialog open={open} onOpenChange={setOpen} reason={hidden.reason} kind={kind}
        send={(body) => appealDecision(kind, id, body)} />
    </div>
  );
}

export function AppealDialog({ open, onOpenChange, reason, kind, send }: {
  open: boolean; onOpenChange: (o: boolean) => void; reason: string; kind: string; send: (body: string) => Promise<{ ok?: true; error?: string } | undefined>;
}) {
  const [body, setBody] = useState(''); const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter();
  const submit = () => start(async () => {
    const r = await send(body);
    if (r?.error) { setError(r.error); return; }
    toast({ title: 'Appeal sent', tone: 'success' }); onOpenChange(false); router.refresh();
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="md" title="Appeal this decision"
      description={`Your ${kind} was hidden for ${reason}. Tell us why it should come back. A different person will review it.`}
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" disabled={!body.trim()} loading={pending} onClick={submit}>Send appeal</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={error} />}
        <Field label="Why should it come back?" helper="Up to 1,000 characters. One appeal per decision.">
          <Textarea value={body} maxLength={1000} rows={5} onChange={(e) => setBody(e.target.value)} placeholder="These are my own spare parts, not a shop…" />
        </Field>
      </div>
    </Dialog>
  );
}
