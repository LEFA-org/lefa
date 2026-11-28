import 'server-only';
import type { Catalog } from '@lefa/pipeline/catalog';
import { LDRAW_TO_BRICKLINK } from './colors';

/** 색 고르기 목록: BrickLink와 짝이 있는 흔한 색 먼저, 나머지는 이름순. 16(본색) · 24(외곽선)은 뺀다 */
export function colorChoices(cat: Catalog): { code: number; name: string }[] {
  const common = new Set(Object.keys(LDRAW_TO_BRICKLINK).map(Number));
  return Object.entries(cat.colors).map(([code, [name]]) => ({ code: Number(code), name })).filter((c) => c.code !== 16 && c.code !== 24)
    .sort((a, b) => Number(common.has(b.code)) - Number(common.has(a.code)) || a.name.localeCompare(b.name));
}
