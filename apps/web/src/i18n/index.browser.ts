// 브라우저용 카탈로그 (vite.config의 localeSplit이 index.ts 자리에 끼운다): 화면 언어 하나만 받는다. 영어는 받을 것이 없다
import type { Catalog } from '.';

export type { Catalog };
export const CATALOGS: Partial<Record<'ko' | 'ja', Catalog>> = {};
const LOAD = { ko: () => import('./ko').then((m) => m.ko), ja: () => import('./ja').then((m) => m.ja) };
const split = (lang: string): lang is keyof typeof LOAD => lang === 'ko' || lang === 'ja';

export const hasCatalog = (lang: string): boolean => !split(lang) || !!CATALOGS[lang];
export async function loadCatalog(lang: string): Promise<void> {
  if (split(lang) && !CATALOGS[lang]) CATALOGS[lang] = await LOAD[lang]();
}
