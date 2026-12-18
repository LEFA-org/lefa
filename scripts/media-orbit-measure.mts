// 카메라 궤도 매끈함 측정: 템플릿 × 모델에서 장면마다 카메라를 프레임마다 evaluate()로 뽑아, 방위 · 고도 · 거리 · 바라보는 점의 1차 · 2차 차분과
// 모델 위 점의 화면 좌표 궤적의 2차 차분을 낸다. 컷(장면 경계)은 한 장면 안에서만 차분하니 빠진다.
// 실행: pnpm --filter ./apps/api exec tsx ../../scripts/media-orbit-measure.mts --model car=<패키지 폴더> --model gb=<패키지 폴더> [--json] [--only 템플릿]
//   패키지 폴더 = litor-pack 출력 (manifest.json · parts.json · analysis.json)
// 지표(장면마다): azRateMean/CV = 방위각 속도(°/프레임)의 평균과 변동계수 (easing이면 CV가 크다 — 매끈한 변화),
//   k* = 꺾임: 2차 차분에서 이동 중앙값(창 9)을 뺀 나머지의 최대 — kAz(°/프레임²), kDist(거리에 대한 비율), kTgt(모델 반지름에 대한 비율), kScr(모델 위 세 점의 화면 좌표 0..1, 가장 큰 값),
//   hits = 꺾임이 최대의 40%를 넘는 프레임 수, period = 그 프레임 사이 간격의 최빈값 (키프레임 간격이면 마디가 있다는 뜻)
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

type Vec3 = [number, number, number];
const args = process.argv.slice(2);
const json = args.includes('--json');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1]! : null;
const models: [string, string][] = [];
args.forEach((a, i) => { if (a === '--model') { const [n, d] = args[i + 1]!.split('='); models.push([n!, resolve(d!)]); } });
if (!models.length) { console.error('give at least one --model name=<package dir>'); process.exit(1); }
const lib = resolve(import.meta.dirname, '../apps/api/src/lib');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(`${lib}/media-scene/index.ts`).href);

const CASES: [string, string, Record<string, unknown>][] = [
  ['cinematic', 'cinematic', {}],
  ['cinematic-reveal', 'cinematic-reveal', {}],
  ['hero-reveal', 'hero-reveal', {}],
  ['infinite-loop', 'infinite-loop', { variant: 'orbit' }],
];
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : 0; };
const d2 = (a: number[]) => a.slice(1, -1).map((_, i) => a[i + 2]! - 2 * a[i + 1]! + a[i]!);
/** 2차 차분에서 완만한 변화(이동 중앙값, 창 9)를 뺀 나머지 — 꺾임(속도가 갑자기 바뀌는 곳)만 남긴다 */
const kinks = (a: number[]) => { const m = d2(a); return m.map((x, i) => { const w = m.slice(Math.max(0, i - 4), i + 5); return Math.abs(x - med(w)); }); };
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);

const rows: Record<string, unknown>[] = [];
for (const [name, dir] of models) {
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const parts = read('parts.json'); const manifest = read('manifest.json');
  let visibility = null; try { visibility = read('analysis.json').visibility?.instances ?? null; } catch { /* 가시성 없음 */ }
  const info = M.modelInfoOf(manifest.model.bounds, parts.instances, { colors: parts.colors, parts: parts.parts, submodels: parts.submodels, visibility });
  const b = info.bounds; const R = M.boundsSphere(b).radius;
  const c: Vec3 = M.boundsSphere(b).center;
  // 모델 위 점: 윗면 가운데 위쪽 · 가장 바깥 모서리 하나 (화면 궤적이 매끈한지 보는 점)
  const pts: Vec3[] = [[b.max[0], b.min[1], b.max[2]], [c[0], b.max[1], c[2]], [b.min[0], b.min[1], b.min[2]]];
  for (const [slug, tpl, extra] of CASES) {
    if (only && only !== slug) continue;
    const s = M.buildProjectFromTemplate(tpl, { aspect: '9:16', hasModel: true, modelAssetId: 'model', model: info, title: 'Work name', creator: 'Creator', partCount: parts.instances.length, hasBuildSteps: true, ...extra }).snapshot;
    const ctx = { models: { model: info } };
    for (const sc of M.sortedScenes(s.scenes)) {
      if (sc.kind !== 'model' || sc.durationFrames < 20) continue;
      const az: number[] = [], el: number[] = [], dist: number[] = [], tx: number[] = [], ty: number[] = [], tz: number[] = [], fov: number[] = [];
      const scr: number[][] = pts.map(() => []); const scrY: number[][] = pts.map(() => []);
      for (let f = 0; f < sc.durationFrames; f++) {
        const fs = M.evaluate(s, sc.startFrame + f, ctx); const cam = fs.camera; if (!cam) continue;
        const v = sub(cam.position, cam.target); const dd = len(v);
        let a = (Math.atan2(v[0], v[2]) * 180) / Math.PI; if (az.length) { while (a - az[az.length - 1]! > 180) a -= 360; while (a - az[az.length - 1]! < -180) a += 360; }
        az.push(a); el.push((Math.asin(v[1] / dd) * 180) / Math.PI); dist.push(dd); tx.push(cam.target[0]); ty.push(cam.target[1]); tz.push(cam.target[2]); fov.push(cam.fov);
        pts.forEach((p, k) => {
          const bx = { min: p, max: p } as { min: Vec3; max: Vec3 };
          const box = M.projectBox({ position: cam.position, target: cam.target, fov: cam.fov }, bx, '9:16', 0);
          scr[k]!.push(box ? box.x : NaN); scrY[k]!.push(box ? box.y : NaN);
        });
      }
      if (az.length < 20) continue;
      const rate = az.slice(1).map((x, i) => x - az[i]!);
      const sweep = Math.abs(az[az.length - 1]! - az[0]!);
      if (sweep < 8) continue; // 도는 장면만
      const mean = rate.reduce((x, y) => x + y, 0) / rate.length;
      const cv = Math.sqrt(rate.reduce((x, y) => x + (y - mean) ** 2, 0) / rate.length) / Math.max(1e-9, Math.abs(mean));
      const kAz = kinks(az), kD = kinks(dist).map((x) => x / med(dist)), kT = kinks(tx).map((x, i) => Math.hypot(x, kinks(ty)[i]!, kinks(tz)[i]!) / R);
      const kS = scr.map((xs, k) => { const a = kinks(xs), b2 = kinks(scrY[k]!); return a.map((x, i) => Math.hypot(x, b2[i]!)); });
      const kScr = kS.reduce((m, a) => m.map((x, i) => Math.max(x, a[i]!)), kS[0]!.map(() => 0)).filter(Number.isFinite);
      const mx = (a: number[]) => Math.max(0, ...a);
      const thr = mx(kScr) * 0.4; const hits = kScr.map((x, i) => (x > thr ? i : -1)).filter((i) => i >= 0);
      const gaps = hits.slice(1).map((x, i) => x - hits[i]!).filter((g) => g > 1); const mode = gaps.length ? [...new Set(gaps)].sort((x, y) => gaps.filter((g) => g === y).length - gaps.filter((g) => g === x).length)[0]! : 0;
      const nHit = kScr.filter((x) => x > mx(kScr) * 0.4).length;
      const nKeys = M.sceneCameraKeyframes(sc, b, s.aspect, M.cameraFraming(s, sc, b)).length;
      rows.push({ model: name, template: slug, scene: sc.name, preset: sc.cameraTrack.preset, frames: sc.durationFrames, keys: nKeys, sweepDeg: +sweep.toFixed(1), azRateMean: +mean.toFixed(4), azRateCV: +cv.toFixed(3),
        kAz: +mx(kAz).toExponential(2), kDist: +mx(kD).toExponential(2), kTgt: +mx(kT).toExponential(2), kScr: +mx(kScr).toExponential(2), hits: nHit, period: mode, dRange: +(Math.max(...dist) / Math.min(...dist)).toFixed(3) });
    }
  }
}
if (json) { console.log(JSON.stringify(rows)); } else {
  const keys = ['model', 'template', 'scene', 'preset', 'frames', 'keys', 'sweepDeg', 'azRateMean', 'azRateCV', 'kAz', 'kDist', 'kTgt', 'kScr', 'hits', 'period', 'dRange'];
  console.log(keys.join('\t')); for (const r of rows) console.log(keys.map((k) => String(r[k])).join('\t'));
}
void writeFileSync;
