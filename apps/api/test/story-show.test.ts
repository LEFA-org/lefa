// 작품 랜딩 · 전시 모드의 순수 부분: 장면 순서, 스크롤 → 구역, 카메라 섞기, 조립 수
import { describe, expect, it } from 'vitest';
import { belowTitle, boxCorners, buildCounts, fitPoints, mixColor, mixPose, orbit, sceneAt, scrollAt, showScenes, stepAt, type Pose } from '../src/lib/story-show';
import type { PublicPoint, PublicSpace } from '../src/lib/story-space-config';
import { camera, step } from './fixtures/story-space';

const point = (id: string, over: Partial<PublicPoint> = {}): PublicPoint => ({ id, category: 'detail', title: `Title ${id}`, description: '', alt: '', captureId: `m-${id}`, ...over });
const files = Object.fromEntries(['p1', 'p2', 'p3'].map((id) => [`m-${id}`, { id: `m-${id}`, url: `/files/${id}.png`, width: 800, height: 600, video: false, poster: null }]));
const live = { partIds: ['1'], view: camera(), style: { color: null, outline: true, dim: 0.6 } };

describe('showScenes', () => {
  const space: PublicSpace = { points: [point('p1', { live }), point('p2'), point('p3')] };

  it('follows the tour order and timing when there is a tour', () => {
    const scenes = showScenes({ ...space, tour: { steps: [{ pointId: 'p3', holdMs: 3000, transitionMs: 100 }, step('p1')] } }, files);
    expect(scenes.map((s) => [s.id, s.holdMs, s.transitionMs])).toEqual([['p3', 3000, 100], ['p1', 6000, 800]]);
  });

  it('follows the point order without a tour', () => {
    const scenes = showScenes(space, files);
    expect(scenes.map((s) => s.id)).toEqual(['p1', 'p2', 'p3']);
    expect(scenes[0]!.live).toEqual(live);
    expect(scenes[1]).toEqual({ id: 'p2', title: 'Title p2', description: '', alt: '', image: { url: '/files/p2.png', width: 800, height: 600 }, holdMs: 8000, transitionMs: 800 });
  });

  it('has no scene without a space', () => expect(showScenes(undefined, {})).toEqual([]));

  it('finds the scene of ?point=', () => {
    const scenes = showScenes(space, files);
    expect([sceneAt(scenes, 'p2'), sceneAt(scenes, 'gone'), sceneAt(scenes, null)]).toEqual([1, -1, -1]);
  });
});

describe('scrollAt', () => {
  // 화면 800: 첫 화면(800) · 장면(1600) · 직접 보기(800)
  const boxes = [{ top: 0, height: 800 }, { top: 800, height: 1600 }, { top: 2400, height: 800 }];
  const at = (y: number) => scrollAt(boxes, y, 800);

  it('holds on a section while its card stays and moves between sections', () => {
    expect(at(0)).toMatchObject({ from: 0, to: 0 });
    expect(at(400)).toMatchObject({ from: 0, to: 1, t: 0.5 });
    expect(at(800)).toMatchObject({ from: 1, to: 1, progress: 0 });
    expect(at(1200)).toMatchObject({ from: 1, to: 1, progress: 0.5 });
    expect(at(2000)).toMatchObject({ from: 1, to: 2, t: 0.5 });
    expect(at(2400)).toMatchObject({ from: 2, to: 2 });
    expect(at(9000)).toMatchObject({ from: 2, to: 2 });
  });
});

describe('camera', () => {
  const front: Pose = { position: [0, 0, 100], target: [0, 0, 0], fov: 30, roll: 0, zoom: null };
  const back: Pose = { position: [0, 0, -100], target: [0, 0, 0], fov: 50, roll: 350, zoom: null };
  const radius = (p: Pose) => Math.hypot(...p.position.map((v, i) => v - p.target[i]!));

  it('goes round the model, not through it', () => {
    const mid = mixPose(front, back, 0.5);
    expect(radius(mid)).toBeCloseTo(100, 6);
    expect(Math.abs(mid.position[0])).toBeCloseTo(100, 6);
    expect(mid.fov).toBeCloseTo(40, 6);
    expect(mid.roll).toBeCloseTo(-5, 6); // 가까운 쪽으로
    expect(mixPose(front, back, 0)).toBe(front);
    expect(mixPose(front, back, 1)).toBe(back);
  });

  it('turns by the buttons without going over the top', () => {
    const right = orbit(front, 90, 0);
    expect(right.position[0]).toBeCloseTo(100, 6);
    const up = orbit(orbit(front, 0, 80), 0, 80);
    expect(up.position[1]).toBeGreaterThan(99);
    expect(radius(up)).toBeCloseTo(100, 6);
  });

  it('comes as close as the box allows in the frame’s shape', () => {
    // 가로 200 · 세로 20 · 깊이 20 상자를 정면에서: 넓은 틀은 가로에, 좁은 틀은 훨씬 멀리
    const box = { min: [-100, -10, -10], max: [100, 10, 10] };
    const wide = fitPoints(boxCorners(box), [0, 0, 1], 90, 2, 1);
    expect(wide.target).toEqual([0, 0, 0]);
    expect(wide.position[2]).toBeCloseTo(10 + 100 / 2, 6);
    expect(fitPoints(boxCorners(box), [0, 0, 1], 90, 0.5, 1).position[2]).toBeCloseTo(10 + 200, 6);
  });

  it('centres what is seen, not the box: a near low point does not leave the top empty', () => {
    const { target, position } = fitPoints([[0, 0, 20], [0, 100, -20]], [0, 0, 1], 90, 1, 1);
    const onScreen = ([x, y, z]: [number, number, number]) => [x - target[0], y - target[1]].map((n) => n / (position[2] - z));
    expect(onScreen([0, 0, 20])[1]).toBeCloseTo(-1, 6);
    expect(onScreen([0, 100, -20])[1]).toBeCloseTo(1, 6);
  });

  it('mixes two colours', () => expect(mixColor('#000000', '#ff8040', 0.5)).toBe('#804020'));
});

describe('assembly', () => {
  it('counts loose parts from the start and reaches the last step a little before the end', () => {
    expect(buildCounts([{ index: 1, total: 2 }, { index: 3, total: 5 }], 7)).toEqual([{ index: 1, count: 4 }, { index: 3, count: 7 }]);
    expect([stepAt(0, 10), stepAt(0.92, 10), stepAt(1, 10), stepAt(-1, 10)]).toEqual([0, 9, 9, 0]);
  });
});

describe('belowTitle', () => {
  const frame = { x: 0.1, y: 0.24, w: 0.8, h: 0.6 };
  it('starts the model just under the title and keeps the bottom edge', () => {
    const r = belowTitle(frame, 0.46);
    expect(r.y).toBeCloseTo(0.44);
    expect(r.y + r.h).toBeCloseTo(0.84);
  });
  it('a very tall title still leaves room for the model', () => {
    expect(belowTitle(frame, 0.9).h).toBeCloseTo(0.28);
  });
});
