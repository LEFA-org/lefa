import { useState, useTransition } from 'react';
import { Alert, Button, Checkbox, Dialog, useToast } from 'ultima-ds';
import { setProjectStatus } from '@/actions/studio';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';

type Pick = { id: string; title: string; needsRights: boolean };

// 고른 프로젝트를 한 번에 공개한다. 처음 공개하는 것이 있으면 권리 확인을 한 번만 받고, 되지 않는 것(사진 · 모델이 없는 것)은 이유와 함께 남긴다
export function PublishSelected({ list, onDone }: { list: Pick[]; onDone: (failedIds: string[]) => void }) {
  const [open, setOpen] = useState(false); const [ok, setOk] = useState(false); const [failed, setFailed] = useState<{ title: string; error: string }[]>([]);
  const [pending, start] = useTransition(); const router = useRouter(); const { toast } = useToast(); const t = useT();
  const needsRights = list.some((p) => p.needsRights);
  const go = () => start(async () => {
    const bad: { id: string; title: string; error: string }[] = [];
    let done = 0;
    for (const p of list) { // 하나씩 — 서버가 프로젝트마다 사진 · 모델과 권리를 확인한다
      const r = await setProjectStatus(p.id, 'published', needsRights && ok, 'public'); // 한 번에 공개는 늘 public (링크 공개는 프로젝트마다 고른다)
      if (r?.error) bad.push({ id: p.id, title: p.title, error: r.error }); else done++;
    }
    router.refresh();
    if (!bad.length) { setOpen(false); setFailed([]); toast({ title: t('Published {n}', { n: done }), tone: 'success' }); onDone([]); return; }
    setFailed(bad); onDone(bad.map((b) => b.id));
    toast({ title: done ? t('Published {n} · {m} couldn’t be published', { n: done, m: bad.length }) : t('{m} couldn’t be published', { m: bad.length }), tone: 'danger' });
  });
  return (
    <>
      <Button size="sm" variant="primary" disabled={!list.length} onClick={() => { setFailed([]); setOpen(true); }}>{t('Publish selected ({n})', { n: list.length })}</Button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)} size="md" title={t('Publish the selected projects?')}
        description={t('Everyone can see them. Showing them on Lefa is the only thing this allows — downloads and building copies follow each project’s Rights & permissions.')}
        footer={<><Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>{failed.length ? t('Close') : t('Cancel')}</Button>{(!failed.length) && <Button variant="primary" disabled={needsRights && !ok} loading={pending} onClick={go}>{t('Publish selected ({n})', { n: list.length })}</Button>}</>}>
        <div className="lf-stack" style={{ gap: 12 }}>
          {!failed.length && <ul className="lf-sp__bulklist">{list.slice(0, 6).map((p) => <li key={p.id} className="lf-clamp1">{p.title}</li>)}{list.length > 6 && <li className="lf-caption">{t('and {n} more', { n: list.length - 6 })}</li>}</ul>}
          {failed.length > 0 && <Alert tone="danger" title={t('{m} couldn’t be published', { m: failed.length })}><ul className="lf-sp__bulklist">{failed.map((f, i) => <li key={i}><b>{f.title}</b> — {t(f.error)}</li>)}</ul></Alert>}
          {needsRights && !failed.length && <Checkbox label={t('I made these, or I have the right to share them and their files.')} checked={ok} onChange={(e) => setOk(e.currentTarget.checked)} />}
        </div>
      </Dialog>
    </>
  );
}
