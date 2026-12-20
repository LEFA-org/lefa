// Build Story의 기본 모습(classic)은 Diorama Variant를 더하기 전과 한 비트도 달라지면 안 된다 (저장된 프로젝트 · 기본 화면 보호).
// test/fixtures/story-classic-golden.json은 Variant를 더하기 전 코드(158589a1)가 만든 스냅샷의 sha256이다. 일부러 연출을 바꿀 때만 WRITE_GOLDEN=1로 다시 쓴다.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildProjectFromTemplate, modelInfoOf, withSilhouette, applyTemplate, type MediaAspect, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot, type Vec3 } from '../src/lib/media-scene';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';

const GOLDEN = new URL('./fixtures/story-classic-golden.json', import.meta.url);
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
function layered(o: { size?: Vec3; layers?: number; perLayer?: number; submodels?: number; steps?: boolean } = {}): ModelInfo {
  const [sx, sy, sz] = o.size ?? [310, 210, 240]; const L = o.layers ?? 12; const n = o.perLayer ?? 14; const subs = o.submodels ?? 3; const list: ModelInstanceInfo[] = [];
  for (let l = 0; l < L; l++) {
    const shrink = 1 - 0.5 * (l / Math.max(1, L - 1)); const g = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) {
      list.push({ id: String(list.length), submodel: 1 + Math.min(subs - 1, Math.floor((l * subs) / L)), color: 71, ...(o.steps === false ? {} : { step: l + 1 }),
        transform: at(((i % g) / Math.max(1, g - 1) - 0.5) * sx * 0.9 * shrink, (l / Math.max(1, L - 1)) * sy * 0.95, (Math.floor(i / g) / Math.max(1, g - 1) - 0.5) * sz * 0.9 * shrink) });
    }
  }
  return modelInfoOf(withSilhouette({ min: [-sx / 2, 0, -sz / 2], max: [sx / 2, sy, sz / 2] }, list), list, { submodels: Array.from({ length: subs }, (_, i) => ({ id: i + 1, name: `sub ${i + 1}` })) });
}
const sha = (s: ProjectSnapshot) => createHash('sha256').update(JSON.stringify(s)).digest('hex');
const make = (model: ModelInfo | null, o: { aspect?: MediaAspect; story?: { stepLabel?: boolean; fadePrevious?: boolean; pause?: boolean }; feel?: string; variant?: string } = {}) =>
  buildProjectFromTemplate('build-story', { aspect: o.aspect ?? '9:16', fps: 30, hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: model?.instances.length ?? 0, hasBuildSteps: true,
    ...(model ? { model } : {}), ...(o.story ? { story: o.story } : {}), ...(o.feel ? { feel: o.feel } : {}), ...(o.variant !== undefined ? { variant: o.variant } : {}) }).snapshot;

const HOUSE = layered(); const MANY = layered({ layers: 90, perLayer: 6 }); const HUGE = layered({ layers: 600, perLayer: 3, size: [400, 400, 400] }); const ONE = layered({ submodels: 1 });
const all = { stepLabel: true, fadePrevious: true, pause: true };
const CASES: Record<string, () => ProjectSnapshot> = {
  house916: () => make(HOUSE), house169: () => make(HOUSE, { aspect: '16:9' }), house45: () => make(HOUSE, { aspect: '4:5' }), house11: () => make(HOUSE, { aspect: '1:1' }),
  houseAll: () => make(HOUSE, { story: all }), houseCalm: () => make(HOUSE, { feel: 'calm' }), houseBold: () => make(HOUSE, { feel: 'bold', story: { pause: true } }),
  many: () => make(MANY), manyAll: () => make(MANY, { story: all }), huge: () => make(HUGE, { story: all }), oneSub: () => make(ONE, { story: { pause: true } }),
  noModel: () => make(null),
  // 어떤 값이 와도 기본 모습 (저장값이 없거나 다른 템플릿의 Variant 이름)
  houseVariantClassic: () => make(HOUSE, { variant: 'classic' }), houseVariantRain: () => make(HOUSE, { variant: 'rain' }), houseVariantJunk: () => make(HOUSE, { variant: 'nope' }),
  // 다른 템플릿에서 바꿔 오기
  fromBuild: () => previewTemplateSwitchStyled(make(HOUSE).templateSlug === 'build-story' ? buildProjectFromTemplate('satisfying-build-v2', { aspect: '9:16', fps: 30, hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', hasBuildSteps: true, model: HOUSE }).snapshot : make(HOUSE), 'build-story', { model: HOUSE, hasBuildSteps: true }).snapshot,
  reapply: () => applyTemplate(make(HOUSE, { story: all }), 'build-story', 'keep-content', { model: HOUSE, hasBuildSteps: true }).snapshot,
};

describe('Build Story classic: byte-identical to before the Diorama variant', () => {
  const now = Object.fromEntries(Object.entries(CASES).map(([k, f]) => [k, sha(f())]));
  if (process.env.WRITE_GOLDEN) writeFileSync(GOLDEN, `${JSON.stringify(now, null, 2)}\n`);
  const golden: Record<string, string> = existsSync(GOLDEN) ? JSON.parse(readFileSync(GOLDEN, 'utf8')) : {};
  it('has a golden for every case', () => { expect(Object.keys(golden).sort()).toEqual(Object.keys(CASES).sort()); });
  for (const k of Object.keys(CASES)) it(`${k} matches the golden`, () => { expect(now[k]).toBe(golden[k]); });
});
