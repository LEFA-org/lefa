// 장면 속성 "Assembly sequence"의 컨트롤 목록 (apps/web/.../sequence-controls — 웹에는 테스트 러너가 없어 여기서 읽는다): 레지스트리에서만 만들고, 번역이 모두 있다
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { formatSetting, resetAllChange, sequenceControls, settingChange, targetKey, targetNumbers } from '../../web/src/components/media/editor/sequence-controls';
import { listSequences } from '../src/lib/media-scene/assembly-sequence';

describe('Assembly sequence controls', () => {
  it('every registered sequence gets exactly the controls its spec supports, in registry order', () => {
    for (const spec of listSequences()) {
      const keys = sequenceControls(spec).map((c) => c.key);
      for (const k of keys) expect(spec.supports).toContain(k);
      // 고를 값이 하나뿐인 선택(start)만 빠진다 — 나머지는 모두 나온다
      for (const k of spec.supports) if (!(k === 'start' && spec.startChoices.length <= 1)) expect(keys).toContain(k);
    }
  });
  it('ranges come from the spec, a scoped scene hides the target list, and a wide range is a number field', () => {
    const seq = listSequences().find((s) => s.kind === 'sequential')!;
    const speed = sequenceControls(seq).find((c) => c.key === 'speed')!;
    expect(speed).toMatchObject({ kind: 'range', min: seq.ranges.speed!.min, max: seq.ranges.speed!.max });
    expect(sequenceControls(seq).some((c) => c.key === 'targets')).toBe(true);
    expect(sequenceControls(seq, { scoped: true }).some((c) => c.key === 'targets')).toBe(false);
    expect(sequenceControls(seq).find((c) => c.key === 'concurrency')!.kind).toBe('number');
    expect(sequenceControls(seq).find((c) => c.key === 'rotation')!.kind).toBe('range');
  });
  it('direction choices follow the module: Sequential has seven, Exploded two', () => {
    const dir = (kind: string) => { const c = sequenceControls(listSequences().find((s) => s.kind === kind)!).find((x) => x.key === 'direction'); return c && c.kind === 'select' ? c.options.length : 0; };
    expect(dir('sequential')).toBe(7); expect(dir('exploded')).toBe(2);
  });
  it('changes clear a setting with undefined and reset-all names every key', () => {
    expect(settingChange('speed', undefined).settings).toHaveProperty('speed', undefined);
    expect(Object.keys(resetAllChange().settings).length).toBeGreaterThanOrEqual(12);
    expect(targetNumbers(['submodel:2', 'step:3', 'submodel:10'])).toEqual([2, 10]);
    expect(targetKey(4)).toBe('submodel:4');
    expect(formatSetting('speed', 1.5)).toBe('1.5×'); expect(formatSetting('stagger', 0.5)).toBe('50 %'); expect(formatSetting('rotation', 90)).toBe('90°');
  });
  it('every label the panel shows has Korean and Japanese', () => {
    const labels = new Set<string>();
    for (const spec of listSequences()) { labels.add(spec.label); labels.add(spec.description); for (const c of sequenceControls(spec)) { labels.add(c.label); if (c.kind === 'select') c.options.forEach((o) => labels.add(o.label)); } }
    for (const lang of ['ko', 'ja'] as const) for (const k of labels) expect(CATALOGS[lang][k], `${lang}: ${k}`).toBeTruthy();
  });
});
