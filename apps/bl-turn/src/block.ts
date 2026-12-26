// 브라우저 시간(= 돈)을 아끼려고 읽는 데 필요 없는 것은 막는다: 이미지·미디어·글꼴·스타일과 광고·분석 호스트.
// 문서·스크립트·XHR은 절대 막지 않는다 — AWS WAF 챌린지(awswaf.com 스크립트·토큰 요청)와 사이트 스크립트(_var_item)가 그 위에서 돈다.
// 읽기는 HTML 글자(page.content())라 CSS가 없어도 결과가 같다.
const BLOCK_TYPES = new Set(['image', 'media', 'font', 'stylesheet']);
const BLOCK_HOSTS = /(?:^|\.)(?:google-analytics\.com|googletagmanager\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|facebook\.net|connect\.facebook\.com|hotjar\.com|clarity\.ms|taboola\.com|criteo\.com|adnxs\.com|amazon-adsystem\.com|snowplowanalytics\.com)$/i;

export function shouldBlock(resourceType: string, url: string): boolean {
  if (BLOCK_TYPES.has(resourceType)) return true;
  if (/\/bl-snowplow\.js(?:$|\?)/.test(url)) return true;
  try { return BLOCK_HOSTS.test(new URL(url).hostname); } catch { return false; }
}
