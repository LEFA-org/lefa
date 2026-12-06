// 외부 링크 주소 규칙 (S1 · EXT-01 · PTF-03) — 작품의 판매 · 받기 링크와 프로필 링크가 같은 규칙을 쓴다.
// 데이터베이스를 쓰지 않는 순수한 부분이다 (웹도 쓴다 — 서버 전용 import 금지).
// 서버는 이 주소에 접속하지 않는다(제목 읽기 없음) — 방문자의 브라우저가 /out을 거쳐 간다. 그래서 막는 것은 사람을 속이거나 내부로 이끄는 주소다:
// https만, 주소 안의 계정 정보 없음, IP 주소 · localhost · 내부망 이름 없음, 기본 포트만, 길이 제한.
// 어떤 도메인을 허용할지는 아직 사람이 정하지 않았다 (계획 §7) — 막을 곳이 생기면 LINK_DENYLIST 한 곳에 넣는다
import type { ExternalLinkKind, ExternalLinkSaleStatus, ProfileLink } from '@lefa/db';

export const MAX_URL = 2000;
export const MAX_LABEL = 40;
/** 프로젝트 하나에 거는 판매 · 받기 링크 */
export const MAX_EXTERNAL_LINKS = 8;
/** 프로필 링크 (예전과 같은 4개) */
export const MAX_PROFILE_LINKS = 8;

export const EXTERNAL_LINK_KINDS = ['free', 'paid', 'other'] as const satisfies readonly ExternalLinkKind[];
export const SALE_STATUSES = ['available', 'sold_out', 'not_for_sale'] as const satisfies readonly ExternalLinkSaleStatus[];
export const PROFILE_KINDS = ['website', 'instagram', 'rebrickable', 'shop', 'social', 'other'] as const satisfies readonly ProfileLink['kind'][];

/** 막는 호스트 (그 하위 도메인도). 비어 있다 — 허용 범위는 사람이 정한다 */
export const LINK_DENYLIST: string[] = [];
/** 이 호스트를 막았는지. 막았으면 보일 말 */
export function linkDenied(host: string): string | null {
  return LINK_DENYLIST.some((d) => host === d || host.endsWith(`.${d}`)) ? 'Links to this site aren’t allowed on Lefa.' : null;
}

// 내부망 · 예약된 이름 (RFC 6761 · 6762 · 8375 와 흔히 쓰는 사설 이름)
const PRIVATE_TLDS = new Set(['localhost', 'local', 'localdomain', 'internal', 'intranet', 'lan', 'home', 'corp', 'private', 'test', 'invalid', 'example', 'arpa', 'onion']);
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/;

export type UrlCheck = { ok: true; url: string; host: string } | { ok: false; error: string };

/** 사람이 적은 주소를 확인하고 정리한다. 앞에 https://가 없으면 붙인다 (http://는 받지 않는다) */
export function checkLinkUrl(raw: unknown): UrlCheck {
  let s = String(raw ?? '').trim();
  if (!s) return { ok: false, error: 'Enter a link.' };
  if (s.length > MAX_URL) return { ok: false, error: 'That link is too long.' };
  if (/\s/.test(s) || CONTROL.test(s)) return { ok: false, error: 'That doesn’t look like a web link.' };
  if (!/^[a-z][a-z\d+.-]*:/i.test(s)) s = `https://${s.replace(/^\/+/, '')}`;
  let u: URL;
  try { u = new URL(s); } catch { return { ok: false, error: 'That doesn’t look like a web link.' }; }
  if (u.protocol !== 'https:') return { ok: false, error: 'Links need to start with https://.' };
  if (u.username || u.password) return { ok: false, error: 'Links can’t have a username or password in them.' };
  // URL이 이미 정리한 호스트 (소문자 · 퓨니코드 · 0x7f.1 같은 숫자 꼴은 점 넷 IPv4로)
  const host = u.hostname.replace(/\.$/, '');
  if (!host || host.startsWith('[') || IPV4.test(host)) return { ok: false, error: 'Use the site’s name, not an IP address.' };
  const tld = host.split('.').pop()!;
  if (!host.includes('.') || PRIVATE_TLDS.has(tld)) return { ok: false, error: 'This address is on a private network, so it can’t be added.' };
  if (u.port) return { ok: false, error: 'Links can’t include a port number, like :8080. Remove it and try again.' };
  const denied = linkDenied(host);
  if (denied) return { ok: false, error: denied };
  u.hostname = host;
  const url = u.toString();
  return url.length > MAX_URL ? { ok: false, error: 'That link is too long.' } : { ok: true, url, host };
}

/** 보이는 이름: 앞뒤 공백 · 제어 문자를 빼고 40자까지. 비었으면 호스트(www. 없이) */
export function cleanLinkLabel(raw: unknown, host: string): string {
  const s = String(raw ?? '').replace(/\s+/g, ' ').replace(new RegExp(CONTROL.source, 'g'), '').trim();
  return (s || host.replace(/^www\./, '')).slice(0, MAX_LABEL);
}

export type ExternalLinkInput = { kind?: unknown; label?: unknown; url?: unknown; saleStatus?: unknown };
export type ExternalLinkValues = { kind: ExternalLinkKind; label: string; url: string; saleStatus: ExternalLinkSaleStatus };

/** 작품 링크 하나를 확인한다. 팔지 않는 링크(other)는 상태가 늘 not_for_sale */
export function checkExternalLink(input: ExternalLinkInput): { ok: true; value: ExternalLinkValues } | { ok: false; error: string } {
  const kind = EXTERNAL_LINK_KINDS.find((k) => k === input.kind);
  if (!kind) return { ok: false, error: 'Choose what kind of link this is.' };
  const u = checkLinkUrl(input.url);
  if (!u.ok) return u;
  const status = SALE_STATUSES.find((k) => k === input.saleStatus) ?? (kind === 'other' ? 'not_for_sale' : 'available');
  return { ok: true, value: { kind, label: cleanLinkLabel(input.label, u.host), url: u.url, saleStatus: kind === 'other' ? 'not_for_sale' : status } };
}

/** 프로필 링크들을 확인한다 (순서 그대로, 빈 줄은 건너뛴다). 틀린 줄이 있으면 몇 번째인지와 이유 */
export function checkProfileLinks(rows: { kind?: unknown; label?: unknown; url?: unknown }[]): { ok: true; links: ProfileLink[] } | { ok: false; error: string; row: number } {
  const links: ProfileLink[] = [];
  for (const [i, r] of rows.entries()) {
    if (!String(r.url ?? '').trim() && !String(r.label ?? '').trim()) continue;
    const u = checkLinkUrl(r.url);
    if (!u.ok) return { ok: false, error: u.error, row: i + 1 };
    links.push({ kind: PROFILE_KINDS.find((k) => k === r.kind) ?? 'website', label: cleanLinkLabel(r.label, u.host), url: u.url });
  }
  if (links.length > MAX_PROFILE_LINKS) return { ok: false, error: `You can add up to ${MAX_PROFILE_LINKS} links.`, row: MAX_PROFILE_LINKS + 1 };
  return { ok: true, links };
}

/**
 * 저장된 프로필 링크를 읽는다. 0044 전의 글자 배열('mirakang.dev')도 0044처럼(https:// 붙이기) 읽는다 — 마이그레이션 전 값 · 예전 백업을 그대로 보여 줄 수 있게.
 * 규칙에 맞지 않는 주소는 남에게 보이지 않는다 (publicOnly). 주인의 편집 화면에는 고칠 수 있게 그대로 둔다
 */
export function profileLinksFrom(raw: unknown, publicOnly = false): ProfileLink[] {
  if (!Array.isArray(raw)) return [];
  const out: ProfileLink[] = [];
  for (const v of raw) {
    const o = typeof v === 'string' ? { kind: 'website', label: '', url: v.replace(/^http:\/\//i, 'https://') } : v && typeof v === 'object' ? v as Record<string, unknown> : null;
    if (!o || typeof o.url !== 'string') continue;
    const u = checkLinkUrl(o.url);
    if (publicOnly && !u.ok) continue;
    const host = u.ok ? u.host : o.url.replace(/^[a-z][a-z\d+.-]*:\/\//i, '').split(/[:/?#]/)[0]!;
    out.push({ kind: PROFILE_KINDS.find((k) => k === o.kind) ?? 'website', label: cleanLinkLabel(o.label, host), url: u.ok ? u.url : o.url });
  }
  return out;
}
