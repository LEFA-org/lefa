// 랜딩의 3D 장면: 돌려보기 → 조립 → 영상 → 부품 표로 흩어지기 (승인 시안 그대로). LaunchHome이 동적 import한다
import * as THREE from 'three';
import { clamp, ease, frameRect, lerp, mobile, PRESETS, R, slot, type PresetId, type Rect } from './layout';
import { basis, FOV, loadItems, makeStage, type Item, type PartsFile, type Pose } from './model';

export type CarState = { i: number; p: number; k: number; clock: number; preset: PresetId; ratio: number; dragAz: number; still: boolean; s: number; frameAlpha: number };
/** 부품 화면(제품 부품 탭)에서 부품이 앉을 자리 */
export type PartsDom = { screen: HTMLElement; picture: (key: string) => HTMLImageElement | null; more: () => HTMLElement | null };

type Cam = { az: number; el: number; ppu: number; t: THREE.Vector3; x: number; y: number };
type View = { cam: Cam; part: (it: Item) => void; floor: number; grid?: boolean };

const TAN = Math.tan((FOV * Math.PI) / 360);
const A = 0.72;
const V = THREE.Vector3, Q = THREE.Quaternion;
const rnd = (n: number) => { const x = Math.sin(n * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x); };

export async function createCar(canvas: HTMLCanvasElement, glb: ArrayBuffer, parts: PartsFile, dom: PartsDom) {
  const { renderer, scene, camera, floor, floorMat } = makeStage(canvas, Math.min(devicePixelRatio, 2));
  const items = await loadItems(scene, glb, parts);

  /* 조립 순서 · 가운데 · 흩어진 자리 */
  const order = [...items].sort((a, b) => a.inst.step! - b.inst.step! || a.home.p.y - b.home.p.y);
  const nth = new Map(order.map((it, n) => [it.k, n]));
  const centre = new THREE.Box3(); items.forEach((i) => centre.expandByPoint(i.home.p)); const mid = centre.getCenter(new V());
  const scatter: Pose[] = [];
  items.forEach((it) => {
    const d = it.home.p.clone().sub(mid); d.y = 0; if (d.length() < 1) d.set(rnd(it.k) - 0.5, 0, rnd(it.k + 5) - 0.5);
    d.normalize();
    const p = it.home.p.clone().addScaledVector(d, 28 + rnd(it.k + 1) * 30);
    p.y += 24 + rnd(it.k + 2) * 62;
    const q = new Q().setFromEuler(new THREE.Euler((rnd(it.k + 3) - 0.5) * 1.6, (rnd(it.k + 4) - 0.5) * 2.6, (rnd(it.k + 6) - 0.5) * 1.6)).multiply(it.home.q);
    scatter[it.k] = { p, q, s: it.home.s };
  });
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3(); items.forEach((it) => box.expandByObject(it.g));
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => new V(n & 1 ? box.max.x : box.min.x, n & 2 ? box.max.y : box.min.y, n & 4 ? box.max.z : box.min.z));

  /* 부품 묶음(부품 번호 · 색) = 부품 표의 한 줄 */
  const groupOf = new Map<number, { key: string; gi: number }>(); const sizes = new Map<string, number>();
  for (const it of items) {
    const key = `${it.part.designation}-${it.color.code}`; const gi = sizes.get(key) ?? 0;
    groupOf.set(it.k, { key, gi }); sizes.set(key, gi + 1);
  }

  /* 조립된 차가 rect 안에 꽉 차도록: 바닥판 모서리를 화면 축에 투영해 잰다 */
  function fit(rect: Rect, az: number, el: number, zoom = 1, tight = false): Cam {
    const { r, u } = basis(az, el);
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const p of corners) { const x = p.dot(r), y = p.dot(u); a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
    const cen = corners[0]!.clone().add(corners[7]!).multiplyScalar(0.5);
    /* 도는 동안 크기가 출렁이지 않게, 너비는 대각선 길이로 잰다 */
    const w = Math.max(b - a, tight ? 70 : 84), h = Math.max(d - c, 62);
    return { az, el, ppu: Math.min(rect.w / w, rect.h / h) * zoom, t: cen, x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  }
  const mix = (it: Item, a: Pose, b: Pose, t: number) => { it.p.lerpVectors(a.p, b.p, t); it.q.slerpQuaternions(a.q, b.q, t); it.s.lerpVectors(a.s, b.s, t); };
  const home = (it: Item) => mix(it, it.home, it.home, 0);

  /* 장면 i의 모습 (p: 그 장면 안 진행 0~1) */
  function view(i: number, p: number, st: CarState): View {
    const { dragAz } = st;
    if (i === 0) return { cam: fit(slot(0), A + p * 0.5 + dragAz, 0.36), part: home, floor: 0.2 };
    if (i === 1) return { cam: fit(slot(1), A + 0.5 + ease(p / 0.85) * Math.PI * 1.75 + dragAz, lerp(0.36, 0.55, Math.sin(clamp(p) * Math.PI))), part: home, floor: 0.2 };
    if (i === 2) {
      const out = ease(p / 0.2), back = clamp((p - 0.24) / 0.48);
      const head = back * (order.length + 6);
      const cam = fit(slot(2), A + 0.5 + Math.PI * 1.75 + p * 0.55, 0.46, lerp(1, 0.64, out * (1 - ease((back - 0.55) / 0.45))));
      cam.t = cam.t.clone(); cam.t.y += 16 * out * (1 - back);
      return { cam, floor: 0.2 * (1 - out * (1 - back)), part: (it) => {
        const k = ease((head - nth.get(it.k)!) / 6);
        mix(it, it.home, scatter[it.k]!, out * (1 - k));
        it.p.y += Math.sin(k * Math.PI) * 8;
      } };
    }
    if (i === 3) {
      const pr = PRESETS[st.preset], u = (st.clock % pr.dur) / pr.dur, sh = pr.shot(u), f = frameRect(st.ratio);
      const m = R(f.x + f.w * 0.07, f.y + f.h * 0.2, f.w * 0.86, f.h * 0.62);
      return { cam: fit(m, sh.az, sh.el, sh.zoom, true), part: home, floor: st.preset === 'dark' ? 0.5 : 0.28 };
    }
    if (i === 4) {
      const W = innerWidth, H = innerHeight;
      const cam: Cam = { az: 0.62, el: 0.62, ppu: 3, t: mid, x: W / 2, y: H / 2 };
      const { r, u, f } = basis(cam.az, cam.el);
      const clip = dom.screen.getBoundingClientRect();
      const more = dom.more();
      return { cam, floor: 0, grid: true, part: (it) => {
        const k = ease((p - 0.23 - (nth.get(it.k)! / items.length) * 0.07) / 0.11);
        /* 날아오기 전: 화면 밖(왼쪽 · 오른쪽 · 아래) — 위의 예상 금액을 가리지 않는다 */
        const side = it.k % 3, sx = side === 0 ? -80 : side === 1 ? W + 80 : W * rnd(it.k + 11), sy = side === 2 ? H + 90 : H * (0.35 + rnd(it.k + 12) * 0.65);
        const g = groupOf.get(it.k)!;
        const pic = dom.picture(g.key);
        const el = pic ?? more;
        const b = el ? el.getBoundingClientRect() : clip;
        const tx = b.x + b.width / 2, ty = b.y + b.height / 2;
        const x = lerp(sx, tx, k), y = lerp(sy, ty, k) - Math.sin(k * Math.PI) * 40;
        const diag = Math.hypot(it.size.x, it.size.y, it.size.z);
        const big = 54 * clamp(Math.pow(diag / 60, 0.4), 0.55, 1.1), small = b.height * 1.12;
        let px = lerp(big, small, k);
        /* 행에 앉으면 제품 화면의 부품 그림으로 바뀐다 */
        const ready = !!pic && pic.complete && pic.naturalWidth > 0;
        if (pic && g.gi === 0) pic.style.opacity = String(st.still ? 1 : ease((k - 0.82) / 0.18));
        if (!pic) px *= 1 - ease((k - 0.75) / 0.25);
        else if (ready || g.gi > 0) px *= 1 - ease((k - 0.85) / 0.15);
        /* 화면 창 밖으로 나간 행의 부품은 숨긴다 */
        if (k >= 1 && (ty < clip.y + 8 || ty > clip.bottom - 8)) px = 0;
        it.p.copy(cam.t).addScaledVector(r, (x - W / 2) / cam.ppu).addScaledVector(u, -(y - H / 2) / cam.ppu).addScaledVector(f, (1 - k) * rnd(it.k) * 40 + k * 2);
        it.q.copy(scatter[it.k]!.q).slerp(it.home.q, k);
        it.s.copy(it.home.s).multiplyScalar(px / (diag * cam.ppu));
      } };
    }
    return { cam: fit(slot(0), A, 0.36), part: (it) => it.s.setScalar(0), floor: 0 };
  }

  const P = new V(), Qa = new Q(), Sa = new V();
  function draw(st: CarState) {
    const { i, p, k, s } = st;
    canvas.style.visibility = s < 5 ? '' : 'hidden'; /* 차는 부품 장면에서 끝난다 */
    if (s >= 5) return;
    const a = view(i, p, st), b = k > 0 ? view(i + 1, 0, st) : null;
    for (const it of items) {
      a.part(it);
      if (b) {
        P.copy(it.p); Qa.copy(it.q); Sa.copy(it.s);
        b.part(it);
        const d = (nth.get(it.k)! / items.length) * 0.35, kk = ease((k - d) / (1 - 0.35));
        it.p.lerpVectors(P, it.p, kk); it.q.slerpQuaternions(Qa, it.q, kk); it.s.lerpVectors(Sa, it.s, kk);
        if (a.grid || b.grid) it.p.y += Math.sin(kk * Math.PI) * 18;
      }
      it.g.position.copy(it.p); it.g.quaternion.copy(it.q); it.g.scale.copy(it.s);
    }
    /* 카메라 */
    const c = a.cam; let cam = c;
    if (b) {
      const n = b.cam; let d = (n.az - c.az) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
      cam = { az: c.az + d * k, el: lerp(c.el, n.el, k), ppu: Math.exp(lerp(Math.log(c.ppu), Math.log(n.ppu), k)), t: c.t.clone().lerp(n.t, k), x: lerp(c.x, n.x, k), y: lerp(c.y, n.y, k) };
    }
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * renderer.getPixelRatio()) || canvas.height !== Math.round(H * renderer.getPixelRatio())) renderer.setSize(W, H, false);
    const dist = H / 2 / (cam.ppu * TAN);
    camera.aspect = W / H; camera.near = Math.max(1, dist - 900); camera.far = dist + 1200;
    camera.position.copy(basis(cam.az, cam.el).f).multiplyScalar(dist).add(cam.t); camera.lookAt(cam.t);
    camera.setViewOffset(W, H, W / 2 - cam.x, H / 2 - cam.y, W, H);
    floorMat.opacity = (b ? lerp(a.floor, b.floor, k) : a.floor) * 0.75;
    floor.visible = floorMat.opacity > 0.005;
    renderer.render(scene, camera);
    /* 영상 안에서는 프레임 밖으로 나간 부분을 잘라, 진짜 화면처럼 */
    const cl = st.frameAlpha, fr = frameRect(st.ratio);
    canvas.style.clipPath = cl > 0.001 ? `inset(${fr.y * cl}px ${(W - fr.x - fr.w) * cl}px ${(H - fr.y - fr.h) * cl}px ${fr.x * cl}px round ${20 * cl}px)` : '';
    canvas.style.cursor = !mobile() && s < 1.8 ? 'grab' : 'default';
  }

  return { draw, dispose: () => renderer.dispose() };
}
export type Car3D = Awaited<ReturnType<typeof createCar>>;
