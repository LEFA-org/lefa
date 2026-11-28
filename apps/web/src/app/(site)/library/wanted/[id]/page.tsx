import { Download, PackageCheck, Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { deleteWanted, receiveWanted } from '@/app/actions/parts';
import { BackButton } from '@/components/BackButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { requireViewer } from '@/lib/auth';
import { wantedList } from '@/lib/queries/parts';
import { plural, timeAgo } from '@/lib/view';

export const metadata: Metadata = { title: 'Wanted List' };

export default async function WantedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer(`/library/wanted/${id}`);
  const l = await wantedList(v.id, id); if (!l) notFound();
  const left = l.lines.reduce((s, x) => s + Math.max(0, x.qty - x.received), 0);
  const dl = (f: string) => `/api/wanted/${l.id}/export?format=${f}`;
  return (
    <main className="lf-page">
      <div className="lf-detail__top"><BackButton fallback="/library?tab=wanted" /></div>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16, alignItems: 'flex-end', marginBottom: 20 }}>
        <div className="lf-stack" style={{ gap: 6 }}>
          <h1 className="lf-title">{l.name}</h1>
          <p className="lf-caption">{plural(l.kinds, 'kind')} · {plural(l.pieces, 'piece')} · {left ? `${left.toLocaleString('en')} still to get` : 'all received'} · updated {timeAgo(l.updatedAt)}{l.projectId && <> · <Link href={`/projects/${l.projectId}?tab=parts`} style={{ textDecoration: 'underline' }}>{l.projectTitle}</Link></>}</p>
        </div>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <ActionButton action={deleteWanted.bind(null, l.id)} variant="ghost" size="md" icon={<Trash2 size={16} />} confirm="Delete this Wanted List?">Delete</ActionButton>
          {left > 0 && <a className="ult-button" data-variant="secondary" data-size="md" href={dl('csv')} download><Download size={16} aria-hidden /><span className="ult-button__label">CSV</span></a>}
          {left > 0 && <a className="ult-button" data-variant="secondary" data-size="md" href={dl('bricklink')} download><Download size={16} aria-hidden /><span className="ult-button__label">BrickLink XML</span></a>}
          {left > 0 && <ActionButton action={receiveWanted.bind(null, l.id)} variant="primary" size="md" icon={<PackageCheck size={16} />} confirm="Add everything still to get to My parts?">I got these</ActionButton>}
        </div>
      </div>
      <p className="lf-caption" style={{ marginBottom: 12 }}>Upload the XML on BrickLink (Wanted › Upload) or Rebrickable. Lines we couldn’t match for sure carry a “Check:” note in the file — look at them before you order.</p>
      <table className="lf-table">
        <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Need</th><th className="lf-num">Received</th><th className="lf-num">In My parts now</th></tr></thead>
        <tbody>
          {l.lines.map((x) => (
            <tr key={`${x.part}:${x.color}`}>
              <td><div style={{ fontWeight: 500 }}>{x.name}</div><div className="lf-caption">#{x.part}</div></td>
              <td><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: x.rgb }} />{x.colorName}</span></td>
              <td className="lf-num">{x.qty}</td><td className="lf-num">{x.received}</td><td className="lf-num">{x.haveNow}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
