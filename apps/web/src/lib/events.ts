// 브라우저가 남기는 분석 이벤트 (POST /api/events · docs/analytics-events.md). 유입처는 지금 주소의 utm_* 와 document.referrer —
// 서버가 호스트만 남기고 정리한다. 세지 못해도 화면은 그대로: 기다리지도, 던지지도 않는다 (봇 · 본인 · 하루 한 번은 서버가 거른다)
import { useEffect } from 'react';

export type ShareTarget = { kind: 'project' | 'post' | 'profile'; id: string };
// parts_exported: 공개 작품 페이지 Parts의 내려받기 (PT07) — detail은 'xml'(BrickLink Wanted List) · 'csv'
type ClientEvent = { kind: 'landing_view' } | { kind: 'waitlist_open'; detail: 'home' | 'work' | 'creator' | 'direct' } | { kind: 'share_clicked'; target: ShareTarget; detail: 'copy-link' | 'native' | 'card' } | { kind: 'parts_exported'; target: ShareTarget; detail: 'xml' | 'csv' };

// 대기 신청의 최초 유입: 이 탭에서 처음 본 utm_* 를 남겨 두었다가 신청 창 · 신청 때 보낸다
const FIRST_UTM = 'lefa:utm';
export type Utm = { source?: string; medium?: string; campaign?: string; content?: string };
const utmHere = (): Utm => {
  const q = new URLSearchParams(location.search);
  return Object.fromEntries((['source', 'medium', 'campaign', 'content'] as const).flatMap((k) => { const v = q.get(`utm_${k}`); return v ? [[k, v.slice(0, 200)]] : []; }));
};
export function firstUtm(): Utm {
  try {
    const kept = sessionStorage.getItem(FIRST_UTM);
    if (kept) return JSON.parse(kept) as Utm;
    const now = utmHere();
    if (Object.keys(now).length) sessionStorage.setItem(FIRST_UTM, JSON.stringify(now));
    return now;
  } catch { return {}; }
}

export function sendEvent(e: ClientEvent) {
  try {
    const first = firstUtm(); // 랜딩 · 작품에서 처음 본 유입을 기억한다
    const utm = e.kind === 'waitlist_open' ? first : utmHere();
    const body = { ...e, referrer: document.referrer || undefined, utm_source: utm.source, utm_medium: utm.medium, utm_campaign: utm.campaign, utm_content: utm.content };
    void fetch('/api/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);
  } catch { /* 세지 못해도 간다 */ }
}

// ── Media Lab 퍼널 (0059 · lib/media-events): 브라우저에만 있는 일만 — 열기 · "Make a video"를 누른 곳 · 미리보기 재생 · 다시 열기.
// 만들기 · 파일 · 템플릿 · 렌더는 서버가 남긴다. 프로젝트는 주어지지 않으면 지금 주소(/studio/media/projects/:id/…)에서 읽는다.
// 하루 한 번만 세는 것(열기 · 미리보기 · 다시 열기)은 이 탭에서도 한 번만 보낸다 — 재생을 누를 때마다 요청하지 않게
export type MediaEntry = 'work_page' | 'work_editor' | 'hub';
type MediaBeacon = 'media_opened' | 'preview_played' | 'project_reopened' | 'media_entry_clicked';
const sentToday = new Set<string>();
const projectInPath = () => /^\/studio\/media\/projects\/([0-9a-f-]{36})(\/|$)/i.exec(typeof location === 'undefined' ? '' : location.pathname)?.[1] ?? null;
export function sendMediaEvent(kind: MediaBeacon, o: { project?: string | null; entry?: MediaEntry } = {}) {
  try {
    const project = kind === 'preview_played' || kind === 'project_reopened' ? o.project ?? projectInPath() : null;
    if ((kind === 'preview_played' || kind === 'project_reopened') && !project) return;
    if (kind !== 'media_entry_clicked') {
      const key = `${new Date().toISOString().slice(0, 10)}:${kind}:${project ?? ''}`;
      if (sentToday.has(key)) return;
      sentToday.add(key);
    }
    const body = { kind, ...(project ? { target: { kind: 'media_project', id: project } } : {}), ...(kind === 'media_entry_clicked' ? { detail: o.entry } : {}) };
    void fetch('/api/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);
  } catch { /* 세지 못해도 간다 */ }
}
/** Media Lab 화면을 열었다 (하루 한 번) — 프로젝트 화면이면 다시 열기도 (만든 날이 오늘보다 앞인지는 서버가 본다) */
export function useMediaOpened(project?: string | null) {
  useEffect(() => { sendMediaEvent('media_opened'); if (project) sendMediaEvent('project_reopened', { project }); }, [project]);
}

/** 지금 주소의 utm_* 를 다른 주소(가입 화면)로 넘긴다 — 가입이 어디서 왔는지 세게 */
export function withUtm(href: string, search: string) {
  const from = new URLSearchParams(search); const u = new URL(href, 'http://x');
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) { const v = from.get(k); if (v) u.searchParams.set(k, v.slice(0, 200)); }
  return u.pathname + u.search;
}

// ── 제작 흐름 (PRD v3.1 6절): 서버가 익명으로 남긴다 ──
const ASSETS_AT = 'lefa:assets-at';
const post = (body: unknown) => { void fetch('/api/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined); };
/** 자료 선택을 마쳤다 — 첫 미리보기까지의 시간은 여기서부터 잰다 */
export function sendAssetsSelected(material: 'work' | 'upload' | 'photos' | 'sample') {
  try { sessionStorage.setItem(ASSETS_AT, String(Date.now())); post({ kind: 'assets_selected', detail: material }); } catch { /* 세지 못해도 간다 */ }
}
/** 미리보기를 보고 넘길 수 있게 됐다. 이 탭에서 자료를 고른 뒤의 첫 번만 */
export function sendPreviewReady(project: string) {
  try {
    const at = Number(sessionStorage.getItem(ASSETS_AT)); if (!at) return;
    sessionStorage.removeItem(ASSETS_AT);
    post({ kind: 'preview_ready', target: { kind: 'media_project', id: project }, elapsed: Math.max(0, Date.now() - at) });
  } catch { /* 같은 이유 */ }
}
/** 브라우저에서 만든 카드뉴스 ZIP */
export function sendCardExport(project: string, ok: boolean, elapsedMs: number) {
  post({ kind: ok ? 'export_finished' : 'export_failed', target: { kind: 'media_project', id: project }, elapsed: Math.max(0, Math.round(elapsedMs)) });
}
