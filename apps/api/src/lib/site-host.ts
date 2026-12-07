// 글자로 적는 사이트 주소 (https:// 없이 — 공유 카드 · 영상 엔딩처럼 링크를 걸 수 없는 곳). 한 곳에서 정한다:
// APP_URL의 호스트, 없으면 이 요청이 본 호스트 (웹 서버 · Vite가 x-forwarded-host로 알려 준다 — routes/seo · google과 같은 규칙)

/** 사이트 호스트 ("lefa.pics", 개발은 "localhost:3000") */
export function siteHost(h: Headers): string {
  try { return new URL(process.env.APP_URL || `http://${h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost'}`).host; } catch { return 'lefa'; }
}

/** 작품 공개 화면의 주소 (https:// 없이) — 공유 카드와 영상 엔딩이 같은 모양 */
export const workAddress = (host: string, workId: string) => `${host}/projects/${workId}`;
