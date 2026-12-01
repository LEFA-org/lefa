import { Download, PackageCheck, ShoppingBag, Sparkles, Trash2 } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { deleteWanted, receiveWanted } from '@/actions/parts';
import { BackButton } from '@/components/BackButton';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { WantedTable } from '@/components/parts/WantedTable';
import { WantedPlanBar } from '@/components/plan/WantedPlanBar';
import { apiClientLoader } from '@/lib/api';
import { useRoot } from '@/lib/root';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/wanted';

export const clientLoader = apiClientLoader<typeof load>('wanted');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Wanted List');

export default function WantedPage() {
  const { l, plan } = useLoaderData<typeof clientLoader>(); const { commerce } = useRoot(); const t = useT();
  const left = l.lines.reduce((s, x) => s + Math.max(0, x.qty - x.received), 0);
  const dl = (f: string) => `/api/wanted/${l.id}/export?format=${f}`;
  return (
    <main className="lf-page">
      <div className="lf-detail__top"><BackButton fallback="/library?tab=wanted" /></div>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16, alignItems: 'flex-end', marginBottom: 20 }}>
        <div className="lf-stack" style={{ gap: 6 }}>
          <h1 className="lf-title">{l.name}</h1>
          <p className="lf-caption">{t.plural(l.kinds, 'kind')} · {t.plural(l.pieces, 'piece')} · {left ? t('{n} still to get', { n: t.num(left) }) : t('all received')} · {t('updated {ago}', { ago: t.ago(l.updatedAt) })}{l.projectId && <> · <Link href={`/projects/${l.projectId}?tab=parts`} style={{ textDecoration: 'underline' }}>{l.projectTitle}</Link></>}</p>
        </div>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <ActionButton action={deleteWanted.bind(null, l.id)} variant="ghost" size="md" icon={<Trash2 size={16} />} confirm={t('Delete this Wanted List?')}>{t('Delete')}</ActionButton>
          {left > 0 && <a className="ult-button" data-variant="secondary" data-size="md" href={dl('csv')} download><Download size={16} aria-hidden /><span className="ult-button__label">CSV</span></a>}
          {left > 0 && <a className="ult-button" data-variant="secondary" data-size="md" href={dl('bricklink')} download><Download size={16} aria-hidden /><span className="ult-button__label">BrickLink XML</span></a>}
          {left > 0 && <ActionButton action={receiveWanted.bind(null, l.id)} variant="secondary" size="md" icon={<PackageCheck size={16} />} confirm={t('Add everything still to get to My parts?')}>{t('I got these')}</ActionButton>}
          {left > 0 && <LinkButton href={`/library/wanted/${l.id}/plan`} variant={commerce ? 'secondary' : 'primary'} icon={<Sparkles size={16} />}>{t('Plan purchase')}</LinkButton>}
          {commerce && left > 0 && <LinkButton href={`/get-parts/${l.id}`} variant="primary" icon={<ShoppingBag size={16} />}>{t('Get parts from Lefa')}</LinkButton>}
        </div>
      </div>
      <p className="lf-caption" style={{ marginBottom: 12 }}>{t('Upload the XML on BrickLink (Wanted › Upload) or Rebrickable. Lines we couldn’t match for sure carry a “Check:” note in the file — look at them before you order. As parts arrive, set Received and they’re added to My parts.')}</p>
      {left > 0 && <WantedPlanBar listId={l.id} s={plan} />}
      <WantedTable listId={l.id} lines={l.lines} plan={left > 0 ? plan : undefined} />
    </main>
  );
}
