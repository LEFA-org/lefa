// 편집기 D5 썸네일 엔진의 모델 뷰어 (web lib/media/thumbs — 조립 미리보기 끊김, 할 일 4): 갤러리 카드와 장면 띠가 화면 밖 뷰어 하나를 같이 쓰고
// (모델을 한 번만 불러온다 — GLB 파싱 · WebGL 컨텍스트 하나), 같은 그림은 캐시에서, 편집기를 떠나면(releaseThumbModels) 뷰어를 닫는다.
// 그리기(scene-render paintStill)와 모델 불러오기(model loadModel)는 가짜로 바꾼다 — 실제 그림은 E2E 116이 본다. 브라우저 · DB 없음
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildProjectFromTemplate, detailSlots, presetRetouch, withRetouch, groupKey, modelFacts, modelInfoOf, setCameraPath, setSpotOn, sortedScenes, swapSpot, type ModelInstanceInfo, type ProjectSnapshot } from '../src/lib/media-scene';

const calls = vi.hoisted(() => ({ load: 0, paint: 0, lost: 0, disposed: 0, removed: 0 }));
/** 일어난 차례 (load · paint · dispose) — 닫은 뒤에 그리거나 여는 일이 없는지 순서로 본다 */
const log = vi.hoisted(() => [] as string[]);
vi.mock('../../web/src/lib/media/model', () => ({
  loadModel: vi.fn(async () => {
    calls.load++; log.push('load');
    return {
      viewer: { autoRotate: true, controls: { enabled: true }, renderer: { forceContextLoss: () => { calls.lost++; } }, dispose: () => { calls.disposed++; log.push('dispose'); } },
      bounds: { min: [-32, 0, -32], max: [32, 28.8, 32] }, parts: 2, home: null,
      instances: [{ id: 'a', step: 1, transform: null }, { id: 'b', step: 2, transform: null }], extras: {},
    };
  }),
}));
vi.mock('../../web/src/lib/media/scene-render', () => ({ paintStill: vi.fn(async () => { calls.paint++; log.push('paint'); }) }));

// 화면 밖 상자 · 캔버스 (thumbs가 쓰는 만큼만)
const el = () => ({ style: {} as Record<string, string>, width: 0, height: 0, setAttribute() {}, remove() { calls.removed++; }, toBlob(cb: (b: Blob) => void) { cb(new Blob(['jpg'])); } });
vi.stubGlobal('document', { createElement: el, body: { append() {} } });

const T = await import('../../web/src/lib/media/thumbs');
const { THUMB_CONFIG } = await import('../src/lib/media-editor-config');
const REV = '00000000-0000-4000-8000-000000000001';
const assets = [{ id: 'model', kind: 'model' as const, url: null, revisionId: REV }];
const snap = buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, modelAssetId: 'model', title: 'Cabin', hasBuildSteps: true }).snapshot;
const scenes = sortedScenes(snap.scenes).filter((s) => s.kind === 'model');

beforeEach(async () => { await T.releaseThumbModels(); for (const k of Object.keys(calls) as (keyof typeof calls)[]) calls[k] = 0; log.length = 0; });
/** 닫은(dispose) 뒤에 그린 것(paint)이나 새로 연 것(load)이 있는가 */
const afterClose = () => log.slice(log.indexOf('dispose') + 1).filter((x) => x !== 'dispose');

describe('thumbnail model viewer (gallery cards + scene strip)', () => {
  it('the gallery and the scene strip share one off-screen viewer: the model loads once', async () => {
    await Promise.all(['cinematic-reveal', 'hero-reveal', 'assembly-preview'].map((slug) => T.renderTemplateThumb({ slug: slug as 'hero-reveal', model: { revisionId: REV }, aspect: '16:9', work: { title: `share ${slug}` } })));
    for (const sc of scenes) await T.renderSceneThumb(snap, sc.id, { width: 160, height: 90 }, { assets, text: true });
    expect(calls.load).toBe(1);
    expect(calls.paint).toBe(3 + scenes.length);
  });
  it('the same scene and words come from the cache (no second drawing)', async () => {
    const sc = scenes[0]!;
    const a = await T.renderSceneThumb(snap, sc.id, { width: 160, height: 90 }, { assets, text: true });
    const n = calls.paint;
    const b = await T.renderSceneThumb(snap, sc.id, { width: 160, height: 90 }, { assets, text: true });
    expect(b).toBe(a); expect(calls.paint).toBe(n);
    expect(T.thumbState(T.sceneThumbKey(snap, sc.id, { width: 160, height: 90 }, true))?.state).toBe('ready');
  });
  it('leaving the editor closes the viewer (context lost, disposed, box removed) and the next drawing loads again', async () => {
    await T.renderTemplateThumb({ slug: 'assembly-preview', model: { revisionId: REV }, aspect: '16:9', work: { title: 'close' } });
    expect(calls.load).toBe(1);
    await T.releaseThumbModels();
    expect([calls.lost, calls.disposed, calls.removed]).toEqual([1, 1, 1]);
    await T.renderTemplateThumb({ slug: 'assembly-preview', model: { revisionId: REV }, aspect: '16:9', work: { title: 'close again' } });
    expect(calls.load).toBe(2);
  });
  it('a drawing queued while the viewer closes is not drawn on the closed viewer, and stays failed (drawn again next time)', async () => {
    const o = { slug: 'hero-reveal' as const, model: { revisionId: REV }, aspect: '16:9' as const, work: { title: 'race' } };
    const held = T.renderTemplateThumb(o).then(() => 'ready', () => 'failed');
    await T.releaseThumbModels();
    expect(await held).toBe('failed');
    expect(log).toEqual(['load', 'dispose']); // 닫힌 뷰어로 그리지 않았다
    expect(T.thumbState(T.templateThumbKey(o))?.state).toBe('failed');
    await T.renderTemplateThumb(o); // 다음 요청은 새 뷰어로 다시 그린다
    expect(T.thumbState(T.templateThumbKey(o))?.state).toBe('ready');
  });
  it('drawings still waiting in line when the editor closes do not open a new viewer afterwards (no WebGL leak)', async () => {
    const jobs = [1, 2, 3, 4, 5].map((n) => T.renderTemplateThumb({ slug: 'hero-reveal', model: { revisionId: REV }, aspect: '16:9', work: { title: `leak ${n}` } }).then(() => 'ok', () => 'fail'));
    await T.releaseThumbModels();
    const out = await Promise.all(jobs);
    await new Promise((r) => setTimeout(r, 10));
    expect(out).toEqual(['fail', 'fail', 'fail', 'fail', 'fail']);
    expect({ load: calls.load, disposed: calls.disposed }).toEqual({ load: 1, disposed: 1 });
    expect(afterClose()).toEqual([]);
  });
  it('a scene whose camera path ends on a detail spot is drawn again when that spot turns off, on again or is swapped (the cut runs on Auto meanwhile)', () => {
    // 합성 모델: 몸통 + 서로 떨어진 묶음 셋 (서브모델 2 · 3 · 5) — media-camera-path.test.ts와 같은 모양
    const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
    const list: ModelInstanceInfo[] = [];
    const add = (n: number, sub: number, color: number, p: (i: number) => [number, number, number]) => { for (let i = 0; i < n; i++) list.push({ id: String(list.length), submodel: sub, color, part: 0, step: 1, transform: at(...p(i)) }); };
    add(40, 1, 71, (i) => [-80 + (i % 8) * 20, 10 + Math.floor(i / 8) * 20, -40 + (i % 5) * 20]);
    add(6, 2, 4, (i) => [0, 150 + i * 4, 0]); add(5, 3, 1, (i) => [-90, 5, 50 + i * 3]); add(4, 5, 71, (i) => [90, 70, -55 + i * 3]);
    const model = modelInfoOf({ min: [-100, 0, -60], max: [100, 180, 70] }, list, { colors: [{ code: 71, name: 'Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }] });
    const facts = modelFacts(model)!;
    const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false }) => { if (!r.ok) throw new Error('op failed'); return r.snapshot; };
    const s = buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'model', model }).snapshot;
    const c1 = sortedScenes(s.scenes)[0]!; const size = { width: 90, height: 160 };
    const spot = detailSlots(s)[1]!;
    const set = must(setCameraPath(s, c1.id, { to: { kind: 'spot', key: groupKey(spot.chosen!.targetIds) } }, facts));
    const key = (x: ProjectSnapshot) => T.sceneThumbKey(x, c1.id, size);
    const off = must(setSpotOn(set, spot.spot, false, facts));
    expect(off.scenes.find((x) => x.id === c1.id)).toEqual(set.scenes.find((x) => x.id === c1.id)); // 장면은 그대로인데
    expect(key(off)).not.toBe(key(set)); // 그림은 다시
    const on = must(setSpotOn(off, spot.spot, true, facts));
    expect(key(on)).not.toBe(key(off));
    expect(key(on)).toBe(key(set));
    const other = facts.groups.find((g) => !detailSlots(s).some((x) => x.chosen && groupKey(x.chosen.targetIds) === g.key))!;
    const swapped = must(swapSpot(set, spot.spot, other.key, facts));
    expect(key(swapped)).not.toBe(key(set));
    // 경로가 없는 장면의 키는 예전 그대로 (칸을 꺼도 이 장면 자체가 같으면 같은 키)
    const plainOff = must(setSpotOn(s, spot.spot, false, facts));
    expect(T.sceneThumbKey(plainOff, c1.id, size)).toBe(T.sceneThumbKey(s, c1.id, size));
  });
  it('scene pictures with words are keyed by language (switching language draws them again)', () => {
    const sc = scenes[0]!;
    expect(T.sceneThumbKey(snap, sc.id, { width: 160, height: 90 }, true, 'ko')).not.toBe(T.sceneThumbKey(snap, sc.id, { width: 160, height: 90 }, true, 'ja'));
    expect(T.sceneThumbKey(snap, sc.id, { width: 160, height: 90 }, false, 'ko')).toBe(T.sceneThumbKey(snap, sc.id, { width: 160, height: 90 }, false, 'ja'));
  });
  it('an image retouch changes the key (the thumbnail shows it); without one the key is what it was', () => {
    const sc = scenes[0]!; const size = { width: 160, height: 90 };
    const base = T.sceneThumbKey(snap, sc.id, size);
    const warm = { ...snap, retouch: presetRetouch('warm')! }; const cool = { ...snap, retouch: presetRetouch('cool')! };
    expect(T.sceneThumbKey(warm, sc.id, size)).not.toBe(base);
    expect(T.sceneThumbKey(warm, sc.id, size)).not.toBe(T.sceneThumbKey(cool, sc.id, size));
    expect(T.sceneThumbKey({ ...warm, retouch: { ...warm.retouch, amount: 0.5 } }, sc.id, size)).not.toBe(T.sceneThumbKey(warm, sc.id, size));
    expect(T.sceneThumbKey(withRetouch(warm, null), sc.id, size)).toBe(base);
  });
});

// E2E 149: 캐시가 밀어낸(revoke한) 그림 주소를 카드가 다시 img에 꽂아 "ERR_FILE_NOT_FOUND"가 났다 — 보이는 카드의 그림은 밀어내지 않고, 밀려난 주소는 쓸 수 없다고 알려 준다
describe('thumbnail cache eviction vs. what is on screen', () => {
  const card = (n: number) => ({ slug: 'hero-reveal' as const, model: { revisionId: REV }, aspect: '16:9' as const, work: { title: `card ${n}` } });
  it('an evicted picture is revoked and no longer alive; a pinned one survives the same pressure', async () => {
    const shown = card(0); const shownUrl = await T.renderTemplateThumb(shown);
    const dropped = card(1); const droppedUrl = await T.renderTemplateThumb(dropped);
    expect(T.thumbUrlAlive(shownUrl) && T.thumbUrlAlive(droppedUrl)).toBe(true);
    const unpin = T.pinThumb(T.templateThumbKey(shown));
    for (let i = 2; i < 2 + THUMB_CONFIG.cacheSize + 4; i++) await T.renderTemplateThumb(card(i)); // 화면 밖에서 새 그림이 계속 쌓인다
    expect(T.thumbState(T.templateThumbKey(shown))?.state).toBe('ready'); expect(T.thumbUrlAlive(shownUrl)).toBe(true);
    expect(T.thumbState(T.templateThumbKey(dropped))).toBeNull(); expect(T.thumbUrlAlive(droppedUrl)).toBe(false);
    unpin();
    for (let i = 100; i < 100 + THUMB_CONFIG.cacheSize; i++) await T.renderTemplateThumb(card(i)); // 놓으면 다음 압력에 밀려난다
    expect(T.thumbUrlAlive(shownUrl)).toBe(false);
  });
  it('pins count: two holders of one picture both have to let go', async () => {
    const a = card(500); const url = await T.renderTemplateThumb(a); const key = T.templateThumbKey(a);
    const u1 = T.pinThumb(key); const u2 = T.pinThumb(key); u1();
    for (let i = 501; i < 501 + THUMB_CONFIG.cacheSize + 2; i++) await T.renderTemplateThumb(card(i));
    expect(T.thumbUrlAlive(url)).toBe(true);
    u2();
  });
});
