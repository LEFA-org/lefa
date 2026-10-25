import { Badge } from '@lefa/ui';
import { Link } from '@/components/Link';
import '@/components/build/build.css';

/** Part + colour cell. Ids outside the catalog are shown as typed and flagged 미확인 — never guessed. */
export function PartCell({ partId, partName, colorId, colorName, colorRgb, known = true }: {
  partId: string; partName: string | null; colorId: number; colorName: string | null; colorRgb: string | null; known?: boolean;
}) {
  return (
    <div>
      {partName ? <Link href={`/parts/${encodeURIComponent(partId)}`} className="bld-part-id">{partId}</Link> : <span className="bld-part-id">{partId}</span>}
      {!known && <> <Badge tone="warning">미확인 품번</Badge></>}
      {partName && <><br /><span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{partName}</span></>}
      <br />
      <span style={{ fontSize: 'var(--lefa-text-xs)' }}>
        {colorRgb && <span className="bld-swatch" style={{ background: colorRgb }} aria-hidden />}
        {colorName ?? <span className="lefa-muted">색 {colorId}</span>}
      </span>
    </div>
  );
}
