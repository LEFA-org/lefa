// Ops › Media의 순수 규칙: 거르기 값 읽기 · 핸들 · 실패의 오류 코드 · 화면 설정에서 알려진 값만 고르기 (DB 없이)
import { describe, expect, it } from 'vitest';
import { handleOf, jobCode, jobFilters, opsSettings, projectFilters, uploadFilters } from '../src/lib/media-ops';
import { OPS_ERROR_CODES, OPS_JOB_STATES } from '../src/lib/media-ops-config';
import { MEDIA_ERROR_CODES } from '../src/lib/media-export/errors';

describe('Ops › Media filters', () => {
  it('reads known values from the address and drops the rest (defaults: jobs and uploads 30 days, projects all time)', () => {
    expect(jobFilters({ status: 'stuck', code: 'RENDER_OOM', kind: 'video', days: '7', q: '@Alex' })).toEqual({ state: 'stuck', code: 'RENDER_OOM', kind: 'video', days: '7', handle: 'alex', q: '@Alex' });
    expect(jobFilters({ status: 'queued', code: 'oops', kind: 'gif', days: '12' })).toEqual({ state: null, code: null, kind: null, days: '30', handle: null, q: '' });
    expect(projectFilters({ status: 'archived' })).toEqual({ status: 'archived', days: 'all', handle: null, q: '' });
    expect(projectFilters({ status: 'rendering' }).status).toBeNull();
    expect(uploadFilters({ status: 'cancelled', days: 'all' })).toMatchObject({ state: 'cancelled', days: 'all' });
    expect(uploadFilters({ status: 'uploaded' }).state).toBeNull();
  });

  it('a handle is lower-case letters, numbers, dot, dash and underscore — anything else finds nothing rather than everything', () => {
    expect(handleOf(' @Mira_B.lego ')).toBe('mira_b.lego');
    expect(handleOf('mira')).toBe('mira');
    for (const bad of ['', '@', 'a b', "x' or 1=1", '%', 'a'.repeat(41), null, 3]) expect(handleOf(bad)).toBeNull();
  });

  it('the status filter covers every stored job status plus stuck, and the error filter every Media Lab code plus UNKNOWN', () => {
    expect([...OPS_JOB_STATES].sort()).toEqual(['cancelled', 'failed', 'interrupted', 'ready', 'rendering', 'stuck']);
    expect(OPS_ERROR_CODES).toEqual([...MEDIA_ERROR_CODES, 'UNKNOWN']);
  });
});

describe('Ops › Media job facts', () => {
  it('only failed jobs have a code: the prefix the renderer adds, a known word, or UNKNOWN', () => {
    expect(jobCode('failed', 'RENDER_OOM: out of memory')).toBe('RENDER_OOM');
    expect(jobCode('failed', 'WebGL context lost')).toBe('GPU_UNAVAILABLE');
    expect(jobCode('failed', 'This device ran out of memory while saving the file.')).toBe('RENDER_OOM');
    expect(jobCode('failed', 'Something odd')).toBe('UNKNOWN');
    expect(jobCode('failed', null)).toBe('UNKNOWN');
    expect(jobCode('ready', 'RENDER_OOM: x')).toBeNull();
    expect(jobCode('cancelled', null)).toBeNull();
  });

  it('settings keep known switches and numbers only — no free text, no camera numbers', () => {
    const s = opsSettings({ background: 'studio_dark', text: { title: true, byline: false, position: 'top', body: 'my secret caption' }, speed: 'fast', clockwise: false, smaller: true,
      camera: { position: [1, 2, 3], target: [0, 0, 0], fov: 40 }, v2: { quality: '720p', fps: 30, frames: 300, seconds: 10, projectRevision: 4, frame: 12, note: 'secret' }, removed: true, caption: 'secret' });
    expect(s).toEqual({ background: 'studio_dark', title: true, byline: false, textPosition: 'top', speed: 'fast', clockwise: false, smaller: true, camera: true,
      quality: '720p', fps: 30, seconds: 10, frames: 300, projectRevision: 4, frame: 12, removed: true });
    expect(JSON.stringify(s)).not.toContain('secret');
    expect(opsSettings(null)).toMatchObject({ background: null, title: null, camera: false, quality: null, removed: false });
    expect(opsSettings({ background: 'x'.repeat(500) }).background).toHaveLength(40);
  });
});
