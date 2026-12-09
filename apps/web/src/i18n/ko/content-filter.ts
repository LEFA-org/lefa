// 부적절한 말 검사 (ko) — 서버(apps/api/src/lib/content-filter.ts)가 돌려주는 문장
import type { Catalog } from '..';

export const contentFilter: Catalog = {
  'Please don’t use inappropriate words here.': '이곳에는 부적절한 표현을 쓸 수 없어요. 다른 말로 바꿔 주세요.',
};
