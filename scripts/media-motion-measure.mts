// 카메라 움직임 측정 (smooth-motion): 조립 미리보기 · Cinematic Assembly(예전 설명서 홍보 자리 — 턴테이블이 아니라 구도를 옮겨 가는 카메라라 yaw/frame · accel은 구도 사이 이동에서 더 크게 나온다)를 evaluate()로 모든 프레임에서 찍어, 프레임 사이 카메라 방위각 · 고도 · 거리와 보이는 부품 수의 변화를 표로 낸다.
// 컷을 넘는 프레임 쌍까지 센다 — 컷마다 각도가 튀는지, 속도가 조각마다 바뀌는지, 멈추는 곳이 있는지, 조립 장면 끝에서 부품이 한꺼번에 나타나는지.
// 실행: pnpm --filter ./apps/api exec tsx ../../scripts/media-motion-measure.mts --model gingerbread=<패키지 폴더> --model voltron=<패키지 폴더> [--fps 30] [--aspect 9:16]
//   패키지 폴더 = litor-pack 출력 (manifest.json · parts.json). 예: litor-pack apps/worker/seed/samples/gingerbread-house-10267.mpd -o /tmp/gb
// yaw/frame = 한 프레임에 도는 각도의 최대, speed = 도/초 범위, accel = 속도가 바뀌는 크기 (도/초²), cut dist = 컷에서 카메라 거리 변화의 최대 (글자를 피한 자리가 바뀌는 컷),
// new parts = 한 프레임에 새로 보이는 부품 수의 최대 (장면 끝 깜빡임 포함)
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

type Vec3 = [number, number, number];
const args = process.argv.slice(2);
const arg = (k: string, d: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1]! : d; };
const models: [string, string][] = [];
args.forEach((a, i) => { if (a === '--model') { const [n, d] = args[i + 1]!.split('='); models.push([n!, resolve(d!)]); } });
if (!models.length) { console.error('give at least one --model name=<package dir>'); process.exit(1); }
const FPS = Number(arg('--fps', '30')); const ASPECT = arg('--aspect', '9:16');
const lib = resolve(import.meta.dirname, '../apps/api/src/lib');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(`${lib}/media-scene/index.ts`).href);
const wrap = (a: number) => { let x = a % 360; if (x > 180) x -= 360; if (x <= -180) x += 360; return x; };

const rows: string[] = [];
for (const [name, dir] of models) {
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const parts = read('parts.json'); const manifest = read('manifest.json');
  const info = M.modelInfoOf(M.withSilhouette(manifest.model.bounds, parts.instances), parts.instances, { colors: parts.colors, parts: parts.parts, submodels: parts.submodels });
  const n = parts.instances.length; const hasSteps = new Set(parts.instances.map((i: { step: number | null }) => i.step).filter((s: unknown) => s != null)).size >= 2;
  for (const slug of ['assembly-preview', 'cinematic-assembly']) {
    if (slug === 'assembly-preview' && !hasSteps) continue;
    const s = M.buildProjectFromTemplate(slug, { aspect: ASPECT, fps: FPS, hasModel: true, modelAssetId: 'model', model: info, hasBuildSteps: hasSteps, title: 'Work name', creator: 'Creator', partCount: n }).snapshot;
    const yaw: number[] = [], dist: number[] = [], pitch: number[] = [], shown: number[] = [], scene: number[] = [];
    for (let f = 0; f < s.durationFrames; f++) {
      const fs = M.evaluate(s, f, { models: { model: info } }); const c = fs.camera;
      const o = [0, 1, 2].map((k) => c.position[k] - c.target[k]) as Vec3; const d = Math.hypot(...o);
      yaw.push((Math.atan2(o[0], o[2]) * 180) / Math.PI); pitch.push((Math.asin(o[1] / d) * 180) / Math.PI); dist.push(d); scene.push(fs.sceneIndex);
      shown.push(n - (Object.values(fs.model?.instances ?? {}) as { visible: boolean }[]).filter((i) => !i.visible).length);
    }
    const dyaw = yaw.slice(1).map((v, i) => wrap(v - yaw[i]!)); const abs = dyaw.map(Math.abs);
    const accel = dyaw.slice(1).map((v, i) => Math.abs(v - dyaw[i]!) * FPS * FPS);
    const cuts = scene.map((v, i) => (i && v !== scene[i - 1] ? Math.abs(dist[i]! / dist[i - 1]! - 1) : 0));
    const f = (v: number, d = 1) => v.toFixed(d);
    rows.push(`| ${name} | ${slug} | ${f(Math.max(...abs), 2)}° | ${f(Math.min(...abs) * FPS)}–${f(Math.max(...abs) * FPS)} | ${f(Math.max(...accel), 0)} | ${f(Math.max(...pitch.slice(1).map((v, i) => Math.abs(v - pitch[i]!))), 3)}° | ${f(Math.max(...cuts) * 100, 0)}% | ${Math.max(...shown.slice(1).map((v, i) => v - shown[i]!))} |`);
  }
}
console.log(`aspect ${ASPECT}, ${FPS} fps, every frame incl. the frame pair across each cut\n`);
console.log('| model | template | yaw/frame max | speed (deg/s) | accel (deg/s²) | pitch/frame max | cut dist max | new parts/frame max |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(r);
