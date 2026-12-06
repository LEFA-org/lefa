// Media Lab 렌더 작업 상태 기계 (PRD 4.3 · IA 4.6 · MLS06a ~ d) — 서버 media_jobs 상태는 그대로
import { describe, expect, it } from 'vitest';
import { MEDIA_JOB_STATUSES } from '@lefa/db';
import {
  canCancel, canRetry, exportIdempotencyKey, fillCopy, fromDbJob, initialJobState, jobHeadline, jobSteps, keepTabOpen, nextJobState,
  phaseOfRunStage, toDbStatus, JOB_PHASES, type JobEvent, type JobState,
} from '../src/lib/media-export';

const run = (events: JobEvent[], s: JobState = initialJobState({ frames: 600 })) => events.reduce(nextJobState, s);

describe('render job state', () => {
  it('happy path: queued → loading → rendering → encoding → succeeded, progress only goes up', () => {
    let s = initialJobState({ frames: 600 });
    const seen = [s.phase]; const pct = [s.progress];
    for (const e of [{ type: 'start' }, { type: 'loaded' }, { type: 'frame', frame: 240 }, { type: 'frame', frame: 600 }, { type: 'encode', progress: 0.7 }, { type: 'succeed' }] as JobEvent[]) {
      s = nextJobState(s, e); seen.push(s.phase); pct.push(s.progress);
    }
    expect(seen).toEqual(['queued', 'loading', 'rendering', 'rendering', 'rendering', 'encoding', 'succeeded']);
    expect(pct).toEqual([0, 5, 10, 42, 90, 97, 100]);
    expect(s.failure).toBeNull();
  });

  it('progress never shows 100 before the end, and late frame reports do not go back', () => {
    let s = run([{ type: 'start' }, { type: 'loaded' }, { type: 'frame', frame: 300 }, { type: 'frame', frame: 120 }]);
    expect(s.frame).toBe(300);
    s = nextJobState(s, { type: 'frame', frame: 10_000 });
    expect(s.frame).toBe(600);
    s = nextJobState(s, { type: 'encode', progress: 5 });
    expect(s.progress).toBe(99);
    expect(nextJobState(s, { type: 'encode', progress: 0.2 }).encode).toBe(1);
  });

  it('cancel works in every active phase, including while encoding', () => {
    for (const pre of [[], [{ type: 'start' }], [{ type: 'start' }, { type: 'loaded' }, { type: 'frame', frame: 10 }], [{ type: 'start' }, { type: 'loaded' }, { type: 'encode', progress: 0.5 }]] as JobEvent[][]) {
      const s = run(pre);
      expect(canCancel(s)).toBe(true);
      expect(nextJobState(s, { type: 'cancel' }).phase).toBe('canceled');
    }
    const c = run([{ type: 'start' }, { type: 'loaded' }, { type: 'frame', frame: 600 }, { type: 'encode', progress: 0.4 }, { type: 'cancel' }]);
    expect(c.phase).toBe('canceled');
    expect(keepTabOpen(c)).toBe(false);
    // 인코더가 늦게 끝나도 취소는 그대로
    expect(nextJobState(c, { type: 'succeed' })).toBe(c);
    expect(jobSteps(c, 'mp4').map((x) => x.status)).toEqual(['done', 'done', 'done', 'canceled', 'todo']);
  });

  it('terminal states ignore everything but retry; retry starts over with a new attempt', () => {
    const f = run([{ type: 'start' }, { type: 'loaded' }, { type: 'frame', frame: 412 }, { type: 'fail', code: 'RENDER_OOM' }]);
    expect(f).toMatchObject({ phase: 'failed', failure: { code: 'RENDER_OOM', frame: 412, interrupted: false } });
    for (const e of [{ type: 'start' }, { type: 'frame', frame: 500 }, { type: 'encode' }, { type: 'succeed' }, { type: 'cancel' }, { type: 'fail' }] as JobEvent[]) expect(nextJobState(f, e)).toBe(f);
    expect(canRetry(f)).toBe(true);
    const r = nextJobState(f, { type: 'retry' });
    expect(r).toMatchObject({ phase: 'queued', attempt: 2, frame: 0, progress: 0, failure: null, frames: 600 });
    const done = run([{ type: 'start' }, { type: 'loaded' }, { type: 'succeed' }]);
    expect(canRetry(done)).toBe(false);
    expect(nextJobState(done, { type: 'retry' })).toBe(done);
    expect(canRetry(run([{ type: 'cancel' }]))).toBe(true);
  });

  it('invalid jumps are ignored (no encoding before start, no succeed from queued)', () => {
    const q = initialJobState();
    expect(nextJobState(q, { type: 'encode' })).toBe(q);
    expect(nextJobState(q, { type: 'succeed' })).toBe(q);
    expect(nextJobState(q, { type: 'loaded' })).toBe(q);
    expect(nextJobState(q, { type: 'retry' })).toBe(q);
  });

  it('keep this tab open only for local renders that are still going', () => {
    expect(keepTabOpen(run([{ type: 'start' }]))).toBe(true);
    expect(keepTabOpen(run([{ type: 'start' }], initialJobState({ local: false })))).toBe(false);
    expect(keepTabOpen(run([{ type: 'start' }, { type: 'loaded' }, { type: 'succeed' }]))).toBe(false);
  });

  it('progress steps and headlines follow the design (MLS06a · b)', () => {
    const s = run([{ type: 'start' }, { type: 'loaded' }, { type: 'frame', frame: 240 }]);
    const steps = jobSteps(s, 'mp4');
    expect(steps.map((x) => [fillCopy(x.label, x.params), x.status])).toEqual([['Waiting in line', 'done'], ['Loading the 3D model', 'done'], ['Rendering frames', 'active'], ['Encoding the MP4', 'todo'], ['Ready to download', 'todo']]);
    expect(fillCopy(steps[2]!.detail!, steps[2]!.params)).toBe('240 of 600');
    expect(jobHeadline(s)).toBe('Making your video');
    const enc = nextJobState(nextJobState(s, { type: 'frame', frame: 600 }), { type: 'encode', progress: 0.7 });
    expect(jobHeadline(enc)).toBe('Almost done');
    expect(enc.progress).toBe(97);
    expect(fillCopy(jobSteps(enc, 'webm')[3]!.detail!, jobSteps(enc, 'webm')[3]!.params)).toBe('70%');
    expect(fillCopy(jobSteps(enc, 'webm')[3]!.label, jobSteps(enc, 'webm')[3]!.params)).toBe('Encoding the WebM');
    expect(jobSteps(s, 'png').map((x) => x.id)).toEqual(['queued', 'loading', 'rendering', 'ready']);
    const failed = nextJobState(s, { type: 'fail', code: 'RENDER_OOM' });
    expect(jobSteps(failed, 'mp4').map((x) => x.status)).toEqual(['done', 'done', 'failed', 'todo', 'todo']);
  });
});

describe('media_jobs mapping (statuses unchanged)', () => {
  it('maps every phase to a real media_jobs status', () => {
    for (const p of JOB_PHASES) expect(MEDIA_JOB_STATUSES).toContain(toDbStatus(p));
    expect(JOB_PHASES.map(toDbStatus)).toEqual(['rendering', 'rendering', 'rendering', 'rendering', 'ready', 'failed', 'cancelled']);
  });

  it('reads every media_jobs status back', () => {
    const phases = MEDIA_JOB_STATUSES.map((status) => fromDbJob({ status, progress: 50 }, { frames: 600 }).phase);
    expect(phases).toEqual(['rendering', 'succeeded', 'failed', 'canceled', 'failed']);
    expect(fromDbJob({ status: 'interrupted', progress: 40 }).failure).toEqual({ code: null, frame: null, interrupted: true });
    expect(jobHeadline(fromDbJob({ status: 'interrupted', progress: 40 }))).toBe('This one stopped');
    expect(fromDbJob({ status: 'failed', progress: 60, error: 'This device ran out of memory while saving the file.' }).failure?.code).toBe('RENDER_OOM');
    // rendering의 세부 단계는 runner의 퍼센트(불러오기 5 · 프레임 10 ~ 95 · 인코딩 95)로 어림
    expect(fromDbJob({ status: 'rendering', progress: 5 }).phase).toBe('loading');
    expect(fromDbJob({ status: 'rendering', progress: 95 }).phase).toBe('encoding');
    expect(fromDbJob({ status: 'rendering', progress: 52 }, { frames: 600 })).toMatchObject({ phase: 'rendering', frame: 296 });
    expect(fromDbJob({ status: 'ready', progress: 100 }).progress).toBe(100);
  });

  it('round trip: phase → status → phase keeps terminal phases', () => {
    for (const p of ['succeeded', 'failed', 'canceled'] as const) expect(fromDbJob({ status: toDbStatus(p), progress: 100 }).phase).toBe(p);
  });

  it('reads the web runner stages', () => {
    expect((['loading', 'frames', 'encoding', 'ready', 'failed', 'cancelled'] as const).map(phaseOfRunStage)).toEqual(['loading', 'rendering', 'encoding', 'succeeded', 'failed', 'canceled']);
  });
});

describe('idempotency key', () => {
  const k = { projectId: 'p1', revision: 14, settings: { aspect: '9:16', quality: '1080p', fps: 30 }, attempt: 1 };
  it('same click → same key regardless of key order; retry or other settings → new key', () => {
    const a = exportIdempotencyKey(k);
    expect(a).toMatch(/^[\w.-]{8,200}$/); // lib/idempotency.ts가 받는 모양
    expect(exportIdempotencyKey({ ...k, settings: { fps: 30, quality: '1080p', aspect: '9:16' } })).toBe(a);
    expect(exportIdempotencyKey({ ...k, attempt: 2 })).not.toBe(a);
    expect(exportIdempotencyKey({ ...k, revision: 15 })).not.toBe(a);
    expect(exportIdempotencyKey({ ...k, settings: { ...k.settings, quality: '720p' } })).not.toBe(a);
    expect(exportIdempotencyKey({ ...k, projectId: 'p2' })).not.toBe(a);
  });
  it('retry from the state machine bumps the attempt used in the key', () => {
    const f = run([{ type: 'start' }, { type: 'fail', code: 'GPU_UNAVAILABLE' }]);
    const r = nextJobState(f, { type: 'retry' });
    expect(exportIdempotencyKey({ ...k, attempt: r.attempt })).not.toBe(exportIdempotencyKey({ ...k, attempt: f.attempt }));
  });
});
