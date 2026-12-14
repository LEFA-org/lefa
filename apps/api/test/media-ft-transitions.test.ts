// Fine-tune 슬라이스 D · 전환 (DB 없음): 새 효과는 옛 type 5개 안에 kind · dir로 저장된다 — 옛 코드가 열 수 있고, 새 코드는 kind로 그리며, 모르는 kind는 type으로 그린다
import { describe, expect, it } from 'vitest';
import { transitionMix } from '../src/lib/media-export';
import { TRANSITION_CONFIG } from '../src/lib/media-ft-transition-config';
import {
  KIND_TYPE, TRANSITION_KINDS, buildProjectFromTemplate, evaluate, isDirectional, makeTransition, transitionEquals, remapFps, sortedScenes, transitionChoiceOf, transitionDirOf, validateSnapshot,
  type ProjectSnapshot, type Transition,
} from '../src/lib/media-scene';

const M = '11111111-1111-4111-8111-111111111111';
const base = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: M, buildFirst: true }).snapshot;
const withTransition = (s: ProjectSnapshot, index: number, t: Transition | Record<string, unknown>): ProjectSnapshot => {
  const id = sortedScenes(s.scenes)[index]!.id;
  return { ...s, scenes: s.scenes.map((x) => (x.id === id ? { ...x, transition: t as Transition } : x)) };
};

describe('transition storage', () => {
  it('writes every new effect with a type the old validator knows', () => {
    for (const k of TRANSITION_KINDS) {
      const t = makeTransition(k, 10, 'up');
      expect(t.type).toBe(KIND_TYPE[k]); expect(t.kind).toBe(k);
      // an old tab ignores kind and dir: the same snapshot without them is still a valid project
      const { kind: _k, dir: _d, ...old } = t; void _k; void _d;
      expect(validateSnapshot(withTransition(base(), 1, old)).ok, k).toBe(true);
      expect(validateSnapshot(withTransition(base(), 1, t)).ok, k).toBe(true);
    }
  });

  it('rejects a kind or direction it does not know, and still rejects an unknown type (why type stays within the old five)', () => {
    expect(validateSnapshot(withTransition(base(), 1, { type: 'slide', durationFrames: 10, kind: 'sparkle' })).ok).toBe(false);
    expect(validateSnapshot(withTransition(base(), 1, { type: 'slide', durationFrames: 10, dir: 'sideways' })).ok).toBe(false);
    expect(validateSnapshot(withTransition(base(), 1, { type: 'wipe', durationFrames: 10 })).ok).toBe(false);
  });

  it('reads the effect name from kind, falls back to type for a kind it does not know, and defaults the side to the right', () => {
    expect(transitionChoiceOf({ type: 'slide', kind: 'push' })).toBe('push');
    expect(transitionChoiceOf({ type: 'slide' })).toBe('slide');
    expect(transitionChoiceOf({ type: 'fade', kind: 'sparkle' as never })).toBe('fade');
    expect(transitionDirOf({})).toBe('right'); expect(transitionDirOf({ dir: 'down' })).toBe('down'); expect(transitionDirOf({ dir: 'sideways' as never })).toBe('right');
    expect(['slide', 'wipe', 'push'].every((c) => isDirectional(c as never))).toBe(true);
    expect(isDirectional('fade')).toBe(false);
  });

  it('keeps kind and dir when the project fps changes, and the transition the old template wrote is unchanged', () => {
    const s = withTransition(base(), 1, { type: 'slide', kind: 'push', dir: 'left', durationFrames: 30 });
    const r = remapFps(s, 24).snapshot;
    expect(sortedScenes(r.scenes)[1]!.transition).toMatchObject({ type: 'slide', kind: 'push', dir: 'left' });
    expect(Object.keys(sortedScenes(base().scenes)[1]!.transition).sort()).toEqual(['durationFrames', 'type']);
  });

  it('lists only effects the preview and the export both draw', () => {
    for (const c of TRANSITION_CONFIG.choices) {
      const mid = transitionMix(makeTransition(c, 10, 'left'), 0.5);
      expect(Object.values(mid).every((v) => v === null || typeof v === 'number' || typeof v === 'object'), c).toBe(true);
    }
    expect(TRANSITION_CONFIG.choices).not.toContain('blur-whip'); // left out of the first round (Safari canvas filter)
  });
});

describe('transitionEquals', () => {
  it('compares the fields, not the key order, and reads a missing side as the right', () => {
    expect(transitionEquals({ type: 'slide', kind: 'push', durationFrames: 10, dir: 'up' }, { dir: 'up', durationFrames: 10, kind: 'push', type: 'slide' })).toBe(true);
    expect(transitionEquals({ type: 'slide', durationFrames: 10 }, { type: 'slide', durationFrames: 10, dir: 'right' })).toBe(true);
    expect(transitionEquals({ type: 'slide', durationFrames: 10 }, { type: 'slide', durationFrames: 10, dir: 'left' })).toBe(false);
    expect(transitionEquals({ type: 'slide', kind: 'wipe', durationFrames: 10 }, { type: 'slide', kind: 'push', durationFrames: 10 })).toBe(false);
    expect(transitionEquals({ type: 'fade', durationFrames: 10 }, { type: 'fade', durationFrames: 12 })).toBe(false);
  });
});

describe('transition in evaluate()', () => {
  it('carries kind and direction to the painters, and the same progress for the preview and the export', () => {
    const s = withTransition(base(), 1, { type: 'slide', kind: 'wipe', dir: 'up', durationFrames: 30 });
    const sc = sortedScenes(s.scenes)[1]!;
    const f = evaluate(s, sc.startFrame + 15)!;
    expect(f.transition).toMatchObject({ type: 'slide', kind: 'wipe', dir: 'up', progress: 0.5 });
    expect(f.transition!.from).not.toBeNull();
    // after the transition and in the first scene there is none
    expect(evaluate(s, sc.startFrame + 30)!.transition).toBeNull();
    expect(evaluate(s, 0)!.transition).toBeNull();
    // an old-shape transition reads as before: no kind, side defaults to the right
    const old = evaluate(withTransition(base(), 1, { type: 'slide', durationFrames: 30 }), sc.startFrame + 15)!.transition!;
    expect(old.kind).toBeUndefined(); expect(old.dir).toBe('right');
    expect(transitionMix(old, old.progress)).toMatchObject({ shiftX: 0.5, shiftY: 0, clip: null });
    expect(transitionMix(f.transition!, f.transition!.progress).clip).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
  });
});
