import { processImage } from './images.js';
import { pdfPageCount } from './pdf.js';

export interface ProcessedUpload {
  bytes: Buffer;
  width?: number;
  height?: number;
  variants: Record<string, Buffer>;
  pageCount?: number;
  /** Extra facts recorded in the upload audit event. */
  meta?: Record<string, unknown>;
}

/** Type-specific post-validation processing, run before anything is stored. */
export async function processUpload(bytes: Buffer, asset: { type: string; mime: string; purpose: string }): Promise<ProcessedUpload> {
  if (asset.type === 'image') {
    const img = await processImage(bytes, asset.mime);
    return { bytes: img.original, width: img.width, height: img.height, variants: img.variants, pageCount: asset.purpose === 'instructions' ? 1 : undefined };
  }
  if (asset.mime === 'application/pdf' && asset.purpose === 'instructions') {
    const pageCount = await pdfPageCount(bytes);
    return { bytes, variants: {}, pageCount, meta: { pageCount } };
  }
  return { bytes, variants: {} };
}
