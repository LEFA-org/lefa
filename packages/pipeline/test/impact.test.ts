// 핀 영향의 규칙 — litor_pack diff.rs와 같은 비교, setCurrentRevision과 같은 사유 (DB 없이)
import { describe, expect, it } from 'vitest';
import type { PartsFile } from '@lefa/model-package';
import { diffInstances, pinOutcome, rebaseReason } from '../src';

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const previous: PartsFile = {
  parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3023', name: 'Plate 1 x 2' }],
  colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }],
  instances: ['1', '2', '3', '4', '5'].map((id) => ({ id, part: 0, color: 4, transform: I as PartsFile['instances'][number]['transform'] })),
};

describe('diffInstances', () => {
  it('sorts each part into what litor-pack would write in revision.json', () => {
    const turned = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const d = diffInstances(previous, [
      { id: '1', designation: '3001.DAT', color: 4, transform: I.map((x, i) => (i === 13 ? x + 0.009 : x)) },
      { id: '2', designation: '3001', color: 4, transform: turned },
      { id: '3', designation: '3001', color: 1, transform: I },
      { id: '4', designation: '3023', color: 1, transform: turned },
      { id: '6', designation: '3001', color: 4, transform: I },
    ]);
    expect(d).toEqual({ removed: ['5'], replaced: ['4'], moved: ['2'], recolored: ['3'] });
  });
});

describe('rebaseReason', () => {
  const present = new Set(['1', '2', '3', '4']);
  const diff = { removed: [], replaced: ['4'], moved: ['2'], recolored: ['2', '3'] };
  it('gives the first reason in the order setCurrentRevision uses, and none for a pin with no part', () => {
    expect(rebaseReason({ partId: 1n, otherPartId: null }, present, diff)).toBeNull();
    expect(rebaseReason({ partId: 2n, otherPartId: null }, present, diff)).toBe('moved');
    expect(rebaseReason({ partId: 3n, otherPartId: null }, present, diff)).toBe('recolored');
    expect(rebaseReason({ partId: 1n, otherPartId: 4n }, present, diff)).toBe('replaced');
    expect(rebaseReason({ partId: 1n, otherPartId: 9n }, present, diff)).toBe('removed');
    expect(rebaseReason({ partId: null, otherPartId: null }, present, diff)).toBeNull();
  });
  it('names the outcome Litor shows', () => {
    expect(['carried', 'moved', 'recolored', 'replaced', 'removed', 'no_stable_id'].map((r) => pinOutcome(r as never))).toEqual(['stay', 'move', 'move', 'move', 'orphaned', 'orphaned']);
  });
});
