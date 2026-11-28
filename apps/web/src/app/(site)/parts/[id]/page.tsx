import { ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackButton } from '@/components/BackButton';
import { LinkButton } from '@/components/LinkButton';
import { AddPart, AddToWanted } from '@/components/parts/PartsClient';
import { getViewer } from '@/lib/auth';
import { candidatesFor, catalog, partInfo, toBrickLink } from '@/lib/parts/catalog';
import { colorChoices } from '@/lib/parts/colors-list';
import { myParts, wantedListsOf } from '@/lib/queries/parts';
import { plural } from '@/lib/view';

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> { const id = decodeURIComponent((await params).id); const p = partInfo(await catalog(), id); return { title: p.known ? `${p.name} (${id})` : 'Part' }; }

export default async function PartPage({ params }: Props) {
  const id = decodeURIComponent((await params).id).toLowerCase();
  const [cat, viewer] = await Promise.all([catalog(), getViewer()]);
  const info = partInfo(cat, id);
  if (!info.known) { const c = candidatesFor(cat, id); if (c.length === 1) return <Moved to={c[0]!} from={id} />; notFound(); }
  const bl = toBrickLink(cat, id, 0);
  const blSure = !bl.check?.includes('no BrickLink number');
  const [inv, lists] = viewer ? await Promise.all([myParts(viewer.id), wantedListsOf(viewer.id)]) : [null, []];
  const mine = inv?.rows.filter((r) => r.part === id) ?? [];
  const colors = colorChoices(cat);
  return (
    <main className="lf-page lf-narrow">
      <div className="lf-detail__top"><BackButton fallback="/parts" /></div>
      <h1 className="lf-title">{info.name}</h1>
      <p className="lf-caption" style={{ marginTop: 6 }}>LDraw {id} · {blSure ? `BrickLink ${bl.itemId}` : `BrickLink number not in LDraw (probably ${bl.itemId})`}</p>
      <div className="lf-row lf-row--wrap" style={{ gap: 8, margin: '20px 0 28px' }}>
        {viewer ? <><AddPart colors={colors} part={id} label="Add to My parts" variant="primary" /><AddToWanted part={id} colors={colors} lists={lists.map((l) => ({ id: l.id, name: l.name }))} /></>
          : <LinkButton href={`/login?next=${encodeURIComponent(`/parts/${id}`)}`} variant="primary">Log in to add it</LinkButton>}
        <a className="ult-button" data-variant="ghost" data-size="md" href={`https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(bl.itemId)}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /><span className="ult-button__label">BrickLink</span></a>
        <a className="ult-button" data-variant="ghost" data-size="md" href={`https://rebrickable.com/parts/${encodeURIComponent(bl.itemId)}/`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /><span className="ult-button__label">Rebrickable</span></a>
      </div>
      {viewer && <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="In My parts">
        <h2 className="lf-h2">In My parts</h2>
        {mine.length ? mine.map((r) => (
          <div key={r.id} className="lf-row lf-row--between"><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: r.rgb }} />{r.colorName} · {r.condition === 'used' ? 'Used' : 'New'}</span><span>{plural(r.qty, 'piece')}</span></div>
        )) : <p className="lf-caption">You don’t have this part yet.</p>}
        <Link href="/library?tab=parts" className="lf-caption" style={{ textDecoration: 'underline' }}>Open My parts</Link>
      </section>}
    </main>
  );
}

function Moved({ to, from }: { to: string; from: string }) {
  return <main className="lf-page lf-narrow"><h1 className="lf-title">#{from}</h1><p className="lf-caption" style={{ margin: '8px 0 16px' }}>This number is now LDraw {to}.</p><LinkButton href={`/parts/${encodeURIComponent(to)}`} variant="primary">Open {to}</LinkButton></main>;
}
