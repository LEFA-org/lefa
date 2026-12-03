import { useState, useTransition } from 'react';
import { Alert, Button, Checkbox, Dialog, useToast } from 'ultima-ds';
import { setProjectStatus } from '@/actions/studio';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';

// 공개 (13-06): 처음 공개할 때는 만든 사람이 권리를 확인한다 — 그 자리에서 대화상자로
// visibility: 공개할 때 쓰는 공개 범위 (S1, Publishing의 고르기) — 대화상자 문구만 바꾼다. 서버는 저장된 값으로 공개한다
export function PublishButton({ id, needsRights, label, variant = 'primary', visibility = 'public' }: { id: string; needsRights: boolean; label?: string; variant?: 'primary' | 'secondary'; visibility?: string }) {
  const [open, setOpen] = useState(false); const [ok, setOk] = useState(false); const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition(); const router = useRouter(); const { toast } = useToast(); const t = useT();
  const go = (confirm: boolean) => start(async () => {
    const r = await setProjectStatus(id, 'published', confirm);
    if (r?.error) { if (open) setError(r.error); else toast({ title: r.error, tone: 'danger' }); return; }
    setOpen(false); toast({ title: r?.message ?? t('Published'), tone: 'success' }); router.refresh();
  });
  return (
    <>
      <Button variant={variant} loading={pending && !open} onClick={() => (needsRights ? setOpen(true) : go(false))}>{label ?? t('Publish')}</Button>
      <Dialog open={open} onOpenChange={setOpen} size="md" title={t('Publish this project?')}
        description={visibility === 'unlisted'
          ? t('Only people with the link can see it. Showing it on Lefa is the only thing this allows — downloads and building copies follow your Rights & permissions.')
          : t('Everyone can see it. Showing it on Lefa is the only thing this allows — downloads and building copies follow your Rights & permissions.')}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>{t('Cancel')}</Button><Button variant="primary" disabled={!ok} loading={pending} onClick={() => go(true)}>{t('Publish')}</Button></>}>
        <div className="lf-stack" style={{ gap: 12 }}>
          {error && <Alert tone="danger" title={error} />}
          <Checkbox label={t('I made this, or I have the right to share it and these files.')} checked={ok} onChange={(e) => setOk(e.currentTarget.checked)} />
        </div>
      </Dialog>
    </>
  );
}
