import { useState, useTransition } from 'react';
import { Alert, Button, Checkbox, Dialog, useToast } from 'ultima-ds';
import { setProjectStatus } from '@/actions/studio';
import { useRouter } from '@/lib/navigation';

// 공개 (13-06): 처음 공개할 때는 만든 사람이 권리를 확인한다 — 그 자리에서 대화상자로
export function PublishButton({ id, needsRights, label = 'Publish', variant = 'primary' }: { id: string; needsRights: boolean; label?: string; variant?: 'primary' | 'secondary' }) {
  const [open, setOpen] = useState(false); const [ok, setOk] = useState(false); const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition(); const router = useRouter(); const { toast } = useToast();
  const go = (confirm: boolean) => start(async () => {
    const r = await setProjectStatus(id, 'published', confirm);
    if (r?.error) { if (open) setError(r.error); else toast({ title: r.error, tone: 'danger' }); return; }
    setOpen(false); toast({ title: r?.message ?? 'Published', tone: 'success' }); router.refresh();
  });
  return (
    <>
      <Button variant={variant} loading={pending && !open} onClick={() => (needsRights ? setOpen(true) : go(false))}>{label}</Button>
      <Dialog open={open} onOpenChange={setOpen} size="md" title="Publish this project?"
        description="Everyone can see it. Showing it on Lefa is the only thing this allows — downloads and building copies follow your Rights & permissions."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!ok} loading={pending} onClick={() => go(true)}>Publish</Button></>}>
        <div className="lf-stack" style={{ gap: 12 }}>
          {error && <Alert tone="danger" title={error} />}
          <Checkbox label="I made this, or I have the right to share it and these files." checked={ok} onChange={(e) => setOk(e.currentTarget.checked)} />
        </div>
      </Dialog>
    </>
  );
}
