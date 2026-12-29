// 글자로 적는 사이트 주소 (https:// 없이 — 공유 카드 · 영상 엔딩처럼 링크를 걸 수 없는 곳). 한 곳에서 정한다:
// APP_URL의 호스트, 없으면 이 요청이 본 호스트 (웹 서버 · Vite가 x-forwarded-host로 알려 준다 — routes/seo · google과 같은 규칙)

/** 사이트 호스트 ("lefa.pics", 개발은 "localhost:3000") */
export function siteHost(h: Headers): string {
  try { return new URL(process.env.APP_URL || `http://${h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost'}`).host; } catch { return 'lefa'; }
}

/** 사이트 origin ("https://lefa.pics") — 누르거나 찍어서 여는 주소(QR)에. 호스트 규칙은 siteHost와 같다 */
export function siteOrigin(h: Headers): string {
  try { return new URL(process.env.APP_URL || `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost'}`).origin; } catch { return 'https://lefa.pics'; }
}

/** 작품 공개 화면의 주소 (https:// 없이) — 공유 카드 */
export const workAddress = (host: string, workId: string) => `${host}/projects/${workId}`;

/** 작품의 짧은 주소 (https:// 없이, ML-106) — 영상 엔딩의 주소 줄. /r/<slug>가 작품 화면으로 보낸다 (lib/short-links) */
export const shortAddress = (host: string, slug: string) => `${host}/r/${slug}`;
