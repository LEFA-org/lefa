// 템플릿 매트릭스 점검: 템플릿 8종 × 비율 4종 × 길이(10 · 20 · 30초 · 템플릿 기본) × 모델 종류(합성 · 실제 패키지 · 사진 · 영상)로 프로젝트를 만들고,
// 사람이 하는 경로(템플릿 바꾸기 · 비율 · 길이 · 스타일 · 보여주기용 조립 · 되돌리기 · 저장/불러오기)를 돌려 보며 실제 점검 함수와 불변식을 잰다.
// 순수 — 브라우저 · DB 없이 evaluate()만 쓴다. 결과는 찾은 것(코드별 묶음)과 표본 조합 목록.
// 실행: pnpm --filter ./apps/api exec tsx ../../scripts/media-template-audit.mts [--model gingerbread=<패키지 폴더> ...] [--json <파일>] [--md <파일>] [--quick]
//   패키지 폴더 = litor-pack 출력 (manifest.json · parts.json · analysis.json). --quick = 길이 20초 · 실제 모델 없이
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] ?? null : null; };
const quick = args.includes('--quick');
const realDirs: [string, string][] = [];
args.forEach((a, i) => { if (a === '--model') { const [n, d] = args[i + 1]!.split('='); realDirs.push([n!, resolve(d!)]); } });

const lib = resolve(import.meta.dirname, '../apps/api/src/lib');
const load = async (p: string) => import(pathToFileURL(`${lib}/${p}`).href);
/* eslint-disable @typescript-eslint/no-explicit-any */
const M: any = await load('media-scene/index.ts');
const Q: any = await load('media-scene/quality.ts');
const STY: any = await load('media-scene/style.ts');
const VB: any = await load('media-scene/visual-build.ts');
const RF: any = await load('media-scene/reflow.ts');
const QK: any = await load('media-quick.ts');
const EX: any = await load('media-export/index.ts');
const CFG: any = await load('media-direction-config.ts');
const MC: any = await load('media-config.ts');
/* eslint-enable @typescript-eslint/no-explicit-any */

type Vec3 = [number, number, number];
type Bounds = { min: Vec3; max: Vec3 };
type Box = { x: number; y: number; w: number; h: number };
type Inst = { id: string; step: number | null; submodel: number | null; transform: number[]; color: number };
type Info = { bounds: Bounds; instances: Inst[]; colors?: unknown[]; submodels?: { id: number; name: string }[]; visibility?: Record<string, number> | null };

const ASPECTS = ['9:16', '16:9', '1:1', '4:5'] as const;
const TEMPLATES: string[] = M.MEDIA_TEMPLATES.map((t: { slug: string }) => t.slug);
const DEFAULT_S: Record<string, number> = Object.fromEntries(M.MEDIA_TEMPLATES.map((t: { slug: string; durationS: number }) => [t.slug, t.durationS]));
const lengthsOf = (slug: string) => (quick ? [20] : [...new Set([10, 20, 30, DEFAULT_S[slug]!])]);
const FPS = 30;

// ── 합성 모델 ──
const T = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const COLORS = [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }, { code: 0, name: 'Black', rgb: '#05131D' }];
/**
 * 몸통 + 붙은 묶음 넷 (위 · 왼쪽 앞 · 오른쪽 뒤 · 앞 가운데). sx · sy · sz = 상자 크기 (mm), steps = 단계 수(0 = 단계 없음), off = 원점 옮기기
 */
export function synth(o: { sx: number; sy: number; sz: number; body?: number; steps?: number; off?: Vec3; flat?: boolean; perStep?: boolean }): Info {
  const { sx, sy, sz } = o; const [ox, oy, oz] = o.off ?? [0, 0, 0]; const body = o.body ?? 48; const nsteps = o.steps ?? 6;
  const list: Inst[] = []; const vis: Record<string, number> = {};
  const add = (sub: number, color: number, v: number, p: Vec3) => {
    const id = String(list.length); const k = list.length;
    const step = nsteps <= 0 ? null : o.perStep ? k + 1 : 1 + Math.min(nsteps - 1, Math.floor(((p[1] - oy) / Math.max(1e-6, sy)) * nsteps));
    list.push({ id, step, submodel: sub, color, transform: T(p[0], o.flat ? oy : p[1], p[2]) }); vis[id] = v;
  };
  const g = Math.ceil(Math.cbrt(body));
  for (let i = 0; i < body; i++) {
    const a = i % g, b = Math.floor(i / g) % g, c = Math.floor(i / (g * g));
    add(1, 71, 0.5, [ox - sx * 0.35 + (a / Math.max(1, g - 1)) * sx * 0.7, oy + (c / Math.max(1, g - 1)) * sy * 0.7, oz - sz * 0.35 + (b / Math.max(1, g - 1)) * sz * 0.7]);
  }
  for (let i = 0; i < 6; i++) add(2, 4, 0.95, [ox, oy + sy * (0.82 + i * 0.03), oz]);
  for (let i = 0; i < 5; i++) add(3, 1, 0.85, [ox - sx * 0.45, oy + sy * 0.05, oz + sz * (0.3 + i * 0.03)]);
  for (let i = 0; i < 4; i++) add(4, 14, 0.8, [ox + sx * 0.45, oy + sy * 0.4, oz - sz * (0.4 - i * 0.02)]);
  for (let i = 0; i < 4; i++) add(5, 0, 0.9, [ox + sx * (i * 0.03), oy + sy * 0.25, oz + sz * 0.48]);
  const y1 = o.flat ? oy : oy + sy;
  return {
    bounds: { min: [ox - sx / 2, oy, oz - sz / 2], max: [ox + sx / 2, y1, oz + sz / 2] }, instances: list, colors: COLORS,
    submodels: [{ id: 0, name: 'Main.ldr' }, { id: 1, name: 'Body' }, { id: 2, name: 'Antenna' }, { id: 3, name: 'Front wheel' }, { id: 4, name: 'Side door' }, { id: 5, name: 'Grille' }], visibility: vis,
  };
}
/** 긴 기차: 바닥판 하나(가운데 원점) + 칸 다섯 (서브모델마다), 칸마다 단계 */
export function train(): Info {
  const list: Inst[] = []; const vis: Record<string, number> = {};
  const push = (sub: number, color: number, step: number, p: Vec3, v: number) => { const id = String(list.length); list.push({ id, step, submodel: sub, color, transform: T(...p) }); vis[id] = v; };
  push(1, 71, 1, [0, 0, 0], 0.3); // 큰 바닥판
  for (let c = 0; c < 5; c++) for (let i = 0; i < 16; i++) push(2 + c, [4, 1, 14, 0, 4][c]!, 2 + c, [-640 + c * 320 + (i % 4) * 40 - 60, 8 + Math.floor(i / 4) * 20, (i % 2) * 40 - 20], 0.8);
  return { bounds: { min: [-800, 0, -60], max: [800, 96, 60] }, instances: list, colors: COLORS, visibility: vis,
    submodels: [{ id: 0, name: 'Train.ldr' }, { id: 1, name: 'Base plate' }, ...[0, 1, 2, 3, 4].map((c) => ({ id: 2 + c, name: `Wagon ${c + 1}` }))] };
}
/** 1 × 1 브릭 셋을 쌓은 아주 작은 모델 */
export function tiny(): Info {
  const list: Inst[] = [0, 1, 2].map((i) => ({ id: String(i), step: i + 1, submodel: 0, color: 4, transform: T(0, i * 9.6, 0) }));
  return { bounds: { min: [-4, 0, -4], max: [4, 28.8, 4] }, instances: list, colors: COLORS };
}

type Kind = { id: string; group: string; info: Info | null; hasModel: boolean; steps: boolean; photos?: number; videos?: number; music?: boolean };
export const kinds: Kind[] = [];
const model = (id: string, info: Info | null, group = 'model', more: Partial<Kind> = {}) => kinds.push({ id, group, info, hasModel: true, steps: !!info && new Set(info.instances.map((i) => i.step).filter((s) => s != null)).size >= 2, ...more });
model('steps', synth({ sx: 200, sy: 180, sz: 130 }));
model('no-steps', synth({ sx: 200, sy: 180, sz: 130, steps: 0 }));
model('one-step', synth({ sx: 200, sy: 180, sz: 130, steps: 1 }));
model('many-steps', synth({ sx: 400, sy: 300, sz: 400, body: 600, perStep: true }));
model('tiny', tiny());
model('wide', synth({ sx: 1400, sy: 60, sz: 160 }));
model('train', train());
model('tall', synth({ sx: 80, sy: 1100, sz: 80 }));
model('large', synth({ sx: 3000, sy: 1500, sz: 3000, body: 343 }));
model('off-origin', synth({ sx: 200, sy: 180, sz: 130, off: [4000, 700, -5200] }));
model('flat', synth({ sx: 320, sy: 0, sz: 320, flat: true }));
model('no-model-info', null); // 모델 파일은 있는데 브라우저가 읽지 못함 (evaluate는 기본 상자)
model('steps+music', synth({ sx: 200, sy: 180, sz: 130 }), 'model', { music: true });
model('steps+photos', synth({ sx: 200, sy: 180, sz: 130 }), 'model', { photos: 3 });
for (const [name, dir] of realDirs) {
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const parts = read('parts.json'); const manifest = read('manifest.json');
  let visibility = null; try { visibility = read('analysis.json').visibility?.instances ?? null; } catch { /* 가시성 없음 */ }
  model(`real:${name}`, M.modelInfoOf(manifest.model.bounds, parts.instances, { colors: parts.colors, parts: parts.parts, submodels: parts.submodels, visibility }), 'real');
}
const media = (id: string, photos: number, videos: number) => kinds.push({ id, group: 'media', info: null, hasModel: false, steps: false, photos, videos });
media('photos-1', 1, 0); media('photos-3', 3, 0); media('photos-10', 10, 0); media('mixed', 2, 2); media('videos-only', 0, 2); media('no-media', 0, 0);

// ── 작품 정보 ──
const WORK: Record<string, { title: string | null; creator: string | null; partCount: number | null }> = {
  normal: { title: 'Winter Cabin', creator: 'Mira Kim', partCount: 412 },
  none: { title: null, creator: null, partCount: null },
  'long-ko': { title: '눈 내리는 겨울 숲속의 작은 통나무집과 증기기관차 정거장', creator: '김미라', partCount: 1461 },
  'long-ja': { title: '雪の降る冬の森の小さなログハウスと蒸気機関車の駅舎', creator: '山田花子', partCount: 1461 },
  'long-en': { title: 'The Little Log Cabin and Steam Train Station in a Snowy Winter Forest', creator: 'Alexandra Montgomery-Whitfield', partCount: 1461 },
  'one-char': { title: '집', creator: 'J', partCount: 1 },
};

// ── 글자 너비 추정 (웹 폰트 Wanted Sans 근사: 한중일 1em, 영문 대문자 0.66em, 소문자 0.54em, 숫자 0.58em, 빈칸 0.27em, 굵게 +4%) ──
function textWidthEm(s: string, weight: number): number {
  let w = 0;
  for (const ch of s) {
    if (/[぀-ヿ㐀-䶿一-鿿가-힯]/u.test(ch)) w += 1;
    else if (/\s/.test(ch)) w += 0.27;
    else if (/[A-Z]/.test(ch)) w += 0.66;
    else if (/[0-9]/.test(ch)) w += 0.58;
    else w += 0.54;
  }
  return w * (weight >= 700 ? 1.04 : 1);
}
/** 상자에 들어가는 줄 수(렌더러와 같은 식)와 한 줄로 쓰면 몇 줄이 필요한지 */
function textFit(text: string, box: Box, size: number, weight: number, aspect: string): { need: number; have: number } {
  const [W, H] = MC.MEDIA_CONFIG.image.size[aspect]; const px = (size * Math.min(W, H)) / 1080;
  const have = Math.max(1, Math.floor((box.h * H) / (px * 1.3) + 0.5)) || 1;
  const maxW = box.w * W;
  const lines = EX.wrapText(text, maxW, (s: string) => textWidthEm(s, weight) * px, 99);
  return { need: lines.length, have };
}

// ── 찾은 것 ──
type Finding = { code: string; cls: 'BUG' | 'QUALITY' | 'UX'; template: string; aspect: string; kind: string; length: number | string; path: string; detail: string };
export const findings: Finding[] = [];
const note = (f: Finding) => findings.push(f);

const finite = (x: unknown): boolean => {
  if (typeof x === 'number') return Number.isFinite(x);
  if (Array.isArray(x)) return x.every(finite);
  if (x && typeof x === 'object') return Object.values(x).every(finite);
  return true;
};
const inside = (p: Vec3, b: Bounds) => p.every((v, k) => v > b.min[k]! + 1e-6 && v < b.max[k]! - 1e-6);
const projected = (pose: unknown, b: Bounds, aspect: string, near: number): Box | null => M.projectBox(pose, b, aspect, near);
const sceneOfFrame = (s: any, f: number) => M.sceneAt(s, f)?.scene; // eslint-disable-line @typescript-eslint/no-explicit-any

/* eslint-disable @typescript-eslint/no-explicit-any */
type Ctx = { template: string; aspect: string; kind: Kind; length: number | string; path: string; workKey?: string };
/** 한 스냅샷의 점검 전부 */
export function audit(s: any, c: Ctx, o: { notes?: string[]; requestedS?: number } = {}) {
  const f = (code: string, cls: Finding['cls'], detail: string) => note({ code, cls, template: c.template, aspect: c.aspect, kind: c.kind.id, length: c.length, path: c.path, detail });
  const v = M.validateSnapshot(JSON.parse(JSON.stringify(s)));
  if (!v.ok) { f('invalid-snapshot', 'BUG', [...new Set(v.issues.filter((i: any) => i.severity === 'error').map((i: any) => `${i.code} ${i.path}`))].slice(0, 4).join('; ')); return; }
  for (const w of v.warnings) f(`warning:${w.code}`, 'BUG', `${w.path} ${w.message}`);
  const scenes = M.sortedScenes(s.scenes);
  const sum = scenes.reduce((n: number, sc: any) => n + sc.durationFrames, 0);
  if (sum !== s.durationFrames) f('scene-sum', 'BUG', `${sum} vs ${s.durationFrames}`);
  if (o.requestedS !== undefined) {
    const want = M.secondsToFrames(o.requestedS, s.fps);
    if (s.durationFrames !== want) f('length-changed', 'BUG', `asked ${o.requestedS} s, got ${(s.durationFrames / s.fps).toFixed(2)} s`);
  }
  const assets = new Map(s.assets.map((a: any) => [a.id, a.kind]));
  const hasMediaAssets = s.assets.some((a: any) => a.kind === 'image' || a.kind === 'video');
  for (const sc of scenes) {
    if (sc.kind === 'media' && !sc.assetRefs.length && hasMediaAssets) f('empty-media-scene', 'BUG', `${sc.name} shows nothing though the project has photos`);
    if (sc.kind === 'model' && !sc.assetRefs.length) f('empty-model-scene', 'BUG', sc.name);
    for (const a of sc.assetRefs) if (sc.kind === 'model' && assets.get(a) !== 'model') f('model-scene-not-model', 'BUG', `${sc.name} → ${a}`);
    if (sc.kind === 'media' && sc.assetRefs[0] && assets.get(sc.assetRefs[0]) === 'model') f('media-scene-model', 'BUG', sc.name);
  }
  if (!c.kind.hasModel && scenes.some((sc: any) => sc.kind === 'model')) f('photo-only-model-scene', 'BUG', 'a photo-only project has a 3D scene');
  if (!c.kind.hasModel && (c.kind.photos || c.kind.videos) && scenes.every((sc: any) => !sc.assetRefs.length)) f('photo-only-no-media', 'BUG', 'no scene shows a photo');

  // evaluate() 표본
  const info: Info | null = c.kind.info;
  const b: Bounds = info?.bounds ?? M.DEFAULT_BOUNDS;
  const ctx = info ? { models: { [modelIdOf(s) ?? 'model']: info } } : {};
  const aspect = s.aspect;
  const safe: Box = M.safeZoneRect(aspect);
  for (const sc of scenes) {
    const focus = sc.kind === 'model' && sc.cameraTrack.preset === 'focus' ? sc.cameraTrack.options.focus ?? null : null;
    // 분해 장면은 나간 부품까지 담는 상자로 맞춘다 (evaluate의 motionBounds와 같다) — 그 상자로 잰다 (travelMm이 없는 예전 코드는 distanceStuds 그대로)
    const grow = Math.max(0, ...sc.animationTracks.filter((a: any) => a.kind === 'explode').map((a: any) => (M.travelMm ? M.travelMm(a, b) : a.distanceStuds * 8)));
    const target: Bounds = focus?.box ?? (grow ? { min: b.min.map((v) => v - grow) as Vec3, max: b.max.map((v) => v + grow) as Vec3 } : b);
    let fillMin = Infinity; let clipped = 0; let insideN = 0; let nan = 0; let visFirst = -1; let visLast = -1; let assembledFirst: number | null = null; let assembledLast: number | null = null;
    const ending = sc === scenes.at(-1);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const lf = Math.round((i / (n - 1)) * (sc.durationFrames - 1));
      const fs = M.evaluate(s, sc.startFrame + lf, ctx);
      if (!fs) { f('evaluate-null', 'BUG', sc.name); continue; }
      if (!finite({ camera: fs.camera, media: fs.media, model: fs.model?.instances, overlays: fs.overlays.map((x: any) => x.box), lights: fs.lights })) nan++;
      for (const ov of fs.overlays) {
        if (ov.kind === 'text' && ov.text !== null && (ov.text.includes('undefined') || ov.text.includes('NaN') || ov.text.includes('null'))) f('text-undefined', 'BUG', `${ov.clipId}: ${ov.text}`);
        if ((ov.kind === 'image') && ov.assetId && !assets.has(ov.assetId)) f('missing-asset-ref', 'BUG', ov.assetId);
      }
      if (fs.media?.assetId && !assets.has(fs.media.assetId)) f('missing-asset-ref', 'BUG', fs.media.assetId);
      if (!fs.camera) continue;
      if (fs.camera.near >= fs.camera.far || fs.camera.near <= 0) nan++;
      if (inside(fs.camera.position, b)) insideN++;
      const box = projected(fs.camera, target, aspect, fs.camera.near);
      if (!box) { clipped++; continue; }
      const iv = M.boxInView(fs.camera, target, aspect, fs.camera.near);
      // 조립 · 분해 중은 부품이 밖에서 들어오고 나간다 — 모델 상자 자체로만 본다
      if (!iv.inView) clipped++;
      fillMin = Math.min(fillMin, M.fillOf(box, safe));
      if (fs.model) {
        const hidden = Object.values(fs.model.instances).filter((x: any) => !x.visible).length;
        const shown = (info?.instances.length ?? 0) - hidden;
        if (visFirst < 0) visFirst = shown; visLast = shown;
        if (assembledFirst === null) assembledFirst = fs.model.assembled; assembledLast = fs.model.assembled;
      }
    }
    const tag = `${sc.name}${focus ? ' (detail)' : ''}`;
    if (nan) f('nan-in-frame', 'BUG', `${tag}: ${nan} frames`);
    if (sc.kind !== 'model') continue;
    if (insideN) f('camera-inside-model', 'BUG', `${tag}: ${insideN}/${n} frames`);
    if (clipped) f(focus ? 'detail-clipped' : 'model-clipped', 'BUG', `${tag}: ${clipped}/${n} frames`);
    const floor = focus ? CFG.DIRECTION_CONFIG.fill.min : ending ? CFG.ENDING_CONFIG.minFill : CFG.DIRECTION_CONFIG.fill.min;
    if (fillMin < floor - 1e-6 && fillMin !== Infinity) f(focus ? 'detail-small' : ending ? 'ending-model-small' : 'model-small', 'QUALITY', `${tag}: fill ${fillMin.toFixed(2)} < ${floor}`);
    if (info && sc.animationTracks.some((a: any) => a.kind === 'assemble')) {
      if (assembledFirst !== null && assembledLast !== null && assembledFirst === assembledLast && visFirst === visLast) f('assembly-nothing-happens', 'BUG', `${tag}: ${visFirst} parts shown throughout`);
    }
    // 디테일: 이웃 부품이 묶음을 가리는 정도 · 화면 가운데에서 벗어난 정도
    if (focus && info) {
      const fs = M.evaluate(s, sc.startFrame + Math.floor(sc.durationFrames / 2), ctx);
      const ids = new Set(M.resolveTargets(info, focus.targetIds).map((x: any) => x.id));
      const gb = projected(fs.camera, focus.box, aspect, fs.camera.near);
      if (gb) {
        const cx = gb.x + gb.w / 2, cy = gb.y + gb.h / 2;
        const off = Math.hypot(cx - (safe.x + safe.w / 2), cy - (safe.y + safe.h / 2));
        if (off > 0.12) f('detail-off-centre', 'QUALITY', `${tag}: centre off by ${(off * 100).toFixed(0)}% of the frame`);
        // 묶음 상자 앞(카메라 쪽)에서 그 상자를 투영한 곳 안에 들어오는 다른 부품 원점
        const cam: Vec3 = fs.camera.position; const gc = M.boundsSphere(focus.box).center;
        const dGroup = Math.hypot(gc[0] - cam[0], gc[1] - cam[1], gc[2] - cam[2]) - M.boundsSphere(focus.box).radius;
        let block = 0; let others = 0;
        for (const inst of info.instances) {
          if (ids.has(inst.id) || !inst.transform) continue;
          const p: Vec3 = [inst.transform[12]!, inst.transform[13]!, inst.transform[14]!];
          const pb = projected(fs.camera, { min: p, max: p }, aspect, fs.camera.near); if (!pb) continue;
          if (pb.x < 0 || pb.x > 1 || pb.y < 0 || pb.y > 1) continue;
          others++;
          const inG = pb.x >= gb.x && pb.x <= gb.x + gb.w && pb.y >= gb.y && pb.y <= gb.y + gb.h;
          if (inG && Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]) < dGroup) block++;
        }
        if (block > Math.max(2, ids.size * 0.5)) f('detail-blocked', 'QUALITY', `${tag}: ${block} other parts in front of the ${ids.size}-part group`);
        if (sc.cameraTrack.options.elevationDeg >= 45) f('detail-steep', 'QUALITY', `${tag}: lifted to ${sc.cameraTrack.options.elevationDeg}° to stay outside the model`);
        void others;
      }
    }
  }
  // 글자: 안전영역 · 잘림(줄 수) · 모델 위
  const work = M.sizedWork(s.work, info?.bounds ?? null);
  for (const t of s.tracks) {
    if (t.type !== 'text' || t.hidden) continue;
    for (const cl of t.clips) {
      if (!cl.box || !cl.text || !cl.textStyle) continue;
      const text = M.resolveText(cl.text, work, { assembled: 0.62 });
      if (text === null) continue;
      const fit = textFit(text, cl.box, cl.textStyle.size, cl.textStyle.weight, aspect);
      if (fit.need > fit.have) f(`text-cut:${cl.text.binding}`, 'QUALITY', `${t.name}: needs ${fit.need} lines, box has ${fit.have} (“${text.slice(0, 30)}…”)`);
    }
  }
  // 사람이 쓴 글자(경로 점검의 'my-note')는 사람 몫이다 — 템플릿 · 엔진이 둔 것만 본다
  const OWN = 'my-note';
  if (info || c.kind.hasModel) for (const ov of M.textModelOverlaps(s, b)) if (ov.clipId !== OWN) f('text-over-model', 'BUG', `${ov.clipId} in ${scenes.find((x: any) => x.id === ov.sceneId)?.name} ${(ov.fraction * 100).toFixed(0)}%`);
  // 품질 점검 (내보내기 화면과 같은 함수)
  const report = Q.runQualityCheck({ snapshot: s, aspect, bounds: c.kind.hasModel ? b : null });
  for (const it of report.items) {
    if (it.targetId === OWN) continue;
    if (it.rule === 'text_over_model' || it.rule === 'model_clipped') continue; // 위에서 직접 본다
    if (it.rule === 'music_rights') continue; // 사람이 확인하는 것
    const sc = it.targetId ? scenes.find((x: any) => x.id === it.targetId)?.name ?? it.targetId : '';
    f(`quality:${it.rule}${it.rule === 'rhythm' ? (it.params.max !== undefined ? ':long-no-text' : ':short-with-text') : ''}`, 'QUALITY', `${sc} ${JSON.stringify(it.params)}`);
  }
  // 내보내기 전 점검 (Before you export)
  const ex = EX.runExportChecks(EX.checkInput(s, {
    aspect, requested: { format: 'mp4', quality: 'standard', fps: s.fps }, assets: s.assets.map((a: any) => ({ id: a.id, kind: a.kind, name: a.id, status: 'ready' })),
    model: null, rightsConfirmed: true, capability: null, usage: null, modelBounds: c.kind.hasModel ? b : null,
  }));
  for (const it of ex.items) if (!String(it.id).endsWith(`:${OWN}`) && (it.state === 'error' || (it.state === 'warn' && it.id !== 'browser'))) f(`export:${it.id}`, it.state === 'error' ? 'BUG' : 'QUALITY', it.title ?? '');
  // 안내
  const notes = o.notes;
  if (notes) {
    const tpl = M.findTemplate(c.template);
    if (!c.kind.hasModel && (c.kind.photos || c.kind.videos) && !notes.includes('photo-scenes-instead-of-model')) f('note-missing', 'BUG', 'photo-scenes-instead-of-model');
    if (!c.kind.hasModel && !c.kind.photos && !c.kind.videos && !notes.includes('no-media-yet')) f('note-missing', 'BUG', 'no-media-yet');
    if (c.kind.hasModel && !c.kind.steps && M.ASSEMBLY_SCENE[c.template] !== undefined && !notes.some((x) => x === 'exterior-instead-of-build' || x === 'visual-only-assembly')) f('note-missing', 'BUG', 'exterior-instead-of-build');
    if (c.kind.hasModel && c.template === 'assembly-preview' && !c.kind.steps && !notes.includes('build-steps-needed')) f('note-missing', 'BUG', 'build-steps-needed');
    if (tpl?.director && c.kind.hasModel && !s.scenes.some((x: any) => x.cameraTrack.preset === 'focus') && ['hero-reveal', 'detail-shorts', 'gallery-walk'].includes(s.templateSlug) && !notes.includes('no-detail-spots')) f('note-missing', 'BUG', 'no-detail-spots');
  }
}
const modelIdOf = (s: any): string | null => s.assets.find((a: any) => a.kind === 'model')?.id ?? null;

export function build(slug: string, kind: Kind, aspect: string, seconds: number, workKey = 'normal', extra: Record<string, unknown> = {}) {
  const w = WORK[workKey]!;
  const photos = Array.from({ length: kind.photos ?? 0 }, (_, i) => `photo-${i + 1}`);
  const videos = Array.from({ length: kind.videos ?? 0 }, (_, i) => `video-${i + 1}`);
  return M.buildProjectFromTemplate(slug, {
    aspect, durationS: seconds, fps: FPS, hasModel: kind.hasModel, ...(kind.hasModel ? { modelAssetId: 'model' } : {}), photos, videos,
    title: w.title, creator: w.creator, partCount: kind.hasModel ? w.partCount ?? kind.info?.instances.length ?? null : null,
    hasBuildSteps: kind.steps, model: kind.info, ...(kind.music ? { musicAssetId: 'audio-1' } : {}), ...extra,
  });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** 다른 스크립트가 모델 · 점검만 가져다 쓸 때는 매트릭스를 돌리지 않는다 */
const main = process.argv[1]?.endsWith('media-template-audit.mts') ?? false;
if (main) {
const t0 = Date.now();
let builds = 0; let paths = 0;
const pathFail = (c: Omit<Ctx, 'path'> & { path: string }, detail: string) => note({ code: 'path-failed', cls: 'BUG', template: c.template, aspect: c.aspect, kind: c.kind.id, length: c.length, path: c.path, detail });

// 1. 만들기: 종류 × 템플릿 × 비율 × 길이
for (const kind of kinds) for (const slug of TEMPLATES) for (const aspect of ASPECTS) for (const len of lengthsOf(slug)) {
  if (kind.group === 'real' && len !== 20 && len !== DEFAULT_S[slug]) continue; // 실제 모델은 길이 둘만 (오래 걸린다)
  const r = build(slug, kind, aspect, len); builds++;
  audit(r.snapshot, { template: slug, aspect, kind, length: len, path: 'build' }, { notes: r.notes, requestedS: len });
}
// 2. 작품 정보 (제목 길이 · 없음)
for (const workKey of Object.keys(WORK)) for (const kid of ['steps', 'photos-3']) for (const slug of TEMPLATES) for (const aspect of ASPECTS) {
  const kind = kinds.find((k) => k.id === kid)!;
  const r = build(slug, kind, aspect, 20, workKey); builds++;
  audit(r.snapshot, { template: slug, aspect, kind: { ...kind, id: `${kid}/${workKey}` }, length: 20, path: `work:${workKey}` }, { notes: r.notes });
}
// 3. 사람의 경로 (합성 모델 steps · no-steps · 사진 3장, 20초)
for (const kid of ['steps', 'no-steps', 'photos-3', 'train']) {
  const kind = kinds.find((k) => k.id === kid)!;
  for (const aspect of ASPECTS) for (const from of TEMPLATES) {
    const base = build(from, kind, aspect, 20).snapshot;
    // 사람이 고친 것: 제목 글자 하나를 옮기고 · 배경 바꾸기 · 음원
    let edited = base;
    // 템플릿이 쓰지 않는 배경 = 사람이 고른 것
    const bg = QK.setBackground(edited, 'sky'); if (bg.ok) edited = bg.snapshot;
    const mus = QK.setMusic(edited, 'audio-1'); if (mus.ok) edited = mus.snapshot;
    // 사람이 쓴 글자 하나 (첫 장면 위쪽) — 템플릿을 바꿔도 같은 때 · 같은 글로 남아야 한다
    const own = M.createClip({ id: 'my-note', type: 'text', startFrame: 6, durationFrames: 30, box: { ...M.safeZoneRect(aspect), h: 0.05 }, text: { binding: 'custom', content: 'My own words' }, textStyle: { size: 40, weight: 500, color: '#ff8800', align: 'left' } });
    edited = { ...edited, tracks: [...edited.tracks, M.createTrack({ id: 'track-mine', type: 'text', name: 'Mine', zIndex: 20, clips: [own] })] };
    for (const to of TEMPLATES) {
      const c = { template: `${from}→${to}`, aspect, kind, length: 20, path: 'switch' };
      const r = STY.previewTemplateSwitchStyled(edited, to, { hasBuildSteps: kind.steps, model: kind.info }); paths++;
      audit(r.snapshot, c, { requestedS: 20 });
      if (!r.kept.includes('music')) pathFail(c, 'music not kept');
      const mine = r.snapshot.tracks.flatMap((t: { clips: { id: string; startFrame: number; text: { content: string } | null }[] }) => t.clips).find((x: { id: string }) => x.id === 'my-note');
      if (!r.kept.includes('text') || !mine || mine.startFrame !== 6 || mine.text?.content !== 'My own words') pathFail(c, 'own text not kept');
      if (r.snapshot.durationFrames !== edited.durationFrames) pathFail(c, `length changed ${edited.durationFrames}→${r.snapshot.durationFrames}`);
      if (r.snapshot.work.title !== edited.work.title) pathFail(c, 'work info changed');
      if (r.snapshot.scenes.some((sc: { environment: { background: string } }) => sc.environment.background !== 'sky')) pathFail(c, 'chosen background not kept');
      // 되돌리기 · 다시 하기
      let h = M.createHistory(edited); h = M.commit(h, r.snapshot); h = M.undo(h);
      if (h.present !== edited) pathFail(c, 'undo did not restore'); h = M.redo(h); if (h.present !== r.snapshot) pathFail(c, 'redo did not restore');
    }
    const c0 = { template: from, aspect, kind, length: 20 };
    // 비율 바꾸기 · 길이 바꾸기 · 스타일 · 보여주기용 조립 · 저장/불러오기 · 기본 → blank
    for (const to of ASPECTS) if (to !== aspect) { const r = QK.setAspect(base, to); paths++; if (r.ok) audit(r.snapshot, { ...c0, aspect: `${aspect}→${to}`, path: 'aspect' }); else pathFail({ ...c0, path: 'aspect' }, r.reason); }
    for (const sec of [10, 30]) { const r = QK.setLength(base, sec); paths++; if (r.ok) audit(r.snapshot, { ...c0, length: `20→${sec}`, path: 'length' }, { requestedS: sec }); else pathFail({ ...c0, path: `length ${sec}` }, r.reason); }
    for (const style of CFG.STYLE_SLUGS) { const r = STY.applyStyle(base, style); paths++; if (r.ok) audit(r.snapshot, { ...c0, path: `style:${style}` }, { requestedS: 20 }); else pathFail({ ...c0, path: `style:${style}` }, r.reason); }
    if (VB.canSetVisualBuild(base, kind.steps)) for (const on of [true, false]) {
      const r = VB.setVisualBuild(base, on, { hasBuildSteps: kind.steps }); paths++;
      if (r.ok) { audit(r.snapshot, { ...c0, path: `visual-build:${on}` }, { requestedS: 20 }); if (M.visualBuildOf(r.snapshot) !== on) pathFail({ ...c0, path: 'visual-build' }, 'switch did not stick'); }
      else pathFail({ ...c0, path: `visual-build:${on}` }, r.reason);
    }
    const blank = QK.previewTemplateSwitch(base, 'blank'); paths++; audit(blank.snapshot, { ...c0, path: 'blank' }, { requestedS: 20 });
    const round = M.validateSnapshot(JSON.parse(JSON.stringify(base))); paths++;
    if (!round.ok || !M.sameContent(round.snapshot, base)) pathFail({ ...c0, path: 'save-load' }, 'round trip changed the snapshot');
    // 편집기의 "이 장면에 템플릿 모습" (applyTemplateLook)
  }
}
const ms = Date.now() - t0;

// ── 묶어서 내기 ──
const key = (x: Finding) => `${x.code}|${x.cls}`;
const groups = new Map<string, Finding[]>();
for (const x of findings) { const k = key(x); const l = groups.get(k); if (l) l.push(x); else groups.set(k, [x]); }
const summary = [...groups.entries()].map(([k, l]) => {
  const [code, cls] = k.split('|');
  const uniq = (f: (x: Finding) => string) => [...new Set(l.map(f))];
  return { code, cls, count: l.length, templates: uniq((x) => x.template).slice(0, 12), aspects: uniq((x) => x.aspect), kinds: uniq((x) => x.kind).slice(0, 14), paths: uniq((x) => x.path).slice(0, 10), example: l[0]!.detail };
}).sort((a, b) => (a.cls < b.cls ? -1 : a.cls > b.cls ? 1 : b.count - a.count));
const out = { builds, paths, ms, kinds: kinds.map((k) => k.id), summary, findings };
const jsonOut = opt('--json'); if (jsonOut) writeFileSync(jsonOut, JSON.stringify(out, null, 1));
const md = [
  `Matrix: ${builds} builds + ${paths} path steps in ${(ms / 1000).toFixed(1)} s. Kinds: ${kinds.map((k) => k.id).join(', ')}.`, '',
  '| class | code | count | templates | aspects | kinds | paths | example |', '|---|---|---|---|---|---|---|---|',
  ...summary.map((x) => `| ${x.cls} | ${x.code} | ${x.count} | ${x.templates.join(' ')} | ${x.aspects.join(' ')} | ${x.kinds.join(' ')} | ${x.paths.join(' ')} | ${x.example.replace(/\|/g, '/').slice(0, 160)} |`),
].join('\n');
const mdOut = opt('--md'); if (mdOut) writeFileSync(mdOut, md); else console.log(md);
void sceneOfFrame; void RF;
}
