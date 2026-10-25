import type { Tx } from '../db.js';

/**
 * A release's instruction files laid end to end: global page N ↔ (file, local page). Files and their
 * order are frozen with the release, so `p<N>` step refs stay valid for the life of a build session.
 */
export interface PageMap {
  total: number;
  files: Array<{ id: string; format: 'pdf' | 'image'; pageCount: number; firstPage: number; filename: string; byteSize: number }>;
}

export async function pageMap(tx: Tx, releaseId: string): Promise<PageMap> {
  const { rows } = await tx.query(
    `SELECT i.id, i.format, i.page_count, a.original_filename, a.byte_size
       FROM instruction_assets i JOIN assets a ON a.id = i.asset_id
      WHERE i.release_id = $1 ORDER BY i.sort_order, i.created_at`, [releaseId]);
  let next = 1;
  const files = rows.map((r) => {
    const f = { id: r.id as string, format: r.format, pageCount: r.page_count as number, firstPage: next, filename: r.original_filename, byteSize: Number(r.byte_size) };
    next += f.pageCount;
    return f;
  });
  return { total: next - 1, files };
}

export function locate(map: PageMap, page: number) {
  const file = map.files.find((f) => page >= f.firstPage && page < f.firstPage + f.pageCount);
  return file ? { file, localPage: page - file.firstPage + 1 } : null;
}

export const stepRef = (page: number) => `p${page}`;
