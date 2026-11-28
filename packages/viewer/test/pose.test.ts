import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { RigFile } from '@lefa/model-package';
import { clampAngles, segmentMatrices } from '../src/pose';

// 0 ─(hinge at x=10, about y)─ 1 ─(hinge at x=20, about y)─ 2
const rig: RigFile = {
  root: 0,
  segments: [{ id: 0, instances: ['1'] }, { id: 1, instances: ['2'] }, { id: 2, instances: ['3'] }],
  joints: [
    { key: '1:2', a: '1', b: '2', kind: 'hinge', parent: 0, child: 1, pivot: [10, 0, 0], axes: [[0, 1, 0], [1, 0, 0], [0, 0, 1]], limits: [[-1, 1], [0, 0], [0, 0]] },
    { key: '2:3', a: '2', b: '3', kind: 'hinge', parent: 1, child: 2, pivot: [20, 0, 0], axes: [[0, 1, 0], [1, 0, 0], [0, 0, 1]], limits: [[-2, 2], [0, 0], [0, 0]] },
  ],
};
const at = (m: ReturnType<typeof segmentMatrices>, seg: number, p: [number, number, number]) => new Vector3(...p).applyMatrix4(m.get(seg)!).toArray().map((v) => Math.round(v * 1000) / 1000);

describe('segmentMatrices', () => {
  it('leaves the rest pose alone', () => {
    const m = segmentMatrices(rig, {});
    expect(at(m, 2, [30, 0, 0])).toEqual([30, 0, 0]);
  });
  it('turns a child about its pivot, and carries grandchildren with it', () => {
    const m = segmentMatrices(rig, { '1:2': [Math.PI / 2, 0, 0] });
    expect(at(m, 0, [30, 0, 0])).toEqual([30, 0, 0]);
    expect(at(m, 1, [20, 0, 0])).toEqual([10, 0, -10]); // 피벗(10,0,0)에서 y축으로 90°
    expect(at(m, 2, [30, 0, 0])).toEqual([10, 0, -20]);
  });
  it('composes a child turn on top of the parent turn', () => {
    const m = segmentMatrices(rig, { '1:2': [Math.PI / 2, 0, 0], '2:3': [-Math.PI / 2, 0, 0] });
    expect(at(m, 2, [30, 0, 0])).toEqual([20, 0, -10]);
  });
});

describe('clampAngles', () => {
  it('clamps to the joint limits and drops unknown joints', () => {
    expect(clampAngles(rig, { '1:2': [3, 1, 0], '9:9': [1, 1, 1] })).toEqual({ '1:2': [1, 0, 0] });
  });
});
