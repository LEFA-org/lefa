// Photo Mode 브라우저 분석 이벤트 (POST /api/events · lib/photo-events 서버 · docs/analytics-events.md "Photo Mode").
// 브라우저에만 있는 일만: photo_opened · composition_selected · capture_requested · render_finished · photo_downloaded · photo_failed. result_saved · photo_applied는 서버가 남긴다.
// 보충(detail)은 정해 둔 낱말만 — 이미지 · 작품명 · 촬영 설정은 보내지 않는다. 세지 못해도 화면은 그대로: 기다리지도 던지지도 않는다
export type PhotoBeacon = 'photo_opened' | 'composition_selected' | 'capture_requested' | 'render_finished' | 'photo_downloaded' | 'photo_failed';
export type PhotoBeaconDetail = { stage?: 'open' | 'composition' | 'render' | 'save' | 'apply' | 'download'; ms?: number; tier?: 'low' | 'mid' | 'high'; parts?: 'lt100' | '100-999' | '1000-4999' | '5000plus'; code?: string };

export function sendPhotoEvent(kind: PhotoBeacon, workId: string, detail?: PhotoBeaconDetail) {
  try {
    // 서버는 code를 소문자 · 숫자 · _ 24자 안으로만 받는다 (SAVE_FAILED → save_failed)
    const d = detail?.code ? { ...detail, code: detail.code.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 24) } : detail;
    const body = { kind, target: { kind: 'project', id: workId }, ...(d ? { detail: d } : {}) };
    void fetch('/api/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);
  } catch { /* 세지 못해도 간다 */ }
}
