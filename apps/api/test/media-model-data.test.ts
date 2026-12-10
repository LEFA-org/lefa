// 모델 정보만 읽기 (web lib/media/model loadModelData — 모델 장면이 없는 프로젝트의 템플릿 바꾸기): 뷰어로 불러온 것(loadModel)과 같은 상자 · 윤곽(bounds.hull) ·
// 부품 · 추가 정보를 돌려줘야 한다 — 다르면 모델을 불러오기 전과 뒤의 구도(카메라 맞춤 · 점검)가 달라진다. 뷰어는 가짜, 파일은 fetch 가짜로 준다. 브라우저 · DB 없음
import { afterAll, describe, expect, it, vi } from 'vitest';
import { buildProjectFromTemplate, evaluate, modelInfoOf } from '../src/lib/media-scene';
import { withSilhouette } from '../src/lib/media-scene/camera';
import { gridModel } from './media-scene-fixture';

vi.mock('../../../packages/viewer/src/index.ts', () => ({ // = @lefa/viewer (web이 부르는 그 파일)
  ModelViewer: class {
    renderer = {}; controls = {}; camera = {};
    async load() { /* GLB 없음 */ }
    setHome() {} resetCamera() {} dispose() {}
    getCamera() { return { position: [0, 0, 100], target: [0, 0, 0], fov: 35 }; }
  },
}));

// 한쪽 귀퉁이가 빈 모델 (윤곽이 상자보다 작다 — hull이 실제로 생긴다)
const grid = gridModel({ steps: true });
const instances = grid.instances.filter((i) => !(i.transform![12]! > 0 && i.transform![14]! > 0)).map((i, n) => ({ ...i, color: n % 3, part: 0 }));
const files: Record<string, unknown> = {
  'manifest.json': { files: [{ path: 'analysis.json' }], model: { bounds: grid.bounds }, counts: { instances: instances.length } },
  'parts.json': { instances, colors: [{ code: 0, name: 'Black', rgb: '#05131D' }], parts: [{ designation: '3001', name: 'Brick 2 x 4' }], submodels: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] },
  'analysis.json': { visibility: { instances: Object.fromEntries(instances.map((i) => [i.id, 0.5])) } },
};
vi.stubGlobal('fetch', async (url: string) => {
  const f = String(url).split('/').pop()!;
  return { ok: f in files, status: f in files ? 200 : 404, json: async () => files[f] } as Response;
});
afterAll(() => { vi.unstubAllGlobals(); });

const M = await import('../../web/src/lib/media/model');
const REV = '00000000-0000-4000-8000-000000000002';

describe('model info without the viewer (loadModelData) matches the loaded model (loadModel)', () => {
  it('same bounds with the silhouette hull, same parts and extras', async () => {
    const data = await M.loadModelData(REV);
    const loaded = await M.loadModel({} as HTMLElement, REV);
    expect(data.bounds.hull?.length).toBeGreaterThan(3);
    expect(data.bounds).toEqual(loaded.bounds);
    expect(data.bounds).toEqual(withSilhouette(grid.bounds, instances));
    expect(data.instances).toEqual(loaded.instances);
    expect(data.extras).toEqual(loaded.extras);
    expect(modelInfoOf(data.bounds, data.instances, data.extras)).toEqual(modelInfoOf(loaded.bounds, loaded.instances, loaded.extras));
  });
  it('the first frame is framed the same from either one (the hull is in the camera cache key too) — and not like the bare box', async () => {
    const data = await M.loadModelData(REV); const loaded = await M.loadModel({} as HTMLElement, REV);
    for (const slug of ['cinematic-reveal', 'hero-reveal', 'assembly-preview'] as const) for (const aspect of ['9:16', '16:9'] as const) {
      const s = buildProjectFromTemplate(slug, { aspect, hasModel: true, modelAssetId: 'model', title: 'Cabin', hasBuildSteps: true, model: modelInfoOf(data.bounds, data.instances, data.extras) }).snapshot;
      const cam = (b: typeof data.bounds) => evaluate(s, 0, { models: { model: modelInfoOf(b, data.instances, data.extras) } })?.camera;
      expect(cam(data.bounds), `${slug} ${aspect}`).toEqual(cam(loaded.bounds));
      expect(cam(data.bounds), `${slug} ${aspect} (bare box)`).not.toEqual(cam({ min: grid.bounds.min, max: grid.bounds.max }));
    }
  });
});
