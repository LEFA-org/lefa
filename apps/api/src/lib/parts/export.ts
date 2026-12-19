import { catalog, toBrickLink } from './catalog';
import { toBrickLinkXml, toCsv, type BrickLinkItem } from './io';

/** 내보내기 파일. 확실하지 않은 줄은 BrickLink REMARKS에 "Check: …"로 남긴다(G4 · G5) */
/** bl · note: 창작자가 정한 BrickLink 번호 · 색, 줄마다 붙일 메모(부품 확인, PT03) — 있으면 카탈로그로 맞춘 것 대신. tail: 파일 끝에 덧붙일 XML 주석 줄 */
export async function exportFile(lines: { part: string; color: number; qty: number; bl?: { itemId: string; color: number | null }; note?: string | null; condition?: 'new' | 'used' | 'any' }[], format: string, name: string, tail: string[] = []): Promise<Response> {
  const safe = name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'parts';
  if (format === 'csv') return new Response(toCsv(lines), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${safe}.csv"` } });
  const cat = await catalog();
  const items: BrickLinkItem[] = lines.map((l) => {
    if (l.bl) return { itemId: l.bl.itemId, color: l.bl.color, qty: l.qty, condition: l.condition ?? 'any', remarks: l.note ?? undefined };
    const b = toBrickLink(cat, l.part, l.color); return { itemId: b.itemId, color: b.color, qty: l.qty, condition: 'any', remarks: b.check ?`Check: ${b.check} (LDraw ${l.part}/${l.color})` : undefined };
  });
  const comment = (s: string) => `<!-- ${s.replace(/--/g, '-')} -->`;
  return new Response(toBrickLinkXml(items) + tail.map((s) => `${comment(s)}\n`).join(''), { headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="${safe}-bricklink.xml"` } });
}
