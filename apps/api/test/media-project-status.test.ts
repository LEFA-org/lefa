// Media Lab v2 프로젝트 상태 (lib/media-project-status): 보이는 상태를 정하는 규칙 · 목록 거르기 · 개요에서 읽은 프로젝트로 사실 모으기,
// 그리고 W1D 화면 문구(i18n/{ko,ja}/media-w1d) · 오류 문구(media-export/errors)가 모두 번역돼 있는지
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { mediaW1d as koW1d } from '../../web/src/i18n/ko/media-w1d';
import { media as koMedia } from '../../web/src/i18n/ko/media';
import { mediaEditor as koEditor } from '../../web/src/i18n/ko/media-editor';
import { mediaW1d as jaW1d } from '../../web/src/i18n/ja/media-w1d';
import { MEDIA_ERROR_CODES, userMessage, type MessageContext } from '../src/lib/media-export';
import { NO_HEALTH, healthOf, isStateFilter, matchesFilter, projectState, type ProjectHealth } from '../src/lib/media-project-status';

const draft = { status: 'draft' as const, running: null };
const h = (o: Partial<ProjectHealth>): ProjectHealth => ({ ...NO_HEALTH, model: 'ready', ...o });

describe('project state', () => {
  it('a new project with a ready model and no export is a draft', () => {
    expect(projectState(draft, h({}))).toEqual({ key: 'draft' });
    expect(projectState(draft, NO_HEALTH)).toEqual({ key: 'draft' }); // 사진만 (모델 없음)
  });

  it('an export that is being made wins over everything, even archived', () => {
    expect(projectState({ status: 'archived', running: { progress: 40 } }, h({ model: 'failed' }))).toEqual({ key: 'rendering', progress: 40 });
  });

  it('archived stays archived whatever the files say', () => {
    expect(projectState({ status: 'archived', running: null }, h({ model: 'failed', lastExport: 'failed' }))).toEqual({ key: 'archived' });
  });

  it('needs attention when the model can’t be used or the last export failed, with the reason', () => {
    expect(projectState(draft, h({ model: 'failed' }))).toEqual({ key: 'attention', reason: 'model_failed' });
    expect(projectState(draft, h({ model: 'missing' }))).toEqual({ key: 'attention', reason: 'model_missing' });
    expect(projectState(draft, h({ lastExport: 'failed' }))).toEqual({ key: 'attention', reason: 'export_failed' });
    // 탭을 닫아 멈춘 것 · 취소한 것은 실패가 아니다
    expect(projectState(draft, h({ lastExport: 'interrupted' }))).toEqual({ key: 'draft' });
    expect(projectState(draft, h({ lastExport: 'cancelled' }))).toEqual({ key: 'draft' });
  });

  it('preparing while the model converts or a file is still pending', () => {
    expect(projectState(draft, h({ model: 'converting' }))).toEqual({ key: 'preparing' });
    expect(projectState(draft, h({ pendingFiles: 1, lastExport: 'ready' }))).toEqual({ key: 'preparing' });
  });

  it('exported once the last finished export is ready; a stored "ready" alone is not an export', () => {
    expect(projectState(draft, h({ lastExport: 'ready' }))).toEqual({ key: 'exported' });
    expect(projectState({ status: 'ready', running: null }, h({}))).toEqual({ key: 'draft' });
  });

  it('reads the facts from an opened project (latest finished export first, rendering ones skipped)', () => {
    const d = {
      model: { state: 'ready' } as never,
      assets: [{ status: 'ready' }, { status: 'pending' }, { status: 'failed' }] as never,
      exports: [{ status: 'rendering' }, { status: 'failed' }, { status: 'ready' }] as never,
    };
    expect(healthOf(d)).toEqual({ model: 'ready', pendingFiles: 1, lastExport: 'failed' });
    expect(healthOf({ model: null, assets: [], exports: [] })).toEqual(NO_HEALTH);
  });
});

describe('list filter', () => {
  const card = (status: 'draft' | 'archived', key: 'draft' | 'preparing' | 'attention' | 'exported' | 'rendering' | 'archived') =>
    ({ status, state: key === 'attention' ? { key, reason: 'export_failed' as const } : key === 'rendering' ? { key, progress: 1 } : { key } });
  it('no filter hides archived projects only', () => {
    expect(matchesFilter(card('draft', 'exported'), null)).toBe(true);
    expect(matchesFilter(card('archived', 'archived'), null)).toBe(false);
    expect(matchesFilter(card('archived', 'rendering'), null)).toBe(false); // 보관한 것을 만드는 중이어도 보관함에
  });
  it('archived shows only archived ones; the others never show archived ones', () => {
    expect(matchesFilter(card('archived', 'rendering'), 'archived')).toBe(true);
    expect(matchesFilter(card('draft', 'draft'), 'archived')).toBe(false);
    expect(matchesFilter(card('archived', 'archived'), 'draft')).toBe(false);
  });
  it('draft includes preparing; attention and exported match exactly', () => {
    expect(matchesFilter(card('draft', 'preparing'), 'draft')).toBe(true);
    expect(matchesFilter(card('draft', 'exported'), 'draft')).toBe(false);
    expect(matchesFilter(card('draft', 'attention'), 'attention')).toBe(true);
    expect(matchesFilter(card('draft', 'exported'), 'exported')).toBe(true);
  });
  it('only known filters are read from the address', () => {
    expect(['draft', 'attention', 'exported', 'archived'].every(isStateFilter)).toBe(true);
    expect([undefined, '', 'ready', 'DRAFT', 1].some(isStateFilter)).toBe(false);
  });
});

describe('W1D copy', () => {
  it('Korean and Japanese have the same keys, and none of them is already defined in another Media Lab file', () => {
    expect(Object.keys(jaW1d).sort()).toEqual(Object.keys(koW1d).sort());
    for (const k of Object.keys(koW1d)) { expect(koMedia[k], k).toBeUndefined(); expect(koEditor[k], k).toBeUndefined(); }
  });

  it('the merged catalogs carry the W1D lines (the append-only Object.assign ran)', () => {
    for (const [k, v] of Object.entries(koW1d)) expect(CATALOGS.ko[k]).toBe(v);
    for (const [k, v] of Object.entries(jaW1d)) expect(CATALOGS.ja[k]).toBe(v);
  });

  it('every placeholder in the English key is kept in the translations', () => {
    for (const [k, ko] of Object.entries(koW1d)) {
      const want = (k.match(/\{\w+\}/g) ?? []).sort();
      expect((ko.match(/\{\w+\}/g) ?? []).sort(), k).toEqual(want);
      expect((jaW1d[k]!.match(/\{\w+\}/g) ?? []).sort(), k).toEqual(want);
    }
  });

  it('Korean never falls back to a (으)로-style particle guess', () => {
    for (const v of Object.values(koW1d)) expect(v).not.toMatch(/\(으\)|\(이\)|\(을\)|\(를\)|\(은\)|\(는\)|\(과\)|\(와\)/);
  });

  it('every PRD error code (and the unknown fallback) has Korean and Japanese for each line it can show', () => {
    const ctxs: MessageContext[] = [{}, { name: 'castle.ldr' }, { frame: 412, frames: 600 }, { limit: 5 }, { kind: 'image' }, { limit: 5, kind: 'image' }, { maxMB: 40 }];
    const lines = new Set<string>();
    for (const code of [...MEDIA_ERROR_CODES, 'SOMETHING_NEW']) for (const c of ctxs) { const m = userMessage(code, c); [m.title, m.safe, m.help].forEach((s) => lines.add(s)); }
    const missing = [...lines].filter((s) => !CATALOGS.ko[s] || !CATALOGS.ja[s]);
    expect(missing).toEqual([]);
    expect(lines.size).toBeGreaterThan(30);
  });
});
