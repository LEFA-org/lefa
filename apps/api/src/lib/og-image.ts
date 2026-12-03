// 공유 카드 (S1 · SHW-03): 1200×630 PNG를 서버에서 그린다 — sharp(libvips)로 사진을 자르고 글자는 Pango로 (헤드리스 브라우저 없이).
// 운영 서버가 작아서(2 vCPU · 1.9GB) 한 번에 하나만 그리고, 그린 것은 메모리에 잠깐 둔다. 같은 입력이면 같은 ETag — 다시 그리지 않는다
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import sharp, { type OverlayOptions, type Sharp } from 'sharp';

export const OG_W = 1200, OG_H = 630;
/** 그림이 바뀌면 올린다 — ETag · 캐시가 함께 바뀐다 */
const VERSION = 1;

sharp.concurrency(1); // 그림 하나에 스레드 하나 (web · api · worker · Postgres가 같은 서버에 있다)
sharp.cache(false);   // libvips 캐시 대신 아래의 PNG 캐시만

const font = (() => {
  const require = createRequire(import.meta.url);
  const at = (w: string) => { try { return require.resolve(`wanted-sans/fonts/ttf/WantedSans-${w}.ttf`); } catch { return undefined; } };
  return { bold: at('Bold'), medium: at('Medium') };
})();

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&${({ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": 'apos' } as Record<string, string>)[c]};`);
// 로고 (components/Logo.tsx와 같은 모양)
const LOGO = '<path d="M3.1 1.6c0-.9.9-1.5 1.7-1.1l3.6 1.8c.4.2.7.6.7 1.1V18.9c0 .6-.5 1.1-1.1 1.1H4.2c-.6 0-1.1-.5-1.1-1.1V1.6Z" fill="#cc3e33"/><circle cx="14.8" cy="16" r="4" fill="#e05a52"/>';
const logo = (size: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 20 20">${LOGO}</svg>`);
const svg = (body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}">${body}</svg>`);
/** 사진이 없을 때의 바탕: 사이트의 어두운 바탕에 붉은 빛 한 점 */
const PLAIN = svg('<defs><radialGradient id="r" cx="0.85" cy="0.1" r="0.9"><stop offset="0" stop-color="#3a1512"/><stop offset="1" stop-color="#0a0a0a"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#r)"/>');
/** 사진 위 글자가 읽히게: 위는 살짝, 아래는 진하게 */
const SHADE = svg('<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.22" stop-color="#000" stop-opacity="0"/><stop offset="0.4" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.88"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>');
const DIM = svg('<rect width="100%" height="100%" fill="#000" fill-opacity="0.62"/>');

type Text = { input: Buffer; width: number; height: number };
/** 글자 한 덩이 (줄바꿈은 width 안에서). 못 그리면 null — 카드는 글자 없이라도 나간다 */
async function text(s: string, o: { size: number; weight: 'bold' | 'medium'; color: string; width: number }): Promise<Text | null> {
  if (!s.trim()) return null;
  const file = font[o.weight];
  const { data, info } = await sharp({ text: { text: `<span foreground="${o.color}">${esc(s)}</span>`, font: `Wanted Sans ${o.weight === 'bold' ? 'Bold' : 'Medium'} ${o.size}`, ...(file ? { fontfile: file } : {}), width: o.width, rgba: true, wrap: 'word-char', spacing: Math.round(o.size * 0.18) } })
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

/** 사진을 카드 크기로 (가운데의 볼 만한 곳을 남긴다). 못 읽으면 null */
async function photo(bytes: Buffer | null): Promise<Buffer | null> {
  if (!bytes) return null;
  try { return await sharp(bytes, { failOn: 'none' }).rotate().resize(OG_W, OG_H, { fit: 'cover', position: 'attention' }).toBuffer(); } catch { return null; }
}
/** 동그란 얼굴 사진 */
async function round(bytes: Buffer | null, size: number): Promise<Buffer | null> {
  if (!bytes) return null;
  try {
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
    return await sharp(bytes, { failOn: 'none' }).rotate().resize(size, size, { fit: 'cover' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  } catch { return null; }
}
const brand = async (x: number, y: number) => {
  const word = await text('Lefa', { size: 34, weight: 'bold', color: '#ffffff', width: 300 });
  return [{ input: logo(44), left: x, top: y }, ...(word ? [{ input: word.input, left: x + 56, top: y + Math.round((44 - word.height) / 2) }] : [])];
};
// 사진이 있으면 256색으로 줄여 가볍게(약 300KB). 사진 없는 매끈한 바탕은 줄이면 얼룩이 생겨 그대로 둔다
const png = (base: Sharp, layers: OverlayOptions[], photo: boolean) => base.composite(layers).png(photo ? { palette: true, quality: 90, effort: 4 } : { compressionLevel: 9 }).toBuffer();
const canvas = (bg: Buffer | null) => sharp(bg ?? PLAIN);

export type WorkCard = { title: string; by: string; cover: Buffer | null };
export type ProfileCard = { name: string; handle: string | null; initial: string; avatar: Buffer | null; banner: Buffer | null };

/** 작품 카드: 표지를 꽉 채우고 아래에 제목 · 만든 사람. 표지가 없으면 어두운 바탕에 글자만 */
export async function workCard(c: WorkCard): Promise<Buffer> {
  const bg = await photo(c.cover);
  const by = await fitted(c.by, { size: 34, weight: 'medium', color: '#d6d6d6', width: 1040, maxHeight: 50 });
  const title = await fitted(c.title, { size: bg ? 64 : 76, weight: 'bold', color: '#ffffff', width: 1040, maxHeight: bg ? 170 : 290 });
  const bottom = OG_H - 64; let y = bottom;
  const layers: OverlayOptions[] = [...(bg ? [{ input: SHADE }] : []), ...(await brand(72, 56))];
  if (by) { y -= by.height; layers.push({ input: by.input, left: 80, top: y }); y -= 14; }
  if (title) { y -= title.height; layers.push({ input: title.input, left: 78, top: y }); }
  return png(canvas(bg), layers, !!bg);
}

/** 프로필 카드: 배너(없으면 어두운 바탕) 위에 동그란 얼굴 · 이름 · @핸들 */
export async function profileCard(c: ProfileCard): Promise<Buffer> {
  const bg = await photo(c.banner);
  const size = 220, left = 80, top = Math.round((OG_H - size) / 2) + 20;
  const face = await round(c.avatar, size) ?? await initialFace(c.initial, size);
  const textLeft = left + size + 56, width = OG_W - textLeft - 72;
  const name = await fitted(c.name, { size: 68, weight: 'bold', color: '#ffffff', width, maxHeight: 180 });
  const handle = c.handle ? await fitted(`@${c.handle}`, { size: 36, weight: 'medium', color: '#d6d6d6', width, maxHeight: 54 }) : null;
  const block = (name?.height ?? 0) + (handle ? handle.height + 12 : 0);
  let y = top + Math.round((size - block) / 2);
  const ring = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size + 12}" height="${size + 12}"><circle cx="${(size + 12) / 2}" cy="${(size + 12) / 2}" r="${(size + 12) / 2}" fill="#ffffff" fill-opacity="0.92"/></svg>`);
  const layers: OverlayOptions[] = [...(bg ? [{ input: DIM }] : []), ...(await brand(72, 56)), { input: ring, left: left - 6, top: top - 6 }, { input: face, left, top }];
  if (name) { layers.push({ input: name.input, left: textLeft, top: y }); y += name.height + 12; }
  if (handle) layers.push({ input: handle.input, left: textLeft + 2, top: y });
  return png(canvas(bg), layers, !!bg);
}

/** 얼굴 사진이 없을 때: 이름 첫 글자 */
async function initialFace(initial: string, size: number): Promise<Buffer> {
  const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#cc3e33"/></svg>`);
  const ch = await text(initial.toUpperCase() || '?', { size: 104, weight: 'bold', color: '#ffffff', width: size });
  return sharp(disc).composite(ch ? [{ input: ch.input, left: Math.max(0, Math.round((size - ch.width) / 2)), top: Math.max(0, Math.round((size - ch.height) / 2)) }] : []).png().toBuffer();
}

/** 사이트 기본 카드 (랜딩 · 볼 수 없는 작품 · 없는 프로필) */
export async function defaultCard(): Promise<Buffer> {
  const word = await text('Lefa', { size: 120, weight: 'bold', color: '#ffffff', width: 800 });
  const line = await text('Share LEGO builds in 3D', { size: 44, weight: 'medium', color: '#d6d6d6', width: 1000 });
  const mark = 132, left = 96; const top = Math.round((OG_H - mark - 40 - (line?.height ?? 0)) / 2);
  const layers: OverlayOptions[] = [{ input: logo(mark), left, top }];
  if (word) layers.push({ input: word.input, left: left + mark + 28, top: top + Math.round((mark - word.height) / 2) });
  if (line) layers.push({ input: line.input, left: left + 4, top: top + mark + 40 });
  return png(canvas(null), layers, false);
}

// ── 그린 것 두기: 같은 입력(key)이면 같은 PNG. 한 번에 하나만 그린다
// 기다리는 것이 너무 많으면(크롤러가 한꺼번에 몰리면) 그리지 않고 OgBusy — 부르는 쪽이 기본 카드로 답한다
const MAX_CACHED = 64, MAX_WAITING = 8;
const cache = new Map<string, Buffer>();
let queue: Promise<unknown> = Promise.resolve(); let waiting = 0;

export class OgBusy extends Error {}
export const ogTag = (key: string) => `"og${VERSION}-${createHash('sha1').update(key).digest('base64url').slice(0, 20)}"`;

export async function cachedCard(key: string, draw: () => Promise<Buffer>): Promise<Buffer> {
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  if (waiting >= MAX_WAITING) throw new OgBusy();
  waiting++;
  const run = queue.then(draw, draw).finally(() => { waiting--; });
  queue = run.catch(() => undefined);
  const out = await run;
  cache.set(key, out);
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
  return out;
}
