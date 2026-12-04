// 브라우저가 남기는 분석 이벤트 (POST /api/events · docs/analytics-events.md). 유입처는 지금 주소의 utm_* 와 document.referrer —
// 서버가 호스트만 남기고 정리한다. 세지 못해도 화면은 그대로: 기다리지도, 던지지도 않는다 (봇 · 본인 · 하루 한 번은 서버가 거른다)
export type ShareTarget = { kind: 'project' | 'post' | 'profile'; id: string };
// parts_exported: 공개 작품 페이지 Parts의 내려받기 (PT07) — detail은 'xml'(BrickLink Wanted List) · 'csv'
type ClientEvent = { kind: 'landing_view' } | { kind: 'share_clicked'; target: ShareTarget; detail: 'copy-link' | 'native' | 'card' } | { kind: 'parts_exported'; target: ShareTarget; detail: 'xml' | 'csv' };

export function sendEvent(e: ClientEvent) {
  try {
    const q = new URLSearchParams(location.search);
    const utm = (k: string) => q.get(`utm_${k}`) ?? undefined;
    const body = { ...e, referrer: document.referrer || undefined, utm_source: utm('source'), utm_medium: utm('medium'), utm_campaign: utm('campaign') };
    void fetch('/api/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);
  } catch { /* 세지 못해도 간다 */ }
}

/** 지금 주소의 utm_* 를 다른 주소(가입 화면)로 넘긴다 — 가입이 어디서 왔는지 세게 */
export function withUtm(href: string, search: string) {
  const from = new URLSearchParams(search); const u = new URL(href, 'http://x');
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) { const v = from.get(k); if (v) u.searchParams.set(k, v.slice(0, 200)); }
  return u.pathname + u.search;
}
