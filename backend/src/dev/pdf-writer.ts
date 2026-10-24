/**
 * Tiny PDF writer for seed data and tests: A5 pages with a title, text lines (ASCII) and simple
 * coloured blocks. Produces a structurally valid PDF (xref offsets, trailer) that pdf.js opens.
 */
export interface PdfPage { title: string; lines?: string[]; blocks?: Array<{ x: number; y: number; w: number; h: number; rgb: [number, number, number] }> }

const esc = (s: string) => s.replace(/[\\()]/g, (m) => '\\' + m).replace(/[^\x20-\x7e]/g, '?');

export function makePdf(pages: PdfPage[]): Buffer {
  const W = 420, H = 595; // A5 portrait, points
  const objects: string[] = [];
  const add = (body: string) => { objects.push(body); return objects.length; };
  const catalog = add(''); // placeholder, filled below
  const pagesObj = add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids: number[] = [];
  for (const p of pages) {
    const ops: string[] = [];
    for (const b of p.blocks ?? []) ops.push(`${b.rgb.map((v) => (v / 255).toFixed(3)).join(' ')} rg ${b.x} ${b.y} ${b.w} ${b.h} re f`);
    ops.push(`0 0 0 rg BT /F1 22 Tf 32 ${H - 60} Td (${esc(p.title)}) Tj ET`);
    (p.lines ?? []).forEach((l, i) => ops.push(`BT /F1 12 Tf 32 ${H - 96 - i * 18} Td (${esc(l)}) Tj ET`));
    const stream = ops.join('\n');
    const content = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** A small LDraw model: a stack of bricks over a base plate, with STEP markers. */
export function makeLdrModel(opts: { name: string; layers: Array<{ part: string; color: number; positions: Array<[number, number]> }> }): string {
  const lines = [`0 ${opts.name}`, `0 Name: ${opts.name.toLowerCase().replace(/\s+/g, '_')}.ldr`, '0 Author: LEFA seed'];
  opts.layers.forEach((layer, i) => {
    const y = -24 * i;
    for (const [x, z] of layer.positions) lines.push(`1 ${layer.color} ${x} ${y} ${z} 1 0 0 0 1 0 0 0 1 ${layer.part}`);
    lines.push('0 STEP');
  });
  return lines.join('\n') + '\n';
}
