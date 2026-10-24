import sharp from 'sharp';
import { FileRejected } from './inspect.js';

/** Display derivatives, stored next to the original as `<storage_key>.<variant>.webp`. */
export const VARIANTS = { thumb: 640, large: 1600 } as const;
export type Variant = keyof typeof VARIANTS;

const MAX_ORIGINAL_EDGE = 4096;
const MAX_INPUT_PIXELS = 50_000_000; // decompression-bomb guard

export interface ProcessedImage {
  original: Buffer;
  width: number;
  height: number;
  variants: Record<Variant, Buffer>;
}

/**
 * Re-encodes an uploaded image: applies EXIF orientation, drops all metadata (EXIF/GPS/XMP/ICC
 * comments), caps the original size and renders WebP display variants. Decoding is the real
 * "is this an image" check — anything libvips cannot decode is rejected.
 */
export async function processImage(raw: Buffer, mime: string): Promise<ProcessedImage> {
  try {
    const base = () => sharp(raw, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' }).rotate();
    let pipeline = base().resize({ width: MAX_ORIGINAL_EDGE, height: MAX_ORIGINAL_EDGE, fit: 'inside', withoutEnlargement: true });
    pipeline = mime === 'image/png' ? pipeline.png({ compressionLevel: 9 })
      : mime === 'image/webp' ? pipeline.webp({ quality: 90 })
      : pipeline.jpeg({ quality: 90, mozjpeg: true });
    const { data: original, info } = await pipeline.toBuffer({ resolveWithObject: true });
    const variants = {} as Record<Variant, Buffer>;
    for (const [name, width] of Object.entries(VARIANTS) as Array<[Variant, number]>) {
      variants[name] = await base().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    }
    return { original, width: info.width, height: info.height, variants };
  } catch (err) {
    if (err instanceof FileRejected) throw err;
    throw new FileRejected('corrupt', '이미지를 읽을 수 없습니다. 손상되었거나 지원하지 않는 형식입니다.');
  }
}
