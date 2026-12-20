// 조립 접근 경로의 부품 상자를 웹이 model.glb에서 읽는 길 (web lib/media/model readPartBoxes): 앞부분 스트림만 읽고 끊는다 · loadModelData와 loadModel이 같은 상자를 준다 ·
// GLB가 없거나 읽히지 않으면 상자 없이(예전 방향) 그대로. 뷰어는 가짜, 파일은 fetch 가짜 (브라우저 · DB 없음)
import { afterAll, describe, expect, it, vi } from 'vitest';
import { modelInfoOf, worldBoxesOf } from '../src/lib/media-scene';

vi.mock('../../../packages/viewer/src/index.ts', () => ({ // = @lefa/viewer
  ModelViewer: class {
    renderer = {}; controls = {}; camera = {};
    async load() { /* GLB 없음 */ }
    setHome() {} resetCamera() {} dispose() {}
    getCamera() { return { position: [0, 0, 100], target: [0, 0, 0], fov: 35 }; }
  },
}));

const glbBytes = (junk: number) => {
  const doc = { meshes: [{ extras: { part: 0 }, primitives: [{ attributes: { POSITION: 0 } }] }, { extras: { part: 1 }, primitives: [{ attributes: { POSITION: 1 } }] }],
    accessors: [{ min: [-8, 0, -4], max: [8, 11.2, 4] }, { min: [-4, 0, -4], max: [4, 4.8, 4] }] };
  const json = new TextEncoder().encode(JSON.stringify(doc)); const pad = (4 - (json.length % 4)) % 4;
  const out = new Uint8Array(20 + json.length + pad + junk); const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true); v.setUint32(12, json.length + pad, true); v.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20); out.fill(0x20, 20 + json.length, 20 + json.length + pad);
  return out;
};
const instances = [{ id: 'a', part: 0, color: 0, step: 1, submodel: 0, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, { id: 'b', part: 1, color: 0, step: 2, submodel: 0, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 11.2, 0, 1] }];
const json: Record<string, unknown> = {
  'manifest.json': { files: [{ path: 'model.glb' }], model: { bounds: { min: [-8, 0, -4], max: [8, 16, 4] } }, counts: { instances: 2, unique_parts: 2 } },
  'parts.json': { instances, colors: [{ code: 0, name: 'Black', rgb: '#05131D' }], parts: [{ designation: '3001', name: 'Brick 2 x 1' }, { designation: '3024', name: 'Plate 1 x 1' }], submodels: [{ id: 0, name: 'm' }] },
};
let glb: 'ok' | 'missing' | 'garbage' = 'ok'; const read = { bytes: 0, cancelled: false };
vi.stubGlobal('fetch', async (url: string) => {
  const f = String(url).split('/').pop()!;
  if (f === 'model.glb') {
    if (glb === 'missing') return { ok: false, status: 404 } as Response;
    const bytes = glb === 'garbage' ? new TextEncoder().encode('<html>not a glb</html>'.repeat(5)) : glbBytes(4000);
    let at = 0;
    // 7바이트씩 — 청크 경계가 머리 · JSON 한가운데를 가로지른다
    const body = new ReadableStream<Uint8Array>({ pull(c) { if (at >= bytes.length) { c.close(); return; } const n = bytes.subarray(at, at + 7); at += 7; read.bytes = at; c.enqueue(n); }, cancel() { read.cancelled = true; } });
    return { ok: true, status: 200, body } as unknown as Response;
  }
  return { ok: f in json, status: f in json ? 200 : 404, json: async () => json[f] } as Response;
});
afterAll(() => { vi.unstubAllGlobals(); });

const M = await import('../../web/src/lib/media/model');
const REV = '00000000-0000-4000-8000-000000000003';

describe('part boxes from model.glb (web)', () => {
  it('loadModelData and loadModel both carry the boxes, so every preview / export / thumbnail evaluates the same frames', async () => {
    glb = 'ok'; read.bytes = 0; read.cancelled = false;
    const data = await M.loadModelData(REV);
    expect(data.extras.parts![0]!.box).toEqual([-8, 0, -4, 8, 11.2, 4]); expect(data.extras.parts![1]!.box).toEqual([-4, 0, -4, 4, 4.8, 4]);
    expect(data.extras.parts![0]!.name).toBe('Brick 2 x 1'); // 나머지 정보는 그대로
    const loaded = await M.loadModel({} as HTMLElement, REV);
    expect(loaded.extras).toEqual(data.extras);
    const info = modelInfoOf(data.bounds, data.instances, data.extras);
    expect(worldBoxesOf(info)!.known).toBe(2);
  });
  it('reads only the head of the file and cancels the stream (no geometry download)', async () => {
    glb = 'ok'; read.bytes = 0; read.cancelled = false;
    await M.loadModelData(REV);
    expect(read.cancelled).toBe(true); expect(read.bytes).toBeLessThan(glbBytes(4000).length - 1000);
  });
  it('no model.glb, an unreadable one or a non-GLB response → no boxes, and the rest still loads (old direction)', async () => {
    for (const mode of ['missing', 'garbage'] as const) {
      glb = mode;
      const data = await M.loadModelData(REV);
      expect(data.extras.parts!.every((p) => !('box' in p))).toBe(true);
      expect(worldBoxesOf(modelInfoOf(data.bounds, data.instances, data.extras))).toBeNull();
    }
  });
});
