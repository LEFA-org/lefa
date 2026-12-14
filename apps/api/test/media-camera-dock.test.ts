// Quick "Camera" 도크 (D15 옵션 C — media-scene/camera-dock.ts): 순수, DB 없음.
// 주황 점(직접 정한 시점) · 켜지는 단추 · 도크가 차지할 높이(편집을 여는 순간부터 같다) · 조작 안내를 아직 보일지
import { describe, expect, it } from 'vitest';
import { CAMERA_DOCK_CONFIG, CAMERA_VIEW_CONFIG } from '../src/lib/media-direction-config';
import {
  CAMERA_TIP_DONE, buildProjectFromTemplate, cameraCutState, cameraTipOn, dockControls, dockHasChips, dockHeightPx, dockLayout, dockSlots, dockSpacePx, materializeCamera, modelFacts, modelInfoOf,
  pickViewDetail, setCameraView, setSpotOn, sortedScenes, viewIsSet,
  type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

function rover(): ModelInfo {
  const list: ModelInstanceInfo[] = []; const vis: Record<string, number> = {};
  const add = (n: number, sub: number, color: number, step: number, p: (i: number) => [number, number, number], v: number) => {
    for (let i = 0; i < n; i++) { const id = String(list.length); list.push({ id, submodel: sub, color, part: 0, step, transform: at(...p(i)) }); vis[id] = v; }
  };
  add(40, 1, 71, 1, (i) => [-80 + (i % 8) * 20, 10 + Math.floor(i / 8) * 20, -40 + (i % 5) * 20], 0.5);
  add(6, 2, 4, 3, (i) => [0, 150 + i * 4, 0], 0.95);
  add(5, 3, 1, 2, (i) => [-90, 5, 50 + i * 3], 0.85);
  add(5, 4, 14, 4, (i) => [0, 40, i * 3], 0);
  add(4, 5, 71, 2, (i) => [90, 70, -55 + i * 3], 0.8);
  return modelInfoOf({ min: [-100, 0, -60], max: [100, 180, 70] }, list, {
    colors: [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }],
    submodels: [{ id: 0, name: 'Rover.ldr' }, { id: 1, name: 'Rover - body' }, { id: 2, name: 'Rover - radio_antenna' }, { id: 3, name: 'Rover - front-wheel' }, { id: 4, name: 'Rover - engine' }, { id: 5, name: 'Rover - handle' }],
    visibility: vis,
  });
}

const wide = rover();
const s0 = buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, model: wide, title: 'Robot', creator: 'mira', partCount: wide.instances.length, hasBuildSteps: true }).snapshot;
const B = wide.bounds; const facts = modelFacts(wide)!;
const id0 = sortedScenes(s0.scenes).filter((x) => x.kind === 'model')[0]!.id;
const stOf = (s: ProjectSnapshot) => cameraCutState(s, id0, B)!;
const key0 = (s: ProjectSnapshot) => dockSlots(s, null)[0]!.chosen!.targetIds.join(',');

describe('camera dock: the orange dot and the buttons that are on', () => {
  it('Auto: no dot on either view, Reset is off, Fit and Fine-tune are on', () => {
    const c = dockControls(stOf(s0), 'start');
    expect(c.dots).toEqual({ start: false, end: false });
    expect(c).toMatchObject({ locked: false, canPick: true, canReset: false, canFit: true, fitWarn: false });
  });

  it('a view the owner set gets the dot, and Reset follows the view that is picked — not the cut', () => {
    const set = must(setCameraView(s0, id0, 'start', { angleDeg: 70 }, B));
    const st = stOf(set);
    expect(viewIsSet(st, 'start')).toBe(true); expect(viewIsSet(st, 'end')).toBe(false);
    expect(dockControls(st, 'start')).toMatchObject({ dots: { start: true, end: false }, canReset: true });
    expect(dockControls(st, 'end')).toMatchObject({ dots: { start: true, end: false }, canReset: false });
    // 끝 시점도 정하면 둘 다 점
    const both = must(setCameraView(set, id0, 'end', { angleDeg: -50 }, B));
    expect(dockControls(stOf(both), 'end')).toMatchObject({ dots: { start: true, end: true }, canReset: true });
    // 그 시점만 Auto로 되돌리면 그쪽 점만 꺼진다
    const back = must(setCameraView(both, id0, 'end', null, B));
    expect(dockControls(stOf(back), 'end')).toMatchObject({ dots: { start: true, end: false }, canReset: false });
  });

  it('Fine-tune keyframes lock the dock: no dot, nothing but Open in Fine-tune is pressable', () => {
    const frozen = must(materializeCamera(must(setCameraView(s0, id0, 'start', { angleDeg: 70 }, B)), id0, B));
    const c = dockControls(stOf(frozen), 'start');
    expect(c).toMatchObject({ locked: true, canPick: false, canReset: false, canFit: false, fitWarn: false });
    expect(c.dots).toEqual({ start: false, end: false });
  });

  it('Needs a look from a camera inside the model puts the warning colour on Fit model — a missing detail does not', () => {
    const key = key0(s0);
    const set = must(pickViewDetail(s0, id0, 'end', key, facts, B));
    const close = must(setCameraView(set, id0, 'end', { size: CAMERA_VIEW_CONFIG.size.max, heightDeg: 0 }, B));
    expect(stOf(close).problem).toBe('inside-model');
    expect(dockControls(stOf(close), 'end')).toMatchObject({ fitWarn: true, canFit: true, canReset: true });
    const slot = dockSlots(s0, null)[0]!;
    const off = must(setSpotOn(set, slot.spot, false, facts));
    expect(stOf(off).problem).toBe('spot-off');
    expect(dockControls(stOf(off), 'end').fitWarn).toBe(false);
  });
});

describe('camera dock: the height it asks for', () => {
  it('chips are counted for the cut, from either view, so picking a detail never changes the height', () => {
    expect(dockHasChips(s0, stOf(s0))).toBe(true);
    const set = must(pickViewDetail(s0, id0, 'end', key0(s0), facts, B));
    expect(dockHasChips(set, stOf(set))).toBe(true);
    // 칩 줄에 보이는 것은 켜진 칸 + 그 시점이 고른 칸
    expect(dockSlots(s0, null).length).toBeGreaterThan(0);
  });

  it('desktop: the notice line is always reserved, chips add one row, and a narrow dock splits the controls into more rows', () => {
    const D = CAMERA_DOCK_CONFIG.desktop;
    const row = D.extraRowPx + D.gapPx; const more = D.gapPx + D.buttonPx;
    expect(dockHeightPx(false, false)).toBe(D.controlsPx + row);
    expect(dockHeightPx(false, true)).toBe(D.controlsPx + 2 * row);
    expect(dockHeightPx(false, false, 'narrow')).toBe(D.controlsPx + more + row);
    expect(dockHeightPx(false, true, 'tiny') - dockHeightPx(false, true)).toBe(2 * more);
    expect(dockSpacePx(false)).toBe(dockHeightPx(false, false) + D.aboveGapPx);
    expect(dockSpacePx(true, 'tiny')).toBe(dockHeightPx(false, true, 'tiny') + D.aboveGapPx);
  });

  it('the dock layout follows the dock width: tablet widths get two or three rows, desktop one', () => {
    const D = CAMERA_DOCK_CONFIG.desktop;
    expect(dockLayout(D.narrowPx)).toBe('wide'); expect(dockLayout(D.narrowPx - 1)).toBe('narrow');
    expect(dockLayout(D.tinyPx)).toBe('narrow'); expect(dockLayout(D.tinyPx - 1)).toBe('tiny');
    // 가운데 칸이 가장 넓은 1280 · 1440은 한 줄, iPad 가로(1024)는 두 줄
    expect(dockLayout(689)).toBe('wide'); expect(dockLayout(408)).toBe('narrow');
  });

  it('phone: the notice floats over the video so the sheet only grows for the chip row', () => {
    const p = CAMERA_DOCK_CONFIG.phone;
    const base = p.padPx * 2 + p.segmentPx + p.gapPx + p.iconRowPx;
    expect(dockHeightPx(true, false)).toBe(base);
    expect(dockHeightPx(true, true)).toBe(base + p.extraRowPx + p.extraGapPx);
    // 폰 시트는 칸 폭과 상관없다 (narrow는 데스크톱만)
    expect(dockHeightPx(true, true, 'tiny')).toBe(dockHeightPx(true, true));
  });

  it('does not depend on the camera state: Auto, edited, Needs a look and keyframes all ask for the same height', () => {
    const set = must(setCameraView(s0, id0, 'start', { angleDeg: 70 }, B));
    const frozen = must(materializeCamera(set, id0, B));
    const states = [s0, set, frozen];
    const heights = new Set(states.map((s) => dockHeightPx(false, dockHasChips(s, stOf(s)))));
    expect(heights.size).toBe(1);
  });
});

describe('camera dock: the one-time tip', () => {
  it('shows until it was closed once; a browser that cannot remember (null) shows it', () => {
    expect(cameraTipOn(null)).toBe(true); expect(cameraTipOn(undefined)).toBe(true); expect(cameraTipOn('')).toBe(true);
    expect(cameraTipOn(CAMERA_TIP_DONE)).toBe(false);
  });
  it('the remembered key is one place: browser-only storage, named in the config', () => {
    expect(CAMERA_DOCK_CONFIG.tipStorageKey).toBe('lefa.media.cameraTip');
  });
});
