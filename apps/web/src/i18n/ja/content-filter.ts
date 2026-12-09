// 부적절한 말 검사 (ja) — 서버(apps/api/src/lib/content-filter.ts)가 돌려주는 문장
import type { Catalog } from '..';

export const contentFilter: Catalog = {
  'Please don’t use inappropriate words here.': 'ここでは不適切な表現は使えません。ほかの言葉に変えてください。',
};
