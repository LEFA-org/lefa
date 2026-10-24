import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { FileRejected } from './inspect.js';

/** Opens the PDF with pdf.js (no script/eval/fonts) to prove it is readable and count its pages. */
export async function pdfPageCount(bytes: Buffer): Promise<number> {
  try {
    const task = getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0 });
    const doc = await task.promise;
    const n = doc.numPages;
    // Touch every page so a truncated file with a valid header still fails ("페이지 누락 시 오류 보고").
    for (let i = 1; i <= n; i++) await doc.getPage(i);
    await task.destroy();
    if (n < 1) throw new Error('no pages');
    return n;
  } catch {
    throw new FileRejected('pdf_unreadable', 'PDF를 열 수 없거나 일부 페이지가 손상되었습니다.');
  }
}
