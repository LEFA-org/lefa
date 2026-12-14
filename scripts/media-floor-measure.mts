// 조립 미리보기 컷별 모델 점유율 측정 (floor-frame): 컷마다 보이는 부품(날아오는 부품 포함)을 카메라로 투영한 윤곽이 프레임에서 차지하는 가로 · 세로 %.
// 보이는 부품의 윤곽 = withSilhouette(부품 위치 + 날아오는 offset) — 카메라 맞춤이 모델 전체를 재는 것과 같은 방법이라 "전체 모델 대비 지금 보이는 부분"이 그대로 비교된다.
// 실행: pnpm --filter ./apps/api exec tsx ../../scripts/media-floor-measure.mts --model icarus=<패키지 폴더> [--aspect 16:9] [--fps 30] [--slug assembly-preview] [--seconds 20] [--min-ratio 1]
//   패키지 폴더 = manifest.json · parts.json이 있는 곳 (예: .storage/packages/<id>/<id>)
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

type Vec3 = [number, number, number];
const args = process.argv.slice(2);
const arg = (k: string, d: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1]! : d; };
const models: [string, string][] = [];
args.forEach((a, i) => { if (a === '--model') { const [n, d] = args[i + 1]!.split('='); models.push([n!, resolve(d!)]); } });
if (!models.length) { console.error('give at least one --model name=<package dir>'); process.exit(1); }
const FPS = Number(arg('--fps', '30')); const ASPECT = arg('--aspect', '16:9'); const SLUG = arg('--slug', 'assembly-preview'); const SECONDS = Number(arg('--seconds', '20'));
const lib = resolve(import.meta.dirname, '../apps/api/src/lib');
// --min-ratio 1 = 조립 컷 따라가기를 끈 예전 구도 (전후 비교용), 기본은 설정값
const minRatio = arg('--min-ratio', '');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
if (minRatio) (((await import(pathToFileURL(`${lib}/media-direction-config.ts`).href)) as any).DIRECTION_CONFIG.buildFollow).minDistanceRatio = Number(minRatio);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(`${lib}/media-scene/index.ts`).href);

// 보이는 부품만의 윤곽: 상자 = 보이는 부품 위치의 상자 + 모델 전체에서 잰 여유(pad) — 부품이 몇 개 안 될 때 withSilhouette가 모델 상자를 그대로 쓰지 않게
const padOf = (b: { min: Vec3; max: Vec3 }, inst: { transform: number[] }[]) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of inst) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, i.transform[12 + a]!); hi[a] = Math.max(hi[a]!, i.transform[12 + a]!); }
  const radius = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2;
  return [0, 1, 2].reduce((m, a) => Math.max(m, lo[a]! - b.min[a]!, b.max[a]! - hi[a]!), M.DIRECTION_CONFIG?.hull.padFraction ? 0.05 * radius : 0.05 * radius);
};
const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
console.log(`aspect ${ASPECT}, ${FPS} fps, template ${SLUG}`);
console.log('| model | cut | intent | time | parts shown | width % | height % | centre x,y % | settled parts w × h % | settled in frame | whole model w × h % |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const [name, dir] of models) {
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const parts = read('parts.json'); const manifest = read('manifest.json');
  const info = M.modelInfoOf(M.withSilhouette(manifest.model.bounds, parts.instances), parts.instances, { colors: parts.colors, parts: parts.parts, submodels: parts.submodels });
  const n = parts.instances.length; const PAD = padOf(manifest.model.bounds, parts.instances);
  const tightBounds = (inst: { transform: number[] }[]) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const i of inst) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, i.transform[12 + a]!); hi[a] = Math.max(hi[a]!, i.transform[12 + a]!); }
    return { min: lo.map((v) => v - PAD) as Vec3, max: hi.map((v) => v + PAD) as Vec3 };
  };
  const s = M.buildProjectFromTemplate(SLUG, { aspect: ASPECT, durationS: SECONDS, fps: FPS, hasModel: true, modelAssetId: 'model', model: info, hasBuildSteps: true, title: 'Work name', creator: 'Creator', partCount: n }).snapshot;
  const scenes = s.scenes.filter((sc: { kind: string }) => sc.kind === 'model');
  scenes.forEach((sc: { startFrame: number; durationFrames: number; id: string }, k: number) => {
    // 컷마다 시작 · 가운데 · 끝 가까이 (0.1초 안쪽)
    const inset = Math.min(Math.round(FPS * 0.1), Math.floor(sc.durationFrames / 4));
    const picks = [inset, Math.floor(sc.durationFrames / 2), sc.durationFrames - 1 - inset];
    for (const lf of picks) {
      const f = sc.startFrame + lf; const fs = M.evaluate(s, f, { models: { model: info } });
      const cam = fs.camera; const st = (fs.model?.instances ?? {}) as Record<string, { visible: boolean; offset: Vec3 }>;
      const shown = parts.instances.filter((i: { id: string }) => st[i.id]?.visible !== false);
      const moved = shown.map((i: { id: string; transform: number[] }) => { const o = st[i.id]?.offset ?? [0, 0, 0]; const t = [...i.transform]; t[12] += o[0]; t[13] += o[1]; t[14] += o[2]; return { transform: t }; });
      const hull = M.withSilhouette(tightBounds(moved), moved);
      const box = M.projectBox(cam, hull, ASPECT);
      // 제자리에 놓인 부품만 (날아오는 중인 부품은 뺀다): 화면 안에 다 들어오는지도
      const settled = shown.filter((i: { id: string }) => { const o = st[i.id]?.offset; return !o || (!o[0] && !o[1] && !o[2]); });
      const sb = settled.length ? M.projectBox(cam, M.withSilhouette(tightBounds(settled), settled), ASPECT) : null;
      const whole = M.projectBox(cam, M.withSilhouette(manifest.model.bounds, parts.instances), ASPECT);
      if (!box) { console.log(`| ${name} | ${k + 1} | - | ${(f / FPS).toFixed(1)}s | ${shown.length} | behind camera |`); continue; }
      const x0 = Math.max(0, box.x), x1 = Math.min(1, box.x + box.w), y0 = Math.max(0, box.y), y1 = Math.min(1, box.y + box.h);
      console.log(`| ${name} | ${k + 1} | ${sc.id.split('-').pop()} | ${(f / FPS).toFixed(1)}s | ${shown.length}/${n} | ${pct(x1 - x0)} | ${pct(y1 - y0)} | ${pct((x0 + x1) / 2)},${pct((y0 + y1) / 2)} | ${sb ? `${pct(sb.w)} × ${pct(sb.h)}` : '-'} | ${sb ? (sb.x >= -0.005 && sb.y >= -0.005 && sb.x + sb.w <= 1.005 && sb.y + sb.h <= 1.005 ? 'yes' : 'NO') : '-'} | ${whole ? `${pct(whole.w)} × ${pct(whole.h)}` : '-'} |`);
    }
  });
}
