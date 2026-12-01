import { ExternalLink } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { BackButton } from '@/components/BackButton';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { AddPart, AddToWanted } from '@/components/parts/PartsClient';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import type { load } from '@api/loaders/part';

export const loader = apiLoader<typeof load>('part');
type Data = Awaited<ReturnType<typeof load>>;
export const meta = ({ loaderData: d }: { loaderData?: Data }) => title(d && !d.moved ? `${d.name} (${d.id})` : 'Part');

export default function PartPage() {
  const d = useLoaderData<typeof loader>(); const t = useT();
  if (d.moved) return <Moved to={d.moved.to} from={d.moved.from} />;
  const { id, name, bl, blSure, signedIn, lists, mine, colors } = d;
  return (
    <main className="lf-page lf-narrow">
      <div className="lf-detail__top"><BackButton fallback="/parts" /></div>
      <h1 className="lf-title">{name}</h1>
      <p className="lf-caption" style={{ marginTop: 6 }}>LDraw {id} · {blSure ? `BrickLink ${bl.itemId}` : t('BrickLink number not in LDraw (probably {id})', { id: bl.itemId })}</p>
      <div className="lf-row lf-row--wrap" style={{ gap: 8, margin: '20px 0 28px' }}>
        {signedIn ? <><AddPart colors={colors} part={id} label={t('Add to My parts')} variant="primary" /><AddToWanted part={id} colors={colors} lists={lists} /></>
          : <LinkButton href={`/login?next=${encodeURIComponent(`/parts/${id}`)}`} variant="primary">{t('Log in to add it')}</LinkButton>}
        <a className="ult-button" data-variant="ghost" data-size="md" href={`https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(bl.itemId)}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /><span className="ult-button__label">BrickLink</span></a>
        <a className="ult-button" data-variant="ghost" data-size="md" href={`https://rebrickable.com/parts/${encodeURIComponent(bl.itemId)}/`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /><span className="ult-button__label">Rebrickable</span></a>
      </div>
      {signedIn && <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={t('In My parts')}>
        <h2 className="lf-h2">{t('In My parts')}</h2>
        {mine.length ? mine.map((r) => (
          <div key={r.id} className="lf-row lf-row--between"><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: r.rgb }} />{r.colorName} · {r.condition === 'used' ? t('Used') : t.ctx('New', 'condition')}</span><span>{t.plural(r.qty, 'piece')}</span></div>
        )) : <p className="lf-caption">{t('You don’t have this part yet.')}</p>}
        <Link href="/library?tab=parts" className="lf-caption" style={{ textDecoration: 'underline' }}>{t('Open My parts')}</Link>
      </section>}
    </main>
  );
}

function Moved({ to, from }: { to: string; from: string }) {
  const t = useT();
  return <main className="lf-page lf-narrow"><h1 className="lf-title">#{from}</h1><p className="lf-caption" style={{ margin: '8px 0 16px' }}>{t('This number is now LDraw {to}.', { to })}</p><LinkButton href={`/parts/${encodeURIComponent(to)}`} variant="primary">{t('Open {to}', { to })}</LinkButton></main>;
}
