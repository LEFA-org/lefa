// 디렉터 측정 (계획 3.2): 디렉터 템플릿 4종 × 비율 4종 × 실제 모델 패키지에서, 장면마다 몇 프레임을 evaluate()로 보고
// 그 장면이 담는 것(전체 컷 = 모델 상자, 디테일 컷 = 고른 부품 묶음 상자)을 투영해 채우는 비율 · 잘림 · 글자 겹침 · 카메라가 모델 상자 안에 들어갔는지를 표로 낸다.
// 실행: pnpm --filter ./apps/api exec tsx ../../scripts/media-director-measure.mts --model gingerbread=<패키지 폴더> --model voltron=<패키지 폴더> [--json]
//   패키지 폴더 = litor-pack 출력 (manifest.json · parts.json · analysis.json). 예: litor-pack apps/worker/seed/samples/gingerbread-house-10267.mpd -o /tmp/gb
// fill = 투영 상자가 안전영역을 채우는 비율(가로 · 세로 중 먼저 닿는 쪽), edge = 화면 가장자리까지 남은 여백 최소(음수 = 잘림), text = 담는 것을 덮은 글자 수, inside = 카메라가 모델 상자 안
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

type Vec3 = [number, number, number];
type Box = { x: number; y: number; w: number; h: number };
type Bounds = { min: Vec3; max: Vec3 };

const args = process.argv.slice(2);
const json = args.includes('--json');
const models: [string, string][] = [];
args.forEach((a, i) => { if (a === '--model') { const [n, d] = args[i + 1]!.split('='); models.push([n!, resolve(d!)]); } });
if (!models.length) { console.error('give at least one --model name=<package dir>'); process.exit(1); }
const lib = resolve(import.meta.dirname, '../apps/api/src/lib');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(`${lib}/media-scene/index.ts`).href);

const ASPECTS = ['16:9', '9:16', '4:5', '1:1'] as const;
// 모델 투어(템플릿 통합 B)의 두 배치 · 클로즈업으로 시작 (예전 Hero Reveal · Gallery Walk · Detail Shorts 자리) + 조립 미리보기
const TEMPLATES = [['hero-reveal', { layout: 'compact' }], ['hero-reveal', { layout: 'walk' }], ['hero-reveal', { closeUps: 3, closeFirst: true }], ['assembly-preview', {}]] as const;
const SAMPLES = 8;
const area = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

type Row = { model: string; template: string; aspect: string; scene: string; kind: 'full' | 'detail' | 'build'; fillMin: number; fillMax: number; edge: number; text: number; inside: boolean };
const rows: Row[] = [];
for (const [name, dir] of models) {
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const parts = read('parts.json'); const manifest = read('manifest.json');
  let visibility = null; try { visibility = read('analysis.json').visibility?.instances ?? null; } catch { /* 가시성 없음 */ }
  const info = M.modelInfoOf(manifest.model.bounds, parts.instances, { colors: parts.colors, parts: parts.parts, submodels: parts.submodels, visibility });
  const b: Bounds = info.bounds;
  for (const [slug, tour] of TEMPLATES) for (const aspect of ASPECTS) {
    const s = M.buildProjectFromTemplate(slug, { tour, aspect, hasModel: true, model: info, title: 'Work name', creator: 'Creator', partCount: parts.instances.length, dimensions: { length: 31, width: 24, height: 21, unit: 'cm' } }).snapshot;
    const ctx = { models: { model: info } };
    const safe: Box = M.safeZoneRect(aspect);
    for (const sc of M.sortedScenes(s.scenes)) {
      if (sc.kind !== 'model') continue;
      const focus: Bounds | null = sc.cameraTrack.preset === 'focus' ? sc.cameraTrack.options.focus?.box ?? null : null;
      const target = focus ?? b;
      const kind = focus ? 'detail' : sc.animationTracks.length ? 'build' : 'full';
      let fillMin = Infinity, fillMax = 0, edge = Infinity, inside = false; const over = new Set<string>();
      const last = sc.durationFrames - 1;
      for (let i = 0; i < SAMPLES; i++) {
        const fs = M.evaluate(s, sc.startFrame + Math.round((i / (SAMPLES - 1)) * last), ctx);
        const box: Box | null = M.projectBox(fs.camera, target, aspect, fs.camera.near);
        if (!box) { edge = -1; continue; }
        fillMin = Math.min(fillMin, M.fillOf(box, safe)); fillMax = Math.max(fillMax, M.fillOf(box, safe));
        edge = Math.min(edge, box.x, box.y, 1 - box.x - box.w, 1 - box.y - box.h);
        const p: Vec3 = fs.camera.position;
        if (p.every((v, k) => v > b.min[k]! && v < b.max[k]!)) inside = true;
        const clipped = M.clipToFrame(box);
        for (const o of fs.overlays) if (o.kind === 'text' && o.box && o.opacity > 0 && clipped && area(clipped, o.box) / (o.box.w * o.box.h) > 0.02) over.add(o.clipId);
      }
      rows.push({ model: name, template: `${slug}${Object.keys(tour).length ? ` ${JSON.stringify(tour)}` : ''}`, aspect, scene: sc.name, kind, fillMin, fillMax, edge, text: over.size, inside });
    }
    const v = M.validateSnapshot(s);
    if (!v.ok || v.warnings.some((w: { code: string }) => w.code === 'safe-zone')) console.error(`${name} ${slug} ${aspect}: ${v.ok ? 'safe-zone warnings' : 'invalid'}`);
  }
}

if (json) console.log(JSON.stringify(rows));
else {
  const f = (n: number) => n.toFixed(2);
  console.log('| model | template | aspect | scene | kind | fill min–max | edge min | text over it | camera in model |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.model} | ${r.template} | ${r.aspect} | ${r.scene} | ${r.kind} | ${f(r.fillMin)}–${f(r.fillMax)} | ${f(r.edge)} | ${r.text} | ${r.inside ? 'yes' : 'no'} |`);
  const by = (k: Row['kind']) => rows.filter((r) => r.kind === k);
  for (const k of ['full', 'detail', 'build'] as const) {
    const l = by(k); if (!l.length) continue;
    console.log(`\n${k}: ${l.length} scenes, fill min ${f(Math.min(...l.map((r) => r.fillMin)))}, max ${f(Math.max(...l.map((r) => r.fillMax)))}, below 0.70: ${l.filter((r) => r.fillMin < 0.7).length}, clipped (edge < 0): ${l.filter((r) => r.edge < 0).length}, text over it: ${l.filter((r) => r.text > 0).length}, camera in model: ${l.filter((r) => r.inside).length}`);
  }
}
