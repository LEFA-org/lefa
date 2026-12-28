import { Download, MoreHorizontal, PackageCheck, ShoppingBag, Sparkles, Trash2 } from 'lucide-react';
import { useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { DropdownMenu, IconButton, MenuItem, useToast } from 'ultima-ds';
import { deleteWanted, receiveWanted } from '@/actions/parts';
import { BackButton } from '@/components/BackButton';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { WantedTable } from '@/components/parts/WantedTable';
import { WantedPlanBar } from '@/components/plan/WantedPlanBar';
import { apiClientLoader } from '@/lib/api';
import { useRoot } from '@/lib/root';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import '@/styles/plan.css';
import { wantedName } from '@/lib/wanted-name';
import type { load } from '@api/loaders/wanted';

export const clientLoader = apiClientLoader<typeof load>('wanted');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Wanted List');

export default function WantedPage() {
  const { l, plan } = useLoaderData<typeof clientLoader>(); const { commerce } = useRoot(); const t = useT();
  const left = l.lines.reduce((s, x) => s + Math.max(0, x.qty - x.received), 0);
  return (
    <main className="lf-page">
      <div className="lf-detail__top"><BackButton fallback="/library?tab=wanted" /></div>
      <div className="lf-wl__head">
        <div className="lf-stack" style={{ gap: 6 }}>
          <h1 className="lf-title">{wantedName(t, l.name)}</h1>
          <p className="lf-caption">{t.plural(l.kinds, 'kind')} · {t.plural(l.pieces, 'piece')} · {left ? t('{n} still to get', { n: t.num(left) }) : t('all received')} · {t('updated {ago}', { ago: t.ago(l.updatedAt) })}</p>
          {l.projectId && <p><Link href={`/projects/${l.projectId}?tab=parts`} className="lf-wl__work">{t('See the work {title}', { title: l.projectTitle ?? '' })}</Link></p>}
        </div>
        {/* 주 단추 둘은 같은 폭, 내려받기 · 삭제는 ⋯ */}
        <div className="lf-wl__actions">
          {left > 0 && <LinkButton href={`/library/wanted/${l.id}/plan`} variant={commerce ? 'secondary' : 'primary'} icon={<Sparkles size={16} />}>{t('Plan purchase')}</LinkButton>}
          {commerce && left > 0 && <LinkButton href={`/get-parts/${l.id}`} variant="primary" icon={<ShoppingBag size={16} />}>{t('Get parts from Lefa')}</LinkButton>}
          {left > 0 && <ActionButton action={receiveWanted.bind(null, l.id)} variant="secondary" size="md" icon={<PackageCheck size={16} />} confirm={t('Add everything still to get to My parts?')}>{t('I got these')}</ActionButton>}
          <ListMenu listId={l.id} left={left} />
        </div>
      </div>
      <p className="lf-caption" style={{ marginBottom: 12 }}>{t('Upload the XML on BrickLink (Wanted › Upload) or Rebrickable. Lines we couldn’t match for sure carry a “Check:” note in the file — look at them before you order. As parts arrive, set Received and they’re added to My parts.')}</p>
      {left > 0 && <WantedPlanBar listId={l.id} s={plan} />}
      <WantedTable listId={l.id} lines={l.lines} plan={left > 0 ? plan : undefined} />
    </main>
  );
}

function ListMenu({ listId, left }: { listId: string; left: number }) {
  const t = useT(); const ask = useConfirm(); const { toast } = useToast(); const router = useRouter(); const [pending, start] = useTransition();
  const download = (f: string) => { location.href = `/api/wanted/${listId}/export?format=${f}`; };
  const remove = async () => {
    if (!(await ask(t('Delete this Wanted List?')))) return;
    start(async () => { const r = await deleteWanted(listId); if (r?.error) toast({ title: r.error, tone: 'danger' }); router.refresh(); });
  };
  return (
    <DropdownMenu aria-label={t('More')} width={240} trigger={<IconButton variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('More')} disabled={pending} />}>
      {left > 0 && <MenuItem icon={<Download size={16} />} onClick={() => download('csv')}>CSV</MenuItem>}
      {left > 0 && <MenuItem icon={<Download size={16} />} onClick={() => download('bricklink')}>BrickLink XML</MenuItem>}
      <MenuItem danger icon={<Trash2 size={16} />} onClick={remove}>{t('Delete')}</MenuItem>
    </DropdownMenu>
  );
}
