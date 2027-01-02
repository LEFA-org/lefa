// 카탈로그 파일의 모양 · 저장 키만 (node:fs · node:os 없이 — API가 읽는 쪽에서 쓰고 Workers 번들에 들어간다). 만드는 쪽은 catalog.ts
export const CATALOG_KEY = 'catalog/ldraw.json';
/** 카탈로그를 만든 라이브러리의 지문. 라이브러리가 바뀌면 카탈로그를 다시 만든다 */
export const CATALOG_STAMP_KEY = 'catalog/ldraw.stamp';
/** parts: 번호 → [이름, BrickLink 번호 | null, 옮겨 간 번호 | null] · colors: 코드 → [이름, #rgb] */
export type Catalog = { builtAt: string; parts: Record<string, [string, string | null, string | null]>; colors: Record<string, [string, string]> };
