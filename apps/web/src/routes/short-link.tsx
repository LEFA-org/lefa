// /r/:slug (ML-106): 영상 엔딩의 짧은 주소. API 로더가 작품 화면으로 보내거나(302) Page not found(404 — 사이트 머리 아래 보통의 404 화면).
// 보내는 응답은 저장하지 않는다(no-store): 작품을 언제든 비공개로 내릴 수 있어서, 캐시에 남은 이동이 내린 뒤에도 사람을 보내면 안 된다.
// 검색엔진은 /r/을 읽지 않는다 (robots.txt Disallow · 이 응답의 X-Robots-Tag) — 색인은 작품 화면 주소로만
import type { LoaderFunctionArgs } from 'react-router';
import { apiLoader } from '@/lib/api.server';
import type { load } from '@api/loaders/short-link';

const fetchTarget = apiLoader<typeof load>('short-link');

export async function loader(args: LoaderFunctionArgs) {
  try { return await fetchTarget(args); } catch (e) {
    if (e instanceof Response && e.status >= 300 && e.status < 400) { e.headers.set('cache-control', 'no-store'); e.headers.set('x-robots-tag', 'noindex, nofollow'); }
    throw e;
  }
}

export const meta = () => [{ name: 'robots', content: 'noindex' }];

export default function ShortLink() {
  return null;
}
