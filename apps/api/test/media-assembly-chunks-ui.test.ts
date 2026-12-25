// 조립 덩어리 나누기 화면의 순수 함수 (DB 없음): 색 · 각도 변환 · "고쳤는가" · 부품이 든 덩어리 · 번호표 부품 · 카메라. 화면 자체는 E2E(252)가 본다.
import { describe, expect, it } from 'vitest';
import { CHUNKS_UI_CONFIG as C, cameraFromAngles, chunkTint, ghostStates, groupIndexOfPart, labelPartOf, partGroupIndex, partTotal, foldIntoLast, sameAsRecommended, spreadBadges, viewAnglesOf, withoutEmpty } from '../src/lib/media-assembly-chunks-config';
import { mergeGroups, moveParts, recommendGroups, splitGroup, updateGroup } from '../src/lib/media-scene/assembly-sequence';
import { cube } from './media-seq-fixtures';

const g = (id: string, parts: string[], o: Record<string, unknown> = {}) => ({ id, parts, view: 'auto' as const, speed: 1 as const, ...o });

describe('chunk screen: tint and angles', () => {
  it('tints go round and are never undefined, also for negative or huge positions', () => {
    expect(chunkTint(0)).toBe(C.tints[0]); expect(chunkTint(C.tints.length)).toBe(C.tints[0]); expect(chunkTint(-1)).toBe(C.tints.at(-1)); expect(chunkTint(23)).toBe(C.tints[23 % C.tints.length]);
    expect(new Set(C.tints).size).toBe(C.tints.length);
  });
  it('the camera angles use the engine convention: 0 = front, 90 = right, elevation = looking down from above', () => {
    expect(viewAnglesOf({ position: [0, 0, 10], target: [0, 0, 0] })).toEqual({ yawDeg: 0, elevationDeg: 0 });
    expect(viewAnglesOf({ position: [10, 0, 0], target: [0, 0, 0] })).toEqual({ yawDeg: 90, elevationDeg: 0 });
    expect(Math.abs(viewAnglesOf({ position: [0, 0, -10], target: [0, 0, 0] })!.yawDeg)).toBe(180);
    expect(viewAnglesOf({ position: [-10, 0, 0], target: [0, 0, 0] })!.yawDeg).toBe(-90);
    const up = viewAnglesOf({ position: [0, 10, 10], target: [0, 0, 0] })!; expect(up.elevationDeg).toBe(45);
    expect(viewAnglesOf({ position: [1, 2, 3], target: [1, 2, 3] })).toBeNull();
  });
  it('cameraFromAngles is the inverse of viewAnglesOf and keeps the target, the distance and the field of view', () => {
    const cam = { position: [3, 4, 12] as const, target: [1, 2, 0] as const, fov: 40 };
    const a = viewAnglesOf(cam)!; const back = cameraFromAngles(cam, a.yawDeg, a.elevationDeg);
    expect(back.target).toEqual([1, 2, 0]); expect(back.fov).toBe(40);
    back.position.forEach((v, i) => expect(v).toBeCloseTo(cam.position[i]!, 0));
    const turned = cameraFromAngles(cam, 90, 10); expect(Math.hypot(...turned.position.map((v, i) => v - cam.target[i]!))).toBeCloseTo(Math.hypot(...cam.position.map((v, i) => v - cam.target[i]!)), 6);
    expect(viewAnglesOf(turned)).toEqual({ yawDeg: 90, elevationDeg: 10 });
    expect(Number.isFinite(cameraFromAngles(cam, 0, 90).position[1])).toBe(true);
  });
});

describe('chunk screen: edited or not', () => {
  const m = cube(); const rec = recommendGroups(m);
  it('the recommendation is the same as itself, also with other ids or names', () => {
    expect(sameAsRecommended(rec, rec)).toBe(true);
    expect(sameAsRecommended(rec.map((x, i) => ({ ...x, id: `x${i}`, name: 'Renamed' })), rec)).toBe(true);
  });
  it('merging, moving a part, an angle and a speed each make it different; undoing by hand makes it the same again', () => {
    expect(rec.length).toBeGreaterThan(1);
    expect(sameAsRecommended(mergeGroups(rec, [rec[0]!.id, rec[1]!.id]), rec)).toBe(false);
    expect(sameAsRecommended(moveParts(rec, [rec[0]!.parts[0]!], rec[1]!.id), rec)).toBe(false);
    expect(sameAsRecommended(updateGroup(rec, rec[0]!.id, { view: { yawDeg: 30, elevationDeg: 20 } }), rec)).toBe(false);
    expect(sameAsRecommended(updateGroup(rec, rec[0]!.id, { speed: 2 }), rec)).toBe(false);
    expect(sameAsRecommended(updateGroup(updateGroup(rec, rec[0]!.id, { speed: 2 }), rec[0]!.id, { speed: 1 }), rec)).toBe(true);
    const merged = mergeGroups(rec, [rec[0]!.id, rec[1]!.id]);
    expect(sameAsRecommended(splitGroup(merged, merged[0]!.id, rec[1]!.parts), rec)).toBe(true); // 합쳤다 같은 모양으로 나누면 같은 것
  });
  it('a different number of chunks is never the same', () => { expect(sameAsRecommended(rec.slice(1), rec)).toBe(false); expect(sameAsRecommended([], rec)).toBe(false); });
});

describe('chunk screen: parts and labels', () => {
  const groups = [g('a', ['p1', 'p2']), g('b', ['p3']), g('c', [])];
  it('finds the chunk of a part, and builds the colour table with the first chunk winning a repeated part', () => {
    expect(groupIndexOfPart(groups, 'p3')).toBe(1); expect(groupIndexOfPart(groups, 'zz')).toBe(-1);
    expect([...partGroupIndex([...groups, g('d', ['p1'])]).entries()]).toEqual([['p1', 0], ['p2', 0], ['p3', 1]]);
  });
  it('drops empty chunks and counts the parts', () => { expect(withoutEmpty(groups).map((x) => x.id)).toEqual(['a', 'b']); expect(partTotal(groups)).toBe(3); expect(partTotal([])).toBe(0); });
  it('the label sits on the part closest to the middle of the chunk (the first part when nothing has a position; null for an empty chunk)', () => {
    const pos: Record<string, [number, number, number]> = { a: [0, 0, 0], b: [10, 0, 0], c: [5, 0, 1] };
    expect(labelPartOf({ parts: ['a', 'b', 'c'] }, (id) => pos[id] ?? null)).toBe('c');
    expect(labelPartOf({ parts: ['x', 'y'] }, () => null)).toBe('x');
    expect(labelPartOf({ parts: [] }, () => null)).toBeNull();
  });
});

describe('chunk screen: number badges do not pile up', () => {
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  it('badges closer than the minimum are pushed apart, the chosen one stays put, and the input is not changed', () => {
    const pts = [{ x: 100, y: 100 }, { x: 104, y: 102 }, { x: 98, y: 96 }, { x: 300, y: 300 }];
    const copy = JSON.parse(JSON.stringify(pts)); const out = spreadBadges(pts, 22, 1);
    expect(pts).toEqual(copy); expect(out[1]).toEqual(pts[1]); expect(out[3]).toEqual(pts[3]);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(dist(out[i]!, out[j]!)).toBeGreaterThanOrEqual(21);
  });
  it('badges on exactly the same spot are scattered, far ones are left alone', () => {
    const out = spreadBadges([{ x: 50, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 50 }], 22);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(dist(out[i]!, out[j]!)).toBeGreaterThanOrEqual(21);
    const far = [{ x: 0, y: 0 }, { x: 100, y: 0 }]; expect(spreadBadges(far, 22)).toEqual(far); expect(spreadBadges([], 22)).toEqual([]);
  });
});

describe('chunk screen: stored chunks after the model changed', () => {
  const now = [g('a', ['p1', 'p2']), g('b', ['p3', 'p4', 'p5'])];
  it('parts that are in no chunk (new or never listed) show in the last chunk, like the engine builds them', () => {
    const out = foldIntoLast([g('a', ['p1']), g('b', ['p3'])], now)!;
    expect(out.map((x) => x.parts)).toEqual([['p1'], ['p3', 'p2', 'p4', 'p5']]);
  });
  it('parts the model no longer has are dropped, and a chunk left empty goes away', () => {
    const out = foldIntoLast([g('a', ['gone']), g('b', ['p1', 'p2', 'p3', 'p4', 'p5', 'old'])], now)!;
    expect(out.map((x) => x.id)).toEqual(['b']); expect(out[0]!.parts).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
  });
  it('a stored list that already matches the model is unchanged (nothing to tell the owner)', () => {
    const out = foldIntoLast(now, now)!; expect(sameAsRecommended(out, now)).toBe(true);
  });
  it('no stored chunks stays as it is', () => { expect(foldIntoLast(null, now)).toBeNull(); });
});

describe('chunk screen: the other chunks fade out when one is picked', () => {
  it('only the parts outside the picked chunk become see-through, in place and still visible', () => {
    const s = ghostStates(['a', 'b', 'c', 'd'], ['b', 'c']);
    expect(Object.keys(s).sort()).toEqual(['a', 'd']);
    for (const v of Object.values(s)) expect(v).toEqual({ offset: [0, 0, 0], rotation: [0, 0, 0, 1], visible: true, opacity: C.ghostOpacity });
  });
  it('it is see-through (not just dark): strictly between invisible and opaque, and the badges of the others stay readable', () => {
    expect(C.ghostOpacity > 0 && C.ghostOpacity < 0.5).toBe(true); expect(C.ghostBadgeOpacity > 0 && C.ghostBadgeOpacity < 1).toBe(true);
    expect(ghostStates(['a'], ['a'])).toEqual({}); expect(Object.keys(ghostStates(['a', 'b'], [], 0.3))).toEqual(['a', 'b']);
    expect(ghostStates(['a'], [], 0.3).a!.opacity).toBe(0.3);
  });
});
