// 구도 측정 (계획 3.1): 템플릿 4종 × 비율 4종에서 모델 상자를 장면마다 몇 프레임 투영해 채우는 비율 · 잘림 · 글자 겹침을 표로 낸다.
// 실행: pnpm --filter ./apps/api exec tsx ../../scripts/media-frame-measure.mts [--lib <apps/api/src/lib 폴더>] [--json]
//   --lib을 주면 그 코드(예: git archive 44507a2로 꺼낸 예전 main)로 만든 프로젝트를 잰다 — 측정(투영)은 늘 같은 식
// fill = 투영 상자가 안전영역을 채우는 비율(가로 · 세로 중 먼저 닿는 쪽), long = 안전영역 긴 쪽에 대한 모델 폭, edge = 화면 가장자리까지 남은 여백 최소(음수 = 잘림)
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

type Vec3 = [number, number, number];
type Box = { x: number; y: number; w: number; h: number };
type Bounds = { min: Vec3; max: Vec3 };
type Pose = { position: Vec3; target: Vec3; fov: number };

const args = process.argv.slice(2);
const libArg = args.includes('--lib') ? args[args.indexOf('--lib') + 1]! : resolve(import.meta.dirname, '../apps/api/src/lib');
const json = args.includes('--json');
const lib = resolve(libArg);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(`${lib}/media-scene/index.ts`).href);

const ASPECTS = ['16:9', '9:16', '4:5', '1:1'] as const;
const TEMPLATES = ['cinematic-reveal', 'cinematic-assembly'] as const; // 쇼케이스 · Cinematic Assembly (3D 모델 프로젝트의 기본 — 예전 Instructions Promo 자리). 모델 정보 없이 만든 모습이라 Assembly의 카메라는 구도 계획(shots) 없는 기본 orbit이다
const MODELS: Record<string, Bounds> = {
  default: { min: [-128, 0, -128], max: [128, 320, 128] },
  wide: { min: [-156, 0, -105.5], max: [156, 243, 105.5] }, // 312 × 243 × 211 mm
  gingerbread: { min: [-176, 0, -246.1], max: [136, 210.68, -3.57] }, // 시드 Gingerbread House 패키지의 manifest 상자 그대로 (가운데가 원점이 아니다)
};
const SAMPLES = 8;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
function project(p: Pose, b: Bounds, aspect: string): Box {
  const [aw, ah] = aspect.split(':').map(Number) as [number, number];
  const f = norm(sub(p.target, p.position)); let r = cross(f, [0, 1, 0]); r = Math.hypot(...r) < 1e-6 ? [1, 0, 0] : norm(r); const u = cross(r, f);
  const tv = Math.tan((p.fov * Math.PI) / 360), th = (tv * aw) / ah;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    const c: Vec3 = [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]];
    const v = sub(c, p.position); const z = dot(v, f);
    const x = (dot(v, r) / z / th + 1) / 2, y = (1 - dot(v, u) / z / tv) / 2;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const area = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const clip = (b: Box): Box => { const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y); return { x: x0, y: y0, w: Math.max(0, Math.min(1, b.x + b.w) - x0), h: Math.max(0, Math.min(1, b.y + b.h) - y0) }; };

type Row = { model: string; template: string; aspect: string; scene: string; full: boolean; fillMin: number; fillMax: number; longMin: number; edge: number; overlaps: number };
const rows: Row[] = [];
for (const [mname, bounds] of Object.entries(MODELS)) for (const slug of TEMPLATES) for (const aspect of ASPECTS) {
  const s = M.buildProjectFromTemplate(slug, { aspect, hasModel: true, hasBuildSteps: true, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1234, dimensions: null, cta: 'Instructions on Lefa' }).snapshot;
  const ctx = { models: { model: M.modelInfoOf(bounds, []) } };
  const safe: Box = M.safeZoneRect(aspect);
  const [W, H] = M.MEDIA_CONFIG ? M.MEDIA_CONFIG.image.size[aspect] : aspect === '16:9' ? [1920, 1080] : aspect === '9:16' ? [1080, 1920] : aspect === '4:5' ? [1080, 1350] : [1080, 1080];
  const longIsW = safe.w * W >= safe.h * H;
  for (const sc of [...s.scenes].sort((a: { order: number }, b: { order: number }) => a.order - b.order)) {
    if (sc.kind !== 'model') continue;
    // 분해 장면은 부품이 상자 밖으로 나가 "전체 모델 컷"이 아니다 (조립 · 강조는 전체 모델이 다 보인다)
    const full = !sc.animationTracks.some((a: { kind: string }) => a.kind === 'explode');
    let fillMin = Infinity, fillMax = 0, longMin = Infinity, edge = Infinity; const over = new Set<string>();
    const last = sc.durationFrames - 1;
    for (let i = 0; i < SAMPLES; i++) {
      const fs = M.evaluate(s, sc.startFrame + Math.round((i / (SAMPLES - 1)) * last), ctx);
      const b = project(fs.camera, bounds, aspect);
      const fill = Math.max(b.w / safe.w, b.h / safe.h);
      fillMin = Math.min(fillMin, fill); fillMax = Math.max(fillMax, fill);
      longMin = Math.min(longMin, longIsW ? b.w / safe.w : b.h / safe.h);
      edge = Math.min(edge, b.x, b.y, 1 - b.x - b.w, 1 - b.y - b.h);
      for (const o of fs.overlays) if (o.kind === 'text' && o.box && o.opacity > 0 && area(clip(b), o.box) / (o.box.w * o.box.h) > 0.02) over.add(o.clipId);
    }
    rows.push({ model: mname, template: slug, aspect, scene: sc.name, full, fillMin, fillMax, longMin, edge, overlaps: over.size });
  }
}

if (json) console.log(JSON.stringify(rows));
else {
  const f = (n: number) => n.toFixed(2);
  console.log(`lib: ${lib}`);
  console.log('| model | template | aspect | scene | fill min–max | long side min | edge min | text over model |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.model} | ${r.template} | ${r.aspect} | ${r.scene}${r.full ? '' : ' (explode)'} | ${f(r.fillMin)}–${f(r.fillMax)} | ${f(r.longMin)} | ${f(r.edge)} | ${r.overlaps} |`);
  const full = rows.filter((r) => r.full);
  console.log(`\nfull-model scenes: ${full.length}, fill min ${f(Math.min(...full.map((r) => r.fillMin)))}, median of mins ${f(full.map((r) => r.fillMin).sort((a, b) => a - b)[Math.floor(full.length / 2)]!)}, scenes below 0.70: ${full.filter((r) => r.fillMin < 0.7).length}, clipped (edge < 0): ${rows.filter((r) => r.edge < 0).length}, scenes with text over model: ${rows.filter((r) => r.overlaps > 0).length}`);
}
