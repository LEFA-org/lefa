// 연출 공용 계약 (계획 3.1-3): 스냅샷 direction 필드 · heroAzimuth · setFrontYaw (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG } from '../src/lib/media-direction-config';
import {
  buildProjectFromTemplate, commit, createHistory, frontYawOf, heroAzimuth, migrateSnapshot, normalizeYaw, setFrontYaw, undo, validateSnapshot,
} from '../src/lib/media-scene';

const base = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, title: 'Gingerbread House' }).snapshot;
const codes = (x: unknown) => { const r = validateSnapshot(x); return r.ok ? [] : r.issues.filter((i) => i.severity === 'error').map((i) => i.path); };

describe('direction field', () => {
  it('is optional: snapshots without it validate and migrate unchanged', () => {
    const s = base();
    expect(s.direction).toBeUndefined();
    expect(migrateSnapshot(s)).toBe(s);
    expect(validateSnapshot(s).ok).toBe(true);
    // v1 스냅샷도 그대로 올라간다
    const v1 = { ...s, schemaVersion: 1 };
    const r = validateSnapshot(v1);
    expect(r.ok && r.snapshot.direction).toBeUndefined();
  });

  it('accepts a chosen or unset front and keeps it through migrate', () => {
    for (const frontYawDeg of [null, 0, -180, 180, 42.5]) {
      const s = { ...base(), direction: { frontYawDeg } };
      expect(migrateSnapshot(s)).toBe(s);
      const r = validateSnapshot(s);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.snapshot.direction).toEqual({ frontYawDeg });
    }
    const v1 = validateSnapshot({ ...base(), schemaVersion: 1, direction: { frontYawDeg: 90 } });
    expect(v1.ok && v1.snapshot.direction).toEqual({ frontYawDeg: 90 });
  });

  it('rejects bad values', () => {
    expect(codes({ ...base(), direction: { frontYawDeg: 181 } })).toContain('direction.frontYawDeg');
    expect(codes({ ...base(), direction: { frontYawDeg: '90' } })).toContain('direction.frontYawDeg');
    expect(codes({ ...base(), direction: { frontYawDeg: Number.NaN } })).toContain('direction.frontYawDeg');
    expect(codes({ ...base(), direction: null })).toContain('direction');
    expect(codes({ ...base(), direction: [] })).toContain('direction');
  });

  it('rejects out-of-range fill and push camera options and accepts them in range', () => {
    const s = base();
    const at = (o: object) => ({ ...s, scenes: s.scenes.map((sc, i) => (i ? sc : { ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, ...o } } })) });
    expect(codes(at({ fill: 0.8, push: 0.08 }))).toEqual([]);
    expect(codes(at({ fill: 1.2 }))).toContain('scenes[0].cameraTrack.options.fill');
    expect(codes(at({ push: -0.1 }))).toContain('scenes[0].cameraTrack.options.push');
  });
});

describe('heroAzimuth · setFrontYaw', () => {
  it('hero = front + offset, and no front means today’s start angle', () => {
    expect(DIRECTION_CONFIG.heroOffsetDeg).toBe(35);
    expect(heroAzimuth({})).toBe(35);
    expect(heroAzimuth({ direction: { frontYawDeg: null } })).toBe(35);
    expect(heroAzimuth({ direction: { frontYawDeg: 90 } })).toBe(125);
    expect(heroAzimuth({ direction: { frontYawDeg: -90 } })).toBe(-55);
  });

  it('normalizes into -180 < x ≤ 180', () => {
    expect(normalizeYaw(0)).toBe(0);
    expect(normalizeYaw(-0)).toBe(0);
    expect(normalizeYaw(180)).toBe(180);
    expect(normalizeYaw(-180)).toBe(180);
    expect(normalizeYaw(270)).toBe(-90);
    expect(normalizeYaw(-450)).toBe(-90);
    expect(normalizeYaw(12.345)).toBe(12.3);
  });

  it('sets, clears and undoes through history; same value returns the same snapshot', () => {
    const s = base();
    const r = setFrontYaw(s, 270);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.snapshot.direction).toEqual({ frontYawDeg: -90 });
    expect(frontYawOf(r.snapshot)).toBe(-90);
    expect(s.direction).toBeUndefined(); // 원본은 그대로
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    const same = setFrontYaw(r.snapshot, -90);
    expect(same.ok && same.snapshot).toBe(r.snapshot);
    expect(setFrontYaw(s, null).ok && (setFrontYaw(s, null) as { snapshot: unknown }).snapshot).toBe(s);
    const cleared = setFrontYaw(r.snapshot, null);
    expect(cleared.ok && cleared.snapshot.direction).toEqual({ frontYawDeg: null });
    expect(setFrontYaw(s, Number.NaN)).toEqual({ ok: false, reason: 'out-of-range' });
    expect(setFrontYaw(s, Infinity)).toEqual({ ok: false, reason: 'out-of-range' });
    const h = commit(createHistory(s), r.snapshot);
    expect(undo(h).present).toBe(s);
  });
});
