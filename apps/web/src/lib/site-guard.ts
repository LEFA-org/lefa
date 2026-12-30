// 화면 라우트 가드 (계약 §1.1 · §1.3): loader 없는 화면(/about · /help · 법적 안내 · /signup 등)은 root만 지나가 API 게이트가 못 막는다.
// root loader가 lib/site-move의 규칙을 적용한다 — SSR에서도, 화면 안 이동에서도 (이동할 때마다 root를 다시 읽는다). 화면 모양은 바꾸지 않는다
import type { Access } from '@api/lib/cbt-access';
import type { Phase, Site } from '@api/lib/service-phase';
import { screenMove } from '@api/lib/site-move';

export type GuardData = { phase: Phase; site: Site; access: Access; betaUrl: string };

/** 이 화면을 열면 어디로 보내는가 (null = 그대로) */
export const guardMove = (d: GuardData, url: Pick<URL, 'pathname' | 'search'>, appUrl: string): string | null =>
  screenMove({ phase: d.phase, site: d.site, access: d.access, path: url.pathname, search: url.search, appUrl, betaUrl: d.betaUrl });

/** React Router 8은 loader에 받은 주소 그대로의 request를 준다 — 화면 안 이동의 .data · _routes를 떼야 게이트와 API가 화면 주소를 본다 */
export function pageUrl(raw: string): URL {
  const u = new URL(raw);
  u.pathname = u.pathname.endsWith('/_.data') ? u.pathname.slice(0, -'_.data'.length) : u.pathname.replace(/\.data$/, '');
  if (u.searchParams.has('_routes')) u.searchParams.delete('_routes');
  return u;
}
