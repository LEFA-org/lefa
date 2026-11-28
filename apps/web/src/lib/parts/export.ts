import 'server-only';
import { catalog, toBrickLink } from './catalog';
import { toBrickLinkXml, toCsv, type BrickLinkItem } from './io';

/** 내보내기 파일. 확실하지 않은 줄은 BrickLink REMARKS에 "Check: …"로 남긴다(G4 · G5) */
export async function exportFile(lines: { part: string; color: number; qty: number }[], format: string, name: string): Promise<Response> {
  const safe = name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'parts';
  if (format === 'csv') return new Response(toCsv(lines), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${safe}.csv"` } });
  const cat = await catalog();
  const items: BrickLinkItem[] = lines.map((l) => { const b = toBrickLink(cat, l.part, l.color); return { itemId: b.itemId, color: b.color, qty: l.qty, condition: 'any', remarks: b.check ? `Check: ${b.check} (LDraw ${l.part}/${l.color})` : undefined }; });
  return new Response(toBrickLinkXml(items), { headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="${safe}-bricklink.xml"` } });
}
