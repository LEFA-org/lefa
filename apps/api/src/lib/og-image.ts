// 공유 카드 (S1 · SHW-03 · Figma D1 SC01 · SC02 · SC03): 1200×630 PNG를 서버에서 그린다 — sharp(libvips)로 사진을 자르고 글자는 Pango로 (헤드리스 브라우저 없이).
// 왼쪽 560은 글자(로고 · 배지 · 제목 · 만든 사람 · 주소), 오른쪽 640은 사진(작품은 표지, 프로필은 작품 표지 모음). 사진이 없으면 빈 자리를 그렇다고 말한다 (SC03).
// 운영 서버가 작아서(2 vCPU · 1.9GB) 한 번에 하나만 그리고, 그린 것은 메모리에 잠깐 둔다. 같은 입력이면 같은 ETag — 다시 그리지 않는다
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import sharp, { type OverlayOptions } from 'sharp';
import { sharedState } from './shared-state';

export const OG_W = 1200, OG_H = 630;
/** 그림이 바뀌면 올린다 — ETag · 캐시가 함께 바뀐다 */
const VERSION = 2;
const SPLIT = 560, PAD = 56, TEXT_W = SPLIT - PAD * 2;
const C = { bg: '#0a0a0a', panel: '#1f1f1f', tile: '#141414', white: '#f5f5f5', soft: '#c8c8c8', mute: '#9a9a9a', chip: '#262626', chipText: '#d4d4d4', okBg: '#173a24', okText: '#8fd6a6', face: '#3a2418', faceText: '#e0875c' };

sharp.concurrency(1); // 그림 하나에 스레드 하나 (web · api · worker · Postgres가 같은 서버에 있다)
sharp.cache(false);   // libvips 캐시 대신 아래의 PNG 캐시만

type Weight = 'bold' | 'medium' | 'regular';
const font = (() => {
  const require = createRequire(import.meta.url);
  const at = (w: string) => { try { return require.resolve(`wanted-sans/fonts/ttf/WantedSans-${w}.ttf`); } catch { return undefined; } };
  return { bold: at('Bold'), medium: at('Medium'), regular: at('Regular') } satisfies Record<Weight, string | undefined>;
})();
const FACE: Record<Weight, string> = { bold: 'Bold', medium: 'Medium', regular: 'Regular' };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&${({ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": 'apos' } as Record<string, string>)[c]};`);
// 로고 (components/Logo.tsx와 같은 모양)
const LOGO = '<path d="M3.1 1.6c0-.9.9-1.5 1.7-1.1l3.6 1.8c.4.2.7.6.7 1.1V18.9c0 .6-.5 1.1-1.1 1.1H4.2c-.6 0-1.1-.5-1.1-1.1V1.6Z" fill="#cc3e33"/><circle cx="14.8" cy="16" r="4" fill="#e05a52"/>';
const box = (w: number, h: number, body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);
const logo = (size: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 20 20">${LOGO}</svg>`);
const rect = (w: number, h: number, fill: string, r = 0) => box(w, h, `<rect width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`);
const roundMask = (w: number, h: number, r: number) => box(w, h, `<rect width="${w}" height="${h}" rx="${r}"/>`);

type Text = { input: Buffer; width: number; height: number };
/** 글자 한 덩이 (줄바꿈은 width 안에서). 못 그리면 null — 카드는 글자 없이라도 나간다 */
async function text(s: string, o: { size: number; weight: Weight; color: string; width: number }): Promise<Text | null> {
  if (!s.trim()) return null;
  const file = font[o.weight];
  const { data, info } = await sharp({ text: { text: `<span foreground="${o.color}">${esc(s)}</span>`, font: `Wanted Sans ${FACE[o.weight]} ${o.size}`, ...(file ? { fontfile: file } : {}), width: o.width, rgba: true, wrap: 'word-char', spacing: Math.round(o.size * 0.18) } })
    .png().toBuffer({ resolveWithObject: true });
  return { input: data, width: info.width, height: info.height };
}
/** 정한 높이(줄 수)를 넘으면 낱말 단위로 줄이고 … 를 붙인다 */
async function fitted(s: string, o: Parameters<typeof text>[1] & { maxHeight: number }): Promise<Text | null> {
  let cur = s.trim().replace(/\s+/g, ' ').slice(0, 140);
  for (let i = 0; i < 12; i++) {
    const r = await text(cur, o);
    if (!r || r.height <= o.maxHeight) return r;
    const cut = cur.replace(/…$/, '');
    const words = cut.split(' ');
    cur = `${(words.length > 2 ? words.slice(0, -1).join(' ') : cut.slice(0, Math.max(1, Math.floor(cut.length * 0.8)))).replace(/[\s,.;:–—-]+$/, '')}…`;
  }
  return text(cur.slice(0, 20), o);
}

/** 사진을 w×h로 (가운데를 남긴다), r이 있으면 모서리를 둥글게. 못 읽으면 null */
async function fit(bytes: Buffer | null, w: number, h: number, r = 0): Promise<Buffer | null> {
  if (!bytes) return null;
  try {
    const s = sharp(bytes, { failOn: 'none' }).rotate().resize(w, h, { fit: 'cover', position: 'centre' });
    return r ? await s.composite([{ input: roundMask(w, h, r), blend: 'dest-in' }]).png().toBuffer() : await s.toBuffer();
  } catch { return null; }
}
/** 동그란 얼굴: 사진, 없으면 이름 첫 글자 */
async function face(bytes: Buffer | null, initial: string, size: number): Promise<Buffer> {
  const photo = await fit(bytes, size, size, size / 2);
  if (photo) return photo;
  const ch = await text(initial.toUpperCase() || '?', { size: Math.round(size * 0.42), weight: 'medium', color: C.faceText, width: size });
  return sharp(box(size, size, `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${C.face}"/>`))
    .composite(ch ? [{ input: ch.input, left: Math.max(0, Math.round((size - ch.width) / 2)), top: Math.max(0, Math.round((size - ch.height) / 2)) }] : []).png().toBuffer();
}

/** 작은 배지 한 줄 (Buildable · 3D · 2,412 pieces …). tone ok = 초록 */
async function chips(list: { label: string; ok?: boolean }[]): Promise<{ layers: (top: number) => OverlayOptions[]; height: number }> {
  const H = 26, padX = 9; const parts: { w: number; bg: Buffer; t: Text | null }[] = [];
  for (const c of list) {
    const t = await text(c.label, { size: 13, weight: 'medium', color: c.ok ? C.okText : C.chipText, width: 300 });
    const w = (t?.width ?? 0) + padX * 2;
    parts.push({ w, bg: rect(w, H, c.ok ? C.okBg : C.chip, 6), t });
  }
  return {
    height: list.length ? H : 0,
    layers: (top) => { let x = PAD; return parts.flatMap((p) => { const l: OverlayOptions[] = [{ input: p.bg, left: x, top }, ...(p.t ? [{ input: p.t.input, left: x + padX, top: top + Math.round((H - p.t.height) / 2) }] : [])]; x += p.w + 8; return l; }); },
  };
}

/** 왼쪽 글자 칸: 위에 로고, 가운데에 배지 · 제목 · 만든 사람(· 소개), 아래에 주소 */
async function textColumn(o: { chips: { label: string; ok?: boolean }[]; title: string; avatar: Buffer | null; initial: string; byline: string; bio?: string; url: string }): Promise<OverlayOptions[]> {
  const word = await text('Lefa', { size: 22, weight: 'medium', color: C.white, width: 200 });
  const top: OverlayOptions[] = [{ input: logo(22), left: PAD, top: 58 }, ...(word ? [{ input: word.input, left: PAD + 36, top: 69 - Math.round(word.height / 2) }] : [])];
  const row = await chips(o.chips);
  const title = await fitted(o.title, { size: 38, weight: 'bold', color: C.white, width: TEXT_W, maxHeight: 150 });
  const by = await fitted(o.byline, { size: 18, weight: 'medium', color: C.soft, width: TEXT_W - 42, maxHeight: 28 });
  const bio = o.bio ? await fitted(o.bio, { size: 16, weight: 'regular', color: C.soft, width: TEXT_W, maxHeight: 52 }) : null;
  const url = await fitted(o.url, { size: 16, weight: 'medium', color: C.mute, width: TEXT_W, maxHeight: 26 });
  const gap = 16;
  const block = row.height + (row.height ? gap : 0) + (title?.height ?? 0) + gap + 32 + (bio ? gap + bio.height : 0);
  let y = Math.round((OG_H - block) / 2) + 10;
  const mid: OverlayOptions[] = [];
  if (row.height) { mid.push(...row.layers(y)); y += row.height + gap; }
  if (title) { mid.push({ input: title.input, left: PAD - 2, top: y }); y += title.height + gap; }
  mid.push({ input: await face(o.avatar, o.initial, 32), left: PAD, top: y });
  if (by) mid.push({ input: by.input, left: PAD + 42, top: y + Math.round((32 - by.height) / 2) });
  y += 32;
  if (bio) mid.push({ input: bio.input, left: PAD, top: y + gap });
  return [...top, ...mid, ...(url ? [{ input: url.input, left: PAD, top: OG_H - 56 - url.height }] : [])];
}

/** 사진이 없을 때의 오른쪽: 상자 그림과 한 줄 (SC03) */
async function noPhoto(caption: string): Promise<OverlayOptions[]> {
  const tile = 128, cx = SPLIT + (OG_W - SPLIT) / 2;
  const icon = box(tile, tile, `<rect width="${tile}" height="${tile}" rx="28" fill="${C.tile}"/><g transform="translate(34 34) scale(2.5)" fill="none" stroke="${C.white}" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></g>`);
  const t = await text(caption, { size: 18, weight: 'medium', color: C.mute, width: 600 });
  const top = Math.round((OG_H - tile - 24 - (t?.height ?? 0)) / 2);
  return [{ input: rect(OG_W - SPLIT, OG_H, C.panel), left: SPLIT, top: 0 }, { input: icon, left: Math.round(cx - tile / 2), top },
    ...(t ? [{ input: t.input, left: Math.round(cx - t.width / 2), top: top + tile + 24 }] : [])];
}

const base = () => sharp({ create: { width: OG_W, height: OG_H, channels: 3, background: C.bg } });
// 사진이 있으면 256색으로 줄여 가볍게(약 300KB). 사진이 없으면 색이 적어 그대로도 작다
const png = (layers: OverlayOptions[], photo: boolean) => base().composite(layers).png(photo ? { palette: true, quality: 90, effort: 4 } : { compressionLevel: 9 }).toBuffer();

export type WorkCard = { title: string; by: string; avatar: Buffer | null; cover: Buffer | null; buildable: boolean; has3d: boolean; pieces: number | null; url: string };
export type ProfileCard = { name: string; handle: string | null; place: string | null; bio: string; avatar: Buffer | null; works: number; covers: Buffer[]; url: string };

const initialOf = (s: string) => [...s.trim()][0] ?? '';

/** 작품 카드 (SC01 · SC03): 왼쪽에 배지 · 제목 · 만든 사람 · 주소, 오른쪽에 표지. 표지가 없으면 "3D model · no photo yet" / "No photo yet" */
export async function workCard(c: WorkCard): Promise<Buffer> {
  const cover = await fit(c.cover, OG_W - SPLIT, OG_H);
  const badges = [c.buildable ? { label: 'Buildable', ok: true } : null, c.has3d ? { label: '3D' } : null, c.pieces ? { label: `${c.pieces.toLocaleString('en-US')} ${c.pieces === 1 ? 'piece' : 'pieces'}` } : null,
    !c.buildable ? { label: 'Showcase' } : null].filter((x): x is { label: string; ok?: boolean } => !!x);
  const left = await textColumn({ chips: badges, title: c.title, avatar: c.avatar, initial: initialOf(c.by), byline: c.by, url: c.url });
  const right = cover ? [{ input: cover, left: SPLIT, top: 0 }] : await noPhoto(c.has3d ? '3D model · no photo yet' : 'No photo yet');
  return png([...right, ...left], !!cover);
}

/** 프로필 카드 (SC02): 왼쪽에 작품 수 · 이름 · @핸들 · 나라 · 소개 · 주소, 오른쪽에 작품 표지를 두 줄로 엇갈려 */
export async function profileCard(c: ProfileCard): Promise<Buffer> {
  const left = await textColumn({ chips: c.works ? [{ label: `${c.works.toLocaleString('en-US')} ${c.works === 1 ? 'work' : 'works'}` }] : [], title: c.name, avatar: c.avatar, initial: initialOf(c.name),
    byline: [c.handle ? `@${c.handle}` : null, c.place].filter(Boolean).join(' · '), bio: c.bio, url: c.url });
  const tiles: OverlayOptions[] = [];
  if (c.covers.length >= 2) {
    const colW = Math.round((OG_W - SPLIT - 8) / 2), h = 238;
    for (const [i, bytes] of c.covers.slice(0, 6).entries()) {
      const col = i % 2, row = Math.floor(i / 2);
      const img = await fit(bytes, colW, h, 12);
      if (img) tiles.push({ input: img, left: SPLIT + col * (colW + 8), top: (col ? 56 : 0) + row * (h + 8) });
    }
  } else if (c.covers.length === 1) {
    const img = await fit(c.covers[0]!, OG_W - SPLIT, OG_H);
    if (img) tiles.push({ input: img, left: SPLIT, top: 0 });
  }
  // 작품 사진이 없으면 큰 얼굴
  const right = tiles.length ? tiles : [{ input: rect(OG_W - SPLIT, OG_H, C.panel), left: SPLIT, top: 0 }, { input: await face(c.avatar, initialOf(c.name), 200), left: SPLIT + 220, top: 215 }];
  return png([...right, ...left], tiles.length > 0); // 엇갈린 표지의 아래쪽은 카드 밖으로 잘린다
}

/** 사이트 기본 카드 (랜딩 · 볼 수 없는 작품 · 없는 프로필) */
export async function defaultCard(): Promise<Buffer> {
  const word = await text('Lefa', { size: 120, weight: 'bold', color: C.white, width: 800 });
  const line = await text('Show your build the way you built it.', { size: 44, weight: 'medium', color: C.soft, width: 1000 });
  const mark = 132, left = 96; const top = Math.round((OG_H - mark - 40 - (line?.height ?? 0)) / 2);
  const layers: OverlayOptions[] = [{ input: logo(mark), left, top }];
  if (word) layers.push({ input: word.input, left: left + mark + 28, top: top + Math.round((mark - word.height) / 2) });
  if (line) layers.push({ input: line.input, left: left + 4, top: top + mark + 40 });
  return png(layers, false);
}

// ── 그린 것 두기: 같은 입력(key)이면 같은 PNG. 한 번에 하나만 그린다
// 기다리는 것이 너무 많으면(크롤러가 한꺼번에 몰리면) 그리지 않고 OgBusy — 부르는 쪽이 기본 카드로 답한다
const MAX_CACHED = 64, MAX_WAITING = 8;
const cache = new Map<string, Buffer>();
// 줄(Promise 사슬)은 요청 사이에 나누지 않는다 — 이 파일은 Node 전용이지만(Workers에서는 컨테이너가 그린다) 같은 규칙으로 둔다 (lib/shared-state)
const line = sharedState('og-queue', () => ({ queue: Promise.resolve() as Promise<unknown>, waiting: 0 }));

export class OgBusy extends Error {}
/** Workers 구현(platform/og-image.workers.ts)이 던진다 — 여기(Node)서는 그릴 수 있으므로 던지지 않는다. 두 구현의 내보내기를 같게 맞추려고 둔다 */
export class OgUnavailable extends Error {}
export const ogTag = (key: string) => `"og${VERSION}-${createHash('sha1').update(key).digest('base64url').slice(0, 20)}"`;

export async function cachedCard(key: string, draw: () => Promise<Buffer>): Promise<Buffer> {
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const q = line();
  if (q.waiting >= MAX_WAITING) throw new OgBusy();
  q.waiting++;
  const run = q.queue.then(draw, draw).finally(() => { q.waiting--; });
  q.queue = run.catch(() => undefined);
  const out = await run;
  cache.set(key, out);
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
  return out;
}
