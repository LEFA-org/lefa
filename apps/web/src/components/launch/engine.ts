// 랜딩의 스크롤 진행: 장면 좌표 s(0~9, 그 뒤는 신청)를 구해 글 · 화면 창 · 사진 · 영상 틀을 옮기고 3D에 그리게 한다 (승인 시안 그대로).
// 요소는 LaunchHome이 data-lc 이름으로 그려 두고, 여기서는 모양(style · 글자)만 바꾼다. three는 쓰지 않는다 — 3D가 없어도 장면은 돈다
import type { Car3D } from './car3d';
import { LANDING, type Prices, type ScreenName } from './config';
import { clamp, ease, frameRect, lerp, mobile, PRESETS, R, slot, type PresetId, type Rect } from './layout';
import type { PartsFile } from './model';
import { SCREENS } from './screens';

/** 화면의 단추가 바꾸는 값 (LaunchHome이 쓰고 여기서 읽는다) */
export type Controls = { preset: PresetId; ratio: number; playing: boolean; clock: number; dragAz: number };
export type Assets = { parts: PartsFile; prices: Prices };

const N = 9;
const T = 0.26;
/** 움직임을 줄이면 장면마다 이 진행에 멈춰 보인다 */
const STILL_AT = [0, 0.4, 0.73, 0.4, 0.1, 0.65, 0.4, 0.4, 0.45];
const SPAN: [number, number][] = [[-0.12, 0.84], [0.88, 1.84], [1.88, 2.84], [2.88, 3.84], [3.88, 4.99], [5.0, 5.84], [5.88, 6.84], [6.88, 7.84], [7.88, 8.98]];
const win = (s: number, n: number) => clamp((s - SPAN[n]![0]) / (n === 5 ? 0.08 : 0.14)) * clamp((SPAN[n]![1] - s) / (n === 4 || n === 8 ? 0.07 : 0.12));
const PHOTO = [
  { at: [0.08, 0.06, 0.62], rot: -5 },
  { at: [0.62, 0.02, 0.34], rot: 6 },
  { at: [0.58, 0.55, 0.4], rot: -4 },
  { at: [0.04, 0.6, 0.36], rot: 7 },
] as const;

export function startLanding(root: HTMLElement, controls: { current: Controls }, onAssets: (a: Assets) => void): () => void {
  const q = <E extends HTMLElement = HTMLElement>(name: string) => root.querySelector<E>(`[data-lc="${name}"]`)!;
  const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-lc="${name}"]`)];
  const marks = all('mark'), layers = all('layer'), shots = all('shot'), segs = all('seg');
  const canvas = q<HTMLCanvasElement>('gl'), signup = q('signup'), header = q('header'), poster = q<HTMLImageElement>('poster');
  const frame = q('frame'), hud = q('hud'), bar = q('bar'), time = q('time'), stepno = q('stepno'), credit = q('credit'), cue = q('cue');
  const pframe = q('pframe'), pimg = pframe.querySelector('img')!, pbar = q('pbar'), ptime = q('ptime');
  const screen = (n: ScreenName | 'parts') => q(`screen-${n}`);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let car: Car3D | null = null, stopped = false, raf = 0;
  /* 조립 단계 표시: 부품이 앉는 차례는 단계 순서라 3D 없이도 셀 수 있다 */
  let order: number[] = [], steps: number[] = [];

  /* 열거나 새로고침하면 언제나 맨 위에서 시작한다 (뒤로가기 캐시 포함) */
  const toTop = () => window.scrollTo({ top: 0, behavior: 'instant' });
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  toTop();
  const restored = (e: PageTransitionEvent) => { if (e.persisted) toTop(); };
  addEventListener('pageshow', restored);

  const target = () => {
    const y = scrollY, H = innerHeight;
    const tops = marks.map((m) => m.offsetTop);
    tops.push(signup.offsetTop - H); /* 신청 폼이 화면에 들어오기 전에 고정된 것은 모두 물러난다 */
    if (y >= tops[N]!) return N + clamp((y - tops[N]!) / H);
    let i = 0; while (i < N - 1 && y >= tops[i + 1]!) i++;
    return i + clamp((y - tops[i]!) / (tops[i + 1]! - tops[i]!));
  };

  const box = (el: HTMLElement, r: Rect) => Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  const show = (el: HTMLElement, o: number) => { el.style.opacity = String(o); el.style.visibility = o > 0.01 ? 'visible' : 'hidden'; };

  /* 화면 그림은 가까워지면 받는다 */
  function picture(name: ScreenName, s: number, n: number) {
    const host = screen(name).firstElementChild as HTMLElement, img = host.firstElementChild as HTMLImageElement;
    const size = SCREENS[name][mobile() ? 'm' : 'd'];
    host.style.width = `${size.w}px`; host.style.height = `${size.h}px`;
    img.width = size.w; img.height = size.h;
    if (s > n - 2 && img.getAttribute('src') !== size.src) img.src = size.src;
    return host;
  }
  function screenRect(name: ScreenName | 'parts', hostW: number): Rect {
    const W = innerWidth, H = innerHeight;
    if (mobile()) return R(8, 196, W - 16, H - 196 - 34);
    /* 부품 · 스토리 화면은 제품과 같은 크기(1:1)로 보이도록 글을 위에 두고 넓게 */
    if (name === 'parts' || name === 'story') { const w = Math.min(hostW + 32, W - 48); return R((W - w) / 2, 172, w, H - 172 - 44); }
    const x = Math.max(372, W * 0.27);
    return R(x, 72, W - x - 28, H - 72 - 40);
  }
  function photoRect(): Rect {
    const W = innerWidth, H = innerHeight;
    if (mobile()) return R(12, 250, W - 24, H - 250 - 60);
    const x = Math.max(W * 0.4, 500);
    return R(x, 96, W - x - 40, H - 96 - 56);
  }

  let videoClock = 0;
  function place(s: number, reduce: boolean, now: number, dt: number) {
    const H = innerHeight, i = Math.floor(s), p = s - i;
    /* 부품 · 작품 · 촬영 방법 · 스토리 화면 창 */
    for (const [name, n] of [['parts', 4], ['work', 5], ['howto', 7], ['story', 8]] as const) {
      const el = screen(name);
      const host = name === 'parts' ? el.firstElementChild as HTMLElement : picture(name, s, n);
      if (name === 'parts') host.style.width = `${mobile() ? 358 : 1168}px`;
      const hostW = parseFloat(host.style.width);
      const sr = screenRect(name, hostW);
      const pad = mobile() ? 8 : 16;
      let scale = Math.min(1, (sr.w - pad * 2) / hostW);
      if ((name === 'work' || name === 'howto') && !mobile()) scale = Math.min(scale, (sr.h - pad * 2) / host.offsetHeight);
      const w = hostW * scale + pad * 2;
      box(el, R(sr.x + (sr.w - w) / 2, sr.y, w, sr.h));
      let o = win(s, n), y = 0;
      const full = host.offsetHeight * scale, room = sr.h - pad * 2;
      if (name === 'parts') {
        /* 제품 화면처럼 탭 맨 위(예상 금액)에서 시작해, 부품이 날아올 때 표로 내려간다 */
        const table = host.querySelector('.lf-ptable');
        const tableY = table ? table.getBoundingClientRect().top - host.getBoundingClientRect().top : 0;
        const down = i < 4 ? 0 : i > 4 ? 1 : ease((p - 0.19) / 0.13);
        y = Math.max(0, Math.min(tableY - (mobile() ? 68 : 56), Math.max(0, full - room))) * down;
      }
      if (name === 'work') o = clamp((s - 5.34) / 0.18) * clamp((5.86 - s) / 0.12);
      if (name === 'howto' && mobile()) y = Math.max(0, full - room) * ease((p - 0.2) / 0.5) * (i === 7 ? 1 : 0);
      if (name === 'story') y = Math.max(0, full - room) * (i < 8 ? 0 : i > 8 ? 1 : ease((p - 0.18) / 0.68));
      host.style.transform = `translate(${pad}px, ${pad - y}px) scale(${scale})`;
      if (name !== 'parts') el.style.height = `${Math.min(sr.h - (mobile() && (name === 'work' || name === 'story') ? 26 : 0), full + pad * 2)}px`;
      show(el, o);
    }
    /* 사진: 흩어져 있다가 작품 페이지의 표지로 */
    const pr = photoRect(), gather = i < 5 ? 0 : i > 5 ? 1 : ease((p - 0.28) / 0.28);
    const work = (screen('work').firstElementChild as HTMLElement).getBoundingClientRect(), cover = SCREENS.work[mobile() ? 'm' : 'd'].hero;
    const hero = R(work.x + work.width * cover.x, work.y + work.height * cover.y, work.width * cover.w, work.height * cover.h);
    const vis = clamp((s - 5.0) / 0.08) * clamp((5.64 - s) / 0.08);
    shots.forEach((el, n) => {
      const d = PHOTO[n]!, w = pr.w * d.at[2] * (mobile() ? 1.12 : 1), h = w * 0.75;
      const from = R(pr.x + (pr.w - w) * (d.at[0] / Math.max(0.01, 1 - d.at[2])), pr.y + (pr.h - h) * d.at[1], w, h);
      from.x = Math.min(from.x, pr.x + pr.w - w);
      const g = ease(gather * 1.3 - n * 0.1);
      box(el, R(lerp(from.x, hero.x, g), lerp(from.y, hero.y, g), lerp(from.w, hero.w, g), lerp(from.h, hero.h, g)));
      el.style.transform = `rotate(${d.rot * (1 - g)}deg) translateY(${reduce ? 0 : Math.sin(now / 1100 + n * 1.7) * 5 * (1 - g)}px)`;
      el.style.borderWidth = `${8 * (1 - g)}px`;
      el.style.zIndex = String(4 - n);
      show(el, vis * (n === 0 ? 1 : 1 - ease((g - 0.7) / 0.3)));
    });
    /* 사진 → 영상: Detail Reveal처럼 전체에서 가까이 */
    const o = win(s, 6);
    const area = mobile() ? R(16, 214, innerWidth - 32, H - 214 - 116) : R(Math.max(innerWidth * 0.4, 500), 80, innerWidth - Math.max(innerWidth * 0.4, 500) - 40, H - 120);
    const fw = Math.min(area.w, area.h * 9 / 16), fh = fw * 16 / 9;
    box(pframe, R(area.x + (area.w - fw) / 2, area.y + (area.h - fh) / 2, fw, fh));
    show(pframe, o);
    videoClock = o > 0.01 && !reduce ? videoClock + dt : reduce ? 3.5 : 0;
    const t = videoClock % 7, z = t < 2 ? 0 : t < 5 ? ease((t - 2) / 1.6) : 1 - ease((t - 5) / 1.4);
    const iw = fw, ih = fw * 0.75;
    const zoom = lerp(1, 3.1, z), fx = lerp(0.5, 0.485, z), fy = lerp(0.5, 0.58, z);
    const cy = lerp(fh * 0.5, fh * 0.48, z);
    Object.assign(pimg.style, { width: `${iw * zoom}px`, height: `${ih * zoom}px`, left: `${fw / 2 - fx * iw * zoom}px`, top: `${cy - fy * ih * zoom}px` });
    pbar.style.transform = `scaleX(${t / 7})`;
    ptime.textContent = `0:0${Math.floor(t)} / 0:07`;
    const seg = t < 2 ? 0 : t < 5 ? 1 : 2;
    segs.forEach((e, n) => e.classList.toggle('lc-seg--on', n === seg));
  }

  let s = target(), last = performance.now();
  function tick(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const ctl = controls.current;
    const reduce = still.matches;
    let want = target();
    if (reduce) { const near = Math.min(N - 1, Math.floor(want + T / 2)); want = want >= N ? N + 1 : near + STILL_AT[near]!; s = want; }
    else { s += (want - s) * (1 - Math.exp(-dt * 8)); if (Math.abs(want - s) < 0.0004) s = want; }
    if (!reduce && ctl.playing) ctl.clock += dt;
    const preset = PRESETS[ctl.preset];
    if (reduce) ctl.clock = preset.dur * 0.3;
    ratio = reduce ? ctl.ratio : lerp(ratio, ctl.ratio, 1 - Math.exp(-dt * 10));

    const i = Math.min(N, Math.floor(s)), p = i === N ? clamp(s - N) : s - i;
    const k = i < 4 ? ease((p - (1 - T)) / T) : i === 4 ? ease((p - 0.93) / 0.07) : 0;
    place(s, reduce, now, dt);

    /* 영상 틀 (장면 3) */
    const fv = lerp(i === 3 ? 1 : 0, k > 0 ? (i + 1 === 3 ? 1 : 0) : i === 3 ? 1 : 0, k);
    const fr = frameRect(ratio), cl = ease((fv - 0.55) / 0.45);
    for (const el of [frame, hud]) {
      const grow = 1 + (1 - ease(fv)) * 0.35;
      box(el, R(fr.x - fr.w * (grow - 1) / 2, fr.y - fr.h * (grow - 1) / 2, fr.w * grow, fr.h * grow));
      show(el, cl);
    }
    frame.style.background = preset.bg; hud.style.color = preset.ink;
    bar.style.transform = `scaleX(${(ctl.clock % preset.dur) / preset.dur})`;
    time.textContent = `0:0${Math.floor(ctl.clock % preset.dur)} / 0:0${preset.dur}`;

    car?.draw({ i, p, k, s, clock: ctl.clock, preset: ctl.preset, ratio, dragAz: ctl.dragAz, still: reduce, frameAlpha: cl });
    /* 3D가 없으면(받는 중 · WebGL 없음) 정지 그림이 차의 자리에 */
    if (!car) {
      const r = i === 3 ? R(fr.x + fr.w * 0.07, fr.y + fr.h * 0.2, fr.w * 0.86, fr.h * 0.62) : slot(Math.min(i, 2));
      box(poster, r);
    }
    show(poster, car || s >= 3.88 ? 0 : 1);

    /* 조립 단계 숫자 */
    if (i === 2) {
      const back = clamp((p - 0.24) / 0.48), head = Math.floor(back * (order.length + 6));
      stepno.textContent = String(back <= 0 || !order.length ? 0 : steps.indexOf(order[Math.min(order.length - 1, head)]!) + 1);
    }

    /* 글 */
    layers.forEach((el, n) => {
      const o = win(s, n);
      el.style.opacity = String(o);
      el.style.transform = reduce ? '' : `translateY(${(1 - o) * (s < n + 0.4 ? 18 : -18)}px)`;
      el.toggleAttribute('data-off', o <= 0.01); // 안 보이는 장면의 단추는 누르거나 Tab으로 갈 수 없다 (글은 읽기 순서에 남는다)
    });

    header.classList.toggle('lc-header--solid', signup.getBoundingClientRect().top < 72);
    const photo = (s > 4.9 && s < 6.85) || (s > 7.86 && s < 9);
    credit.textContent = photo ? credit.dataset.photo! : credit.dataset.car!;
    credit.style.opacity = s < 3.85 || (s > 4.1 && s < 4.95) || (photo && s > 5.02 && s < 8.96) ? '1' : '0';
    cue.style.opacity = String(clamp(1 - s * 5));
    root.dataset.scene = s.toFixed(3);
    if (!stopped) raf = requestAnimationFrame(tick);
  }
  let ratio = controls.current.ratio;
  raf = requestAnimationFrame(tick);

  /* 끌어서 돌리기 */
  let dx: number | null = null;
  const down = (e: PointerEvent) => { if (s < 1.8) { dx = e.clientX; canvas.setPointerCapture(e.pointerId); } };
  const move = (e: PointerEvent) => { if (dx != null) { controls.current.dragAz -= (e.clientX - dx) * 0.01; dx = e.clientX; } };
  const up = () => { dx = null; };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  /* 자산 · 3D는 첫 화면(정지 그림)이 뜬 뒤에 */
  const load = async () => {
    const get = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} ${r.status}`); return r; };
    const [parts, prices] = await Promise.all([get(LANDING.parts).then((r) => r.json() as Promise<PartsFile>), get(LANDING.prices).then((r) => r.json() as Promise<Prices>)]);
    if (stopped) return;
    order = parts.instances.map((x) => x.step ?? 0).sort((a, b) => a - b);
    steps = [...new Set(order)];
    q('steps').textContent = q('steps').dataset.label!.replace('#', String(steps.length));
    onAssets({ parts, prices });
    const [{ createCar }, glb] = await Promise.all([import('./car3d'), get(LANDING.model).then((r) => r.arrayBuffer())]);
    if (stopped) return;
    const table = screen('parts');
    const found = new Map<string, HTMLImageElement>();
    const made = await createCar(canvas, glb, parts, {
      screen: table,
      picture: (key) => {
        let img = found.get(key);
        if (!img?.isConnected) { img = table.querySelector<HTMLImageElement>(`img[src="${LANDING.partImage(key.slice(0, key.lastIndexOf('-')), Number(key.slice(key.lastIndexOf('-') + 1)))}"]`) ?? undefined; if (img) { img.loading = 'eager'; found.set(key, img); } else found.delete(key); }
        return img ?? null;
      },
      more: () => table.querySelector<HTMLElement>('.lf-ptable__more button'),
    });
    if (stopped) { made.dispose(); return; }
    car = made;
    root.dataset.car = 'ready';
  };
  load().catch((e: unknown) => { root.dataset.car = 'off'; console.warn('landing 3D is off:', e); });

  return () => {
    stopped = true; cancelAnimationFrame(raf); car?.dispose(); car = null;
    removeEventListener('pageshow', restored);
    canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
  };
}
