// 작업실 공개본 분리의 순수 규칙 (DB 없이): 덧씌우기 · 낡은 초안 버리기 · 좁히는 권한 즉시 · 칸별 CAS · "바뀐 것 N개"
import { describe, expect, it } from 'vitest';
import { flatten, narrower, overlay, planSave, toColumns, workChanges } from '../src/lib/work-draft-rules';

const row = (over: Record<string, unknown> = {}) => ({
  title: 'Elephant', description: 'old', category: 'Creatures', tags: ['a', 'b'], kind: 'showcase' as const, productionMethod: null, topics: [], designDiffNote: '', designReference: false, currentRevisionId: null,
  showcase: {}, permissions: { viewModel: 'followers' as const, viewParts: 'everyone' as const, sourceFile: 'not_shared' as const, allowDownloads: false, allowComments: true, allow3dComments: true, license: 'All rights reserved' },
  ...over,
});
const live = flatten(row());

describe('overlay', () => {
  it('uses the draft value while the public value is the one it started from', () => {
    const r = overlay(live, { title: 'New', tags: ['b', 'a'] }, { title: 'Elephant', tags: ['a', 'b'] });
    expect(r.values.title).toBe('New');
    expect(r.values.tags).toEqual(['b', 'a']);
    expect(r.changed).toEqual(['title', 'tags']);
  });
  it('drops a draft key when the public value moved on, and a key equal to the public value', () => {
    const r = overlay(live, { title: 'New', description: 'old' }, { title: 'Before Litor renamed it', description: 'x' });
    expect(r.values.title).toBe('Elephant');
    expect(r.changed).toEqual([]);
    expect(r.patch).toEqual({});
    expect(r.base).toEqual({});
  });
  it('treats unset display settings and permissions like their defaults', () => {
    expect(live['showcase.edges']).toBeNull();
    expect(live['permissions.allowBuilds']).toBe(true);
    expect(toColumns(row(), { 'showcase.speed': 'fast', title: 'T' })).toEqual({ title: 'T', showcase: { speed: 'fast' } });
    expect(toColumns(row({ showcase: { speed: 'fast' } }), { 'showcase.speed': null }).showcase).toEqual({});
  });
});

describe('narrower permissions', () => {
  it('knows which direction closes access', () => {
    expect(narrower('permissions.viewModel', 'everyone', 'followers')).toBe(true);
    expect(narrower('permissions.viewParts', 'followers', 'nobody')).toBe(true);
    expect(narrower('permissions.viewModel', 'followers', 'everyone')).toBe(false);
    expect(narrower('permissions.sourceFile', 'everyone', 'not_shared')).toBe(true);
    expect(narrower('permissions.allowDownloads', true, false)).toBe(true);
    expect(narrower('permissions.allowDownloads', false, true)).toBe(false);
    expect(narrower('permissions.license', 'CC BY 4.0', 'All rights reserved')).toBe(false);
    expect(narrower('title', 'b', 'a')).toBe(false);
  });
});

describe('planSave (per key compare and swap)', () => {
  const save = (patch: Record<string, unknown>, changes: Record<string, { from: unknown; to: unknown }>, staged = true) =>
    planSave(live, patch, Object.fromEntries(Object.keys(patch).map((k) => [k, live[k as keyof typeof live]])), changes, staged);

  it('keeps public text in the draft and records where it started', () => {
    expect(save({}, { title: { from: 'Elephant', to: 'Mammoth' } })).toEqual({ ok: true, live: {}, patch: { title: 'Mammoth' }, base: { title: 'Elephant' } });
  });
  it('writes a narrower permission at once and holds a wider one', () => {
    expect(save({}, { 'permissions.viewModel': { from: 'followers', to: 'nobody' }, 'permissions.allowDownloads': { from: false, to: true } }))
      .toEqual({ ok: true, live: { 'permissions.viewModel': 'nobody' }, patch: { 'permissions.allowDownloads': true }, base: { 'permissions.allowDownloads': false } });
    // 넓히려던 초안을 다시 좁히면 초안 키는 사라진다
    expect(save({ 'permissions.viewModel': 'everyone' }, { 'permissions.viewModel': { from: 'everyone', to: 'nobody' } }))
      .toEqual({ ok: true, live: { 'permissions.viewModel': 'nobody' }, patch: {}, base: {} });
  });
  it('removes a key that goes back to the public value', () => {
    expect(save({ title: 'Mammoth' }, { title: { from: 'Mammoth', to: 'Elephant' } })).toEqual({ ok: true, live: {}, patch: {}, base: {} });
  });
  it('accepts a resend, merges different fields, and writes nothing when any field conflicts', () => {
    expect(save({ title: 'Mammoth' }, { title: { from: 'Elephant', to: 'Mammoth' } })).toMatchObject({ ok: true, patch: { title: 'Mammoth' } });
    expect(save({ title: 'Mammoth' }, { description: { from: 'old', to: 'new' } })).toMatchObject({ ok: true, patch: { title: 'Mammoth', description: 'new' } });
    expect(save({ title: 'Mammoth' }, { title: { from: 'Elephant', to: 'Tusker' }, description: { from: 'old', to: 'new' } }))
      .toEqual({ ok: false, conflicts: [{ key: 'title', mine: 'Tusker', theirs: 'Mammoth' }] });
  });
  it('writes straight to the work when it is not published, folding what was left in the draft', () => {
    expect(save({ description: 'kept' }, { title: { from: 'Elephant', to: 'Mammoth' }, 'permissions.viewModel': { from: 'followers', to: 'everyone' } }, false))
      .toEqual({ ok: true, live: { title: 'Mammoth', description: 'kept', 'permissions.viewModel': 'everyone' }, patch: {}, base: {} });
  });
  it('never writes the current 3D version itself — that stays for setCurrentRevision', () => {
    expect(save({}, { currentRevisionId: { from: null, to: 'r2' } }, false)).toEqual({ ok: true, live: {}, patch: { currentRevisionId: 'r2' }, base: { currentRevisionId: null } });
  });
});

describe('workChanges', () => {
  const media = { cover: false, photos: false, pdf: false };
  it('counts text fields one by one and the groups once', () => {
    const list = workChanges({ changed: ['title', 'tags', 'permissions.viewModel', 'permissions.allowDownloads', 'showcase.edges', 'showcase.speed', 'currentRevisionId'], media: { cover: true, photos: true, pdf: true }, story: 'new' });
    expect(list.map((c) => c.kind)).toEqual(['text', 'text', 'cover', 'photos', 'pdf', 'story', 'version', 'display', 'permissions']);
    expect(list.filter((c) => c.kind === 'text').map((c) => c.key)).toEqual(['title', 'tags']);
    expect(list.find((c) => c.kind === 'story')).toMatchObject({ isNew: true });
    expect(workChanges({ changed: [], media, story: 'none' })).toEqual([]);
  });
});
