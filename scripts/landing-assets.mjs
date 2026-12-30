// 랜딩의 정적 자산을 다시 만든다 (apps/web/public/landing/sample-car): car.ldr → litor-pack → model.glb · parts.json · manifest.json,
// 그리고 랜딩과 같은 재질 · 빛(components/launch/model.ts)으로 구운 부품 그림(parts/*.webp) · 첫 화면의 정지 그림(poster.webp).
// prices.json은 손대지 않는다 (저장해 둔 시세 — 갱신할 때 손으로 고친다). screens/*.webp는 실제 LEFA 화면을 찍은 것이라 여기서 만들지 않는다.
//   node scripts/landing-assets.mjs        (LITOR_PACK_BIN · LANDING_MODEL로 바꿀 수 있다)
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const web = join(root, 'apps/web');
const out = join(web, 'public/landing/sample-car');
const model = process.env.LANDING_MODEL ?? join(homedir(), 'ldraw/models/car.ldr');
const pack = process.env.LITOR_PACK_BIN ?? join(root, '../litor/target/release/litor-pack');

const tmp = mkdtempSync(join(tmpdir(), 'lefa-landing-'));
execFileSync(pack, [model, '-o', tmp, '--name', 'Sample Car'], { stdio: 'inherit' });
mkdirSync(join(out, 'parts'), { recursive: true });
for (const f of ['model.glb', 'parts.json', 'manifest.json']) copyFileSync(join(tmp, f), join(out, f));

// 랜딩의 모델 코드를 그대로 묶어 브라우저(GPU)에서 그린다
const { build } = await import(pathToFileURL(createRequire(join(web, 'package.json')).resolve('vite')).href);
const entry = join(tmp, 'render.ts');
writeFileSync(entry, `
import * as THREE from '${join(web, 'node_modules/three')}';
import { basis, FOV, loadItems, makeStage } from '${join(web, 'src/components/launch/model.ts')}';
window.render = async (glb64, parts) => {
  const glb = Uint8Array.from(atob(glb64), (c) => c.charCodeAt(0)).buffer;
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const { renderer, scene, camera, floor, floorMat } = makeStage(canvas, 1);
  const items = await loadItems(scene, glb, parts);
  scene.updateMatrixWorld(true);
  const shot = (shown, W, H, az, el, margin, shadow) => {
    const box = new THREE.Box3(); for (const it of items) { it.g.visible = shown(it); if (it.g.visible) box.expandByObject(it.g); }
    const t = box.getCenter(new THREE.Vector3()), { f, r, u } = basis(az, el);
    let w = 0, h = 0;
    for (let n = 0; n < 8; n++) { const p = new THREE.Vector3(n & 1 ? box.max.x : box.min.x, n & 2 ? box.max.y : box.min.y, n & 4 ? box.max.z : box.min.z).sub(t); w = Math.max(w, Math.abs(p.dot(r)) * 2); h = Math.max(h, Math.abs(p.dot(u)) * 2); }
    const ppu = Math.min(W / w, H / h) * margin, dist = H / 2 / (ppu * Math.tan(FOV * Math.PI / 360));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.near = Math.max(1, dist - 900); camera.far = dist + 1200;
    camera.position.copy(f).multiplyScalar(dist).add(t); camera.lookAt(t); camera.updateProjectionMatrix();
    floor.visible = shadow; floor.position.y = box.min.y - 0.05; floorMat.opacity = 0.15;
    renderer.render(scene, camera);
    return canvas.toDataURL('image/webp', 0.9).split(',')[1];
  };
  const thumbs = {};
  for (const it of items) {
    const key = it.part.designation + '-' + it.color.code;
    thumbs[key] ??= shot((o) => o === it, 96, 96, -0.7, 0.55, 0.88, false);
  }
  return { thumbs, poster: shot(() => true, 1200, 900, 0.72, 0.36, 0.94, true) };
};
`);
const built = await build({ configFile: false, root: web, logLevel: 'error', resolve: { alias: [{ find: /^@lefa\/viewer\/(.*)$/, replacement: join(root, 'packages/viewer/src') + '/$1.ts' }] },
  build: { write: false, minify: false, lib: { entry, formats: ['iife'], name: 'render' } } });
const code = (Array.isArray(built) ? built[0] : built).output[0].code;
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await b.newPage();
page.on('pageerror', (e) => console.error(e.message));
await page.setContent('<!doctype html><body></body>');
await page.addScriptTag({ content: code });
const { thumbs, poster } = await page.evaluate(([g, p]) => window.render(g, p), [readFileSync(join(out, 'model.glb')).toString('base64'), JSON.parse(readFileSync(join(out, 'parts.json'), 'utf8'))]);
await b.close();
for (const [k, v] of Object.entries(thumbs)) writeFileSync(join(out, 'parts', `${k}.webp`), Buffer.from(v, 'base64'));
writeFileSync(join(out, 'poster.webp'), Buffer.from(poster, 'base64'));
rmSync(tmp, { recursive: true, force: true });
console.log(`landing assets: ${Object.keys(thumbs).length} part pictures → ${out}`);
