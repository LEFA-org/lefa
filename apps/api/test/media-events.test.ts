// Media Lab 퍼널 이벤트의 순수 규칙 (DB 없음): 브라우저가 보낸 본문 검사 · 기기/브라우저 묶음 · 실패 코드 묶기 · 날/주 고르기. 정책은 docs/analytics-events.md "Media Lab"
import { describe, expect, it } from 'vitest';
import { ANALYTICS_CLIENTS, ANALYTICS_DAILY_ONCE_KINDS, ANALYTICS_EVENT_KINDS } from '@lefa/db';
import { CLIENT_CLASS_KINDS, CLIENT_KINDS, RENDER_KINDS } from '../src/lib/analytics-events';
import { clientClass } from '../src/lib/analytics-normalize';
import { ENTRY_SOURCES, MEDIA_CLIENT_KINDS, parseMediaClientEvent, renderFailCode } from '../src/lib/media-events';
import { MEDIA_STEPS, seriesByOf } from '../src/lib/media-funnel';

const ID = '3f0c1a52-8d4e-4b7a-9c61-2e5f7a9b0c1d';

describe('parseMediaClientEvent', () => {
  it('accepts opening Media Lab with nothing else', () => {
    expect(parseMediaClientEvent({ kind: 'media_opened' })).toEqual({ kind: 'media_opened' });
    expect(parseMediaClientEvent({ kind: 'media_opened', detail: null, target: null })).toEqual({ kind: 'media_opened' });
  });

  it('takes an entry click only from the three known places', () => {
    for (const detail of ENTRY_SOURCES) expect(parseMediaClientEvent({ kind: 'media_entry_clicked', detail })).toEqual({ kind: 'media_entry_clicked', detail });
    for (const detail of [undefined, '', 'Work_Page', 'email', 'hub ', 5, { a: 1 }]) expect(parseMediaClientEvent({ kind: 'media_entry_clicked', detail }), String(detail)).toHaveProperty('error');
    expect(parseMediaClientEvent({ kind: 'media_entry_clicked', detail: 'hub', target: { kind: 'project', id: ID } })).toHaveProperty('error');
  });

  it('needs a Media Lab project id for preview and reopen, and nothing more', () => {
    for (const kind of ['preview_played', 'project_reopened'] as const) {
      expect(parseMediaClientEvent({ kind, target: { kind: 'media_project', id: ID } })).toEqual({ kind, projectId: ID });
      expect(parseMediaClientEvent({ kind })).toHaveProperty('error');
      expect(parseMediaClientEvent({ kind, target: { kind: 'project', id: ID } })).toHaveProperty('error'); // 작품이 아니라 Media Lab 프로젝트
      expect(parseMediaClientEvent({ kind, target: { kind: 'media_project', id: 'not-a-uuid' } })).toHaveProperty('error');
      expect(parseMediaClientEvent({ kind, target: 'media_project' })).toHaveProperty('error');
      expect(parseMediaClientEvent({ kind, target: { kind: 'media_project', id: ID }, detail: 'x' })).toHaveProperty('error');
    }
    expect(parseMediaClientEvent({ kind: 'media_opened', target: { kind: 'media_project', id: ID } })).toHaveProperty('error');
  });

  it('refuses every kind the server records itself', () => {
    for (const kind of ['media_project_created', 'asset_imported', 'template_applied', 'render_requested', 'render_succeeded', 'render_failed', 'media_project_archived', 'media_rendered', 'landing_view', 'nope', 1, null]) {
      expect(parseMediaClientEvent({ kind }), String(kind)).toHaveProperty('error');
    }
  });
});

describe('making-flow events (0074)', () => {
  const at = { kind: 'media_project', id: ID };
  it('takes only a material word, a project id and a clamped time — never text', () => {
    expect(parseMediaClientEvent({ kind: 'assets_selected', detail: 'photos' })).toEqual({ kind: 'assets_selected', material: 'photos' });
    expect(parseMediaClientEvent({ kind: 'assets_selected', detail: 'IMG_0001.jpg' })).toHaveProperty('error');
    expect(parseMediaClientEvent({ kind: 'assets_selected', detail: 'photos', target: at })).toHaveProperty('error');
    expect(parseMediaClientEvent({ kind: 'preview_ready', target: at, elapsed: 1235 })).toEqual({ kind: 'preview_ready', projectId: ID, elapsedMs: 1235 });
    expect(parseMediaClientEvent({ kind: 'preview_ready', target: at, elapsed: 1234.6 })).toHaveProperty('error');
    expect(parseMediaClientEvent({ kind: 'preview_ready', target: at, elapsed: 9e12 })).toMatchObject({ elapsedMs: 3_600_000 });
    expect(parseMediaClientEvent({ kind: 'preview_ready', target: at, elapsed: -1 })).toHaveProperty('error');
    expect(parseMediaClientEvent({ kind: 'export_finished', target: at })).toHaveProperty('error');
    for (const kind of ['point_added', 'format_copied', 'publish_confirmed']) expect(parseMediaClientEvent({ kind, target: at, elapsed: 1 }), kind).toHaveProperty('error');
  });
});

describe('event kind lists', () => {
  it('every Media Lab kind is a known kind; the browser can send only the browser-side ones (and no longer media_rendered)', () => {
    const all = new Set<string>(ANALYTICS_EVENT_KINDS);
    for (const k of [...MEDIA_CLIENT_KINDS, ...RENDER_KINDS, ...CLIENT_CLASS_KINDS, 'media_project_created', 'asset_imported', 'template_applied', 'media_project_archived']) expect(all.has(k), k).toBe(true);
    for (const k of MEDIA_CLIENT_KINDS) expect(CLIENT_KINDS.has(k), k).toBe(true);
    for (const k of ['media_rendered', 'render_succeeded', 'render_requested', 'render_failed', 'media_project_created', 'asset_imported', 'template_applied', 'media_project_archived'] as const) expect(CLIENT_KINDS.has(k), k).toBe(false);
  });

  it('opening, preview and reopen are once a day per person and project; clicks and renders are not', () => {
    const once = new Set<string>(ANALYTICS_DAILY_ONCE_KINDS);
    for (const k of ['media_opened', 'preview_played', 'project_reopened']) expect(once.has(k), k).toBe(true);
    for (const k of ['media_entry_clicked', 'render_requested', 'render_succeeded', 'render_failed', 'media_project_created']) expect(once.has(k), k).toBe(false);
  });

  it('the funnel has the six PRD steps in order', () => {
    expect(MEDIA_STEPS).toEqual(['opened', 'created', 'imported', 'previewed', 'requested', 'succeeded']);
  });
});

describe('clientClass', () => {
  const cases: [string, string | null][] = [
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'desktop-chrome'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15', 'desktop-safari'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0', 'desktop-firefox'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'desktop-edge'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'phone-safari'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1', 'phone-chrome'],
    ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', 'phone-chrome'],
    ['Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36', 'phone-samsung'],
    ['Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'tablet-safari'],
    ['Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'tablet-chrome'],
    ['curl/8.4.0', 'desktop-other'],
    ['', null],
  ];
  it.each(cases)('%s → %s', (ua, want) => { expect(clientClass(ua)).toBe(want); });

  it('only ever gives one of the 18 coarse classes (the DB check list), never the version or system', () => {
    for (const [ua] of cases) { const c = clientClass(ua); if (c) expect(ANALYTICS_CLIENTS).toContain(c); }
    expect(ANALYTICS_CLIENTS).toHaveLength(18);
    expect(clientClass(null)).toBeNull(); expect(clientClass(undefined)).toBeNull();
  });
});

describe('renderFailCode', () => {
  it('uses the code the renderer put first, then words, then other — never the raw message', () => {
    expect(renderFailCode('UNSUPPORTED_CODEC: This browser can’t make videos.')).toBe('unsupported_codec');
    expect(renderFailCode('EXPIRED_ASSET: a file in this project is no longer available.')).toBe('expired_asset');
    expect(renderFailCode('This device ran out of memory while saving the file.')).toBe('render_oom');
    expect(renderFailCode('WebGL context lost')).toBe('gpu_unavailable');
    expect(renderFailCode('NOT_A_CODE: something')).toBe('other');
    expect(renderFailCode('my secret file name.png broke')).toBe('other');
    expect(renderFailCode(null)).toBe('other'); expect(renderFailCode('')).toBe('other');
  });
});

describe('seriesByOf', () => {
  it('days for a week, weeks for longer, or what was picked', () => {
    expect(seriesByOf(undefined, 7)).toBe('day'); expect(seriesByOf(undefined, 30)).toBe('week'); expect(seriesByOf(undefined, 90)).toBe('week');
    expect(seriesByOf('day', 90)).toBe('day'); expect(seriesByOf('week', 7)).toBe('week'); expect(seriesByOf('month', 7)).toBe('day');
  });
});
