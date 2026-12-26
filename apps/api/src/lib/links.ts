// 외부 링크 · 영상 (06-22, Figma S02 · Links and videos · IMP-15 Link one post).
// 링크만 남긴다 — 사진 · 영상을 복제하지 않는다. 유튜브 · 비메오만 공식 플레이어로 튼다.
// 제목을 읽으러 서버가 남의 주소에 접속하므로 SSRF를 막는다: http(s) · 80/443만, 이름을 풀어 나온 주소가 하나라도 내부망이면 거절,
// 확인한 주소로만 접속(DNS rebinding), 리다이렉트는 손으로 따라가며 매번 다시 확인, 크기 · 시간 한도, HTML · JSON만 읽는다.
import type { LinkEmbed } from '@lefa/db';
// 접속(이름 풀기 · 내부망 거르기 · 요청)은 플랫폼마다 다르다: Node는 이름을 풀어 확인한 주소로만 접속하고(DNS 고정), Workers는 fetch + DNS-over-HTTPS 검사다.
// Workers 빌드에서는 wrangler alias가 이 경로를 links-fetch.workers.ts로 바꾼다. 리다이렉트를 손으로 따라가며 매번 다시 확인하는 것 · 크기 · 시간 한도는 아래에서 공통으로 한다
import { BLOCKED, BlockedLinkError, fetchHop, isIP, isPrivateAddress, linkTesting } from '#platform/links-fetch';

export { BLOCKED, BlockedLinkError, isPrivateAddress, linkTesting };

export type LinkProvider = 'instagram' | 'flickr' | 'rebrickable' | 'url';
export type LinkInfo = { url: string; provider: LinkProvider; embed: LinkEmbed | null; site: string };

// ── 정규화 (06-11): 같은 글 · 영상은 같은 주소가 되게
const TRACKING = /^(utm_\w+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|igsh|si|feature|ref|ref_src|ref_url|_ga|spm|share_id|s)$/i;
const YT_ID = /^[\w-]{11}$/;

/** 사람이 붙여 넣은 글자를 정규화한 주소로. 링크가 아니면 null */
export function normalizeUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s || s.length > 2000 || /\s/.test(s)) return null;
  if (!/^[a-z][a-z\d+.-]*:/i.test(s)) s = `https://${s}`;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password || !u.hostname.includes('.') && !isIP(u.hostname.replace(/^\[|\]$/g, ''))) return null;
  u.hash = '';
  u.hostname = u.hostname.toLowerCase().replace(/\.$/, '');
  const host = u.hostname.replace(/^(www|m|mobile)\./, '');
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  // 유튜브: youtu.be/ID · /shorts/ID · /embed/ID · /live/ID → watch?v=ID (시작 시각 t는 남긴다)
  const yt = host === 'youtu.be' ? u.pathname.slice(1).split('/')[0]
    : host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com' ? (u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]+)/)?.[1]) : null;
  if (yt && YT_ID.test(yt)) { const t = u.searchParams.get('t'); return `https://www.youtube.com/watch?v=${yt}${t && /^\d+s?$/.test(t) ? `&t=${t}` : ''}`; }
  // 인스타그램 글 · 릴스: /p/ID/ (계정 이름이 앞에 붙은 주소도)
  const ig = host === 'instagram.com' ? u.pathname.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/) : null;
  if (ig) return `https://www.instagram.com/${ig[1] === 'p' ? 'p' : 'reel'}/${ig[2]}/`;
  // 비메오: vimeo.com/ID · player.vimeo.com/video/ID
  const vm = host === 'vimeo.com' ? u.pathname.match(/^\/(\d{5,12})(?:\/|$)/)?.[1] : host === 'player.vimeo.com' ? u.pathname.match(/^\/video\/(\d{5,12})/)?.[1] : null;
  if (vm) return `https://vimeo.com/${vm}`;
  if (['instagram.com', 'flickr.com', 'rebrickable.com', 'facebook.com', 'twitter.com', 'x.com'].includes(host)) u.hostname = host === 'flickr.com' || host === 'rebrickable.com' || host === 'instagram.com' ? `www.${host}` : host;
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  u.searchParams.sort();
  return u.toString();
}

/** 정규화한 주소가 무엇인지 */
export function classify(url: string): LinkInfo {
  const u = new URL(url); const host = u.hostname.replace(/^(www|m)\./, '');
  const yt = host === 'youtube.com' && u.pathname === '/watch' ? u.searchParams.get('v') : null;
  if (yt) return { url, provider: 'url', embed: { kind: 'youtube', id: yt }, site: 'YouTube' };
  const vm = host === 'vimeo.com' ? u.pathname.match(/^\/(\d+)$/)?.[1] : null;
  if (vm) return { url, provider: 'url', embed: { kind: 'vimeo', id: vm }, site: 'Vimeo' };
  if (host === 'instagram.com') return { url, provider: 'instagram', embed: null, site: 'Instagram' };
  if (host === 'flickr.com' || host.endsWith('.flickr.com') || host === 'flic.kr') return { url, provider: 'flickr', embed: null, site: 'Flickr' };
  if (host === 'rebrickable.com') return { url, provider: 'rebrickable', embed: null, site: 'Rebrickable' };
  return { url, provider: 'url', embed: null, site: host };
}

// ── SSRF 막기: platform/links-fetch (Node) · platform/links-fetch.workers.ts (Workers)

/** 남의 주소를 안전하게 읽는다. 내부망이면 BlockedLinkError */
export async function safeFetch(raw: string, o: { accept: RegExp; maxBytes?: number; timeoutMs?: number; maxRedirects?: number }): Promise<{ url: string; type: string; body: Buffer }> {
  let u = new URL(raw);
  const deadline = Date.now() + (o.timeoutMs ?? 5000);
  for (let hop = 0; hop <= (o.maxRedirects ?? 3); hop++) {
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new BlockedLinkError('Only http and https links can be read.');
    if (u.username || u.password) throw new BlockedLinkError('Links with a password in them can’t be added.');
    const r = await fetchHop(u, deadline, o.maxBytes ?? 512 * 1024);
    if (r.status >= 300 && r.status < 400) { if (!r.location) throw new Error('The site sent us nowhere.'); u = new URL(r.location, u); continue; }
    if (r.status !== 200) throw new Error(`The site answered ${r.status}.`);
    if (!o.accept.test(r.type)) throw new Error('This link isn’t a web page.');
    return { url: u.toString(), type: r.type, body: r.body };
  }
  throw new Error('The link redirects too many times.');
}

// ── 제목 읽기 (사진 · 영상은 읽지 않는다)
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', '#39': '\'' };
const decode = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m));
const clean = (s: string | undefined | null) => decode(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

export function pageTitle(html: string): string {
  const meta = (p: string) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']*)["']`, 'i'))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${p}["']`, 'i'))?.[1];
  return clean(meta('og:title') ?? meta('twitter:title') ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]);
}

/** 링크 제목: 유튜브 · 비메오는 공식 oEmbed, 인스타그램은 읽지 않는다(로그인 벽), 나머지는 페이지 제목. 못 읽으면 빈 칸 */
/** Rebrickable MOC 주소에서 이름 만들기: /mocs/MOC-79165/디자이너/my-castle/ → "My Castle · MOC-79165". 번호만 있으면 "MOC-79165".
 *  Rebrickable은 MOC 정보를 공식 API로 주지 않고(2020 삭제) 페이지도 봇 확인(Cloudflare)으로 막는다 — 그래서 페이지를 요청하지 않고 주소만 읽는다 */
export function rebrickableTitle(url: string): string {
  const m = new URL(url).pathname.match(/^\/mocs\/(MOC-\d+)(?:\/[^/]+\/([^/]+))?/i);
  if (!m) return '';
  const name = m[2] ? decodeURIComponent(m[2]).replace(/[-_]+/g, ' ').replace(/\b\p{L}/gu, (c) => c.toUpperCase()).trim() : '';
  return clean(name ? `${name} · ${m[1]!.toUpperCase()}` : m[1]!.toUpperCase());
}

export async function linkTitle(info: LinkInfo): Promise<string> {
  if (info.provider === 'instagram') return '';
  if (info.provider === 'rebrickable') return rebrickableTitle(info.url);
  if (info.embed) {
    const api = info.embed.kind === 'youtube' ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(info.url)}` : `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(info.url)}`;
    const r = await safeFetch(api, { accept: /json/i, maxBytes: 64 * 1024 });
    return clean((JSON.parse(r.body.toString('utf8')) as { title?: string }).title);
  }
  const r = await safeFetch(info.url, { accept: /text\/html|application\/xhtml/i });
  return pageTitle(r.body.toString('utf8'));
}

/** 붙여 넣은 링크를 확인한다: 정규화 · 분류 · 제목. 내부망이면 거절(error), 제목을 못 읽으면 제목 없이 */
export async function checkLink(raw: string): Promise<{ ok: true; info: LinkInfo; title: string } | { ok: false; error: string }> {
  const url = normalizeUrl(raw);
  if (!url) return { ok: false, error: 'That doesn’t look like a web link. Paste the full address, starting with http:// or https://.' };
  const info = classify(url);
  try { return { ok: true, info, title: await linkTitle(info) }; }
  catch (e) { return e instanceof BlockedLinkError ? { ok: false, error: e.message } : { ok: true, info, title: '' }; }
}

/** 보이는 이름: 제목, 없으면 주소 (https:// · www. 없이) */
export const linkLabel = (url: string, title: string) => title || url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 80);
