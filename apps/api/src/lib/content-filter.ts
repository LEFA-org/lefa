// 부적절한 말 검사 — 순수한 모듈 (DB · 로그 없음). 닉네임을 포함한 사용자가 쓴 글을 서버가 저장하기 전에 건다.
// 목록은 content-filter-words.ts (en · ko · ja). 걸린 낱말은 돌려주지도 기록하지도 않는다 — 결과는 ok 하나뿐이다.
//
// 잡는 우회: 대소문자 · 전각 · 반복 글자(fuuuck) · 글자 사이 구분자와 공백(f u c k, f.u.c.k, f_u_c_k) · 안 보이는 글자 · 숫자 · 기호 · 닮은 글자(sh1t, f@ck, 키릴 문자) · 별표 가림(f*ck) ·
// 한글 자모 쪼개기와 초성(ㅅㅣ발, ㅅㅂ) · 가타카나 · 히라가나 · 반각 가나.
// 라틴 글자는 "낱말 경계"에서만 찾는다 (Scunthorpe 문제). 긴 합성어에 들어가도 되는 낱말만 목록에서 *를 붙여 경계 없이 찾는다.
import { ALLOW, WORDS } from './content-filter-words';

export type TextCheck = { ok: true } | { ok: false };
/** 사용자에게 돌려주는 문구 — 영어 문장이 번역 키다 (apps/web/src/i18n/{ko,ja}/content-filter.ts) */
export const INAPPROPRIATE = 'Please don’t use inappropriate words here.';

/** 너무 긴 글은 앞부분만 본다 (가장 긴 칸이 1만 자) */
const MAX_SCAN = 40_000;

// ── 공통

const INVISIBLE = /[­͏؜ᅟᅠ឴឵᠋-᠏​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ]/g;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── 라틴

/** 닮은 글자 (NFKD로 풀리지 않는 것) */
const LOOKALIKE: Record<string, string> = {
  'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'đ': 'd', 'ł': 'l', 'ı': 'i', 'ƒ': 'f', 'þ': 'p', 'ð': 'd',
  // 키릴
  'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ї': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'ь': 'b',
  // 그리스
  'α': 'a', 'β': 'b', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ω': 'w',
  '€': 'e', '¢': 'c', '¡': 'i',
};
const LOOKALIKE_RE = new RegExp(`[${Object.keys(LOOKALIKE).join('')}]`, 'g');

/** 숫자 · 기호 바꿔치기: i = 1을 i로, l = 1을 l로, d = 숫자는 구분자로 (fuck4life) */
type Variant = 'i' | 'l' | 'd';
const VARIANTS: Variant[] = ['i', 'l', 'd'];
const SYMBOLS: Record<string, string> = { '@': 'a', '$': 's', '!': 'i', '+': 't' };
const DIGITS_I: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b' };

/** 글자와 붙지 않은 두 자리 이상 숫자는 번호다 (세트 번호 · 부품 수 · 시각) — 바꿔치기로 읽지 않는다. 'Set 455'가 걸리지 않게 */
const NUMBER = /(?<![a-z0-9@$])\d{2,}(?![a-z0-9@$])/g;

function leet(s: string, v: Variant): string {
  let out = '';
  for (const ch of s.replace(NUMBER, ' ')) {
    if (SYMBOLS[ch]) out += SYMBOLS[ch];
    else if (ch === '|') out += v === 'l' ? 'l' : 'i';
    else if (ch >= '0' && ch <= '9') out += v === 'd' ? ' ' : v === 'l' && ch === '1' ? 'l' : DIGITS_I[ch] ?? ' ';
    else out += ch;
  }
  return out;
}

/** 글을 낱말 덩어리로 — 별표 같은 가림 글자는 그대로 둔 채 풀어 쓴 형태 */
function baseLatin(text: string, camel: boolean): string {
  let t = text.slice(0, MAX_SCAN).normalize('NFKC').replace(INVISIBLE, '');
  if (camel) t = t.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'); // BigAss → Big Ass (이름)
  return t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(LOOKALIKE_RE, (c) => LOOKALIKE[c]!);
}

const WILD = /[*#%&•×]/;
/** 같은 글자가 4번 넘게 이어지면 3번으로 — 낱말 검사에는 3번이면 충분하고, 아주 긴 반복 글에서 정규식이 느려지는 것을 막는다 */
const squeeze = (s: string) => s.replace(/(.)\1{3,}/gu, '$1$1$1');

/**
 * 검사할 문자열 — 낱말 조각 · 구분자를 지운 한 낱말 · 한 글자씩 띄어 쓴 것을 이은 낱말을 공백으로 나란히 둔다.
 * 예: "this.shit f u c k" → "this shit thisshit f u c k fuck"
 */
function candidate(base: string, v: Variant): string {
  const out: string[] = [];
  let run: string[] = []; // 한 글자짜리 조각이 이어진 것 (f u c k · f.u.c.k · f_u_c_k)
  const flush = () => { if (run.length >= 3) out.push(run.join('')); run = []; };
  for (const tok of leet(base, v).split(/\s+/).filter(Boolean)) {
    const segs = tok.split(/[^a-z]+/).filter(Boolean);
    out.push(...segs);
    if (segs.length > 1) out.push(segs.join(''));
    for (const seg of segs) { if (seg.length === 1) run.push(seg); else flush(); }
  }
  flush();
  return squeeze(out.join(' '));
}

// 목록 → 정규식

type Entry = { word: string; stem: boolean };
const entriesOf = (list: string[]): Entry[] => list.map((w) => w.trim().toLowerCase()).filter(Boolean).map((w) => ({ word: w.replace(/\*+$/, '').trim(), stem: w.endsWith('*') })).filter((e) => /^[a-z ]+$/.test(e.word));

/** 같은 글자가 이어지면 몇 번이든 (fuuuck). 원래 겹글자(ass)는 그 이상이어야 한다 */
function loose(word: string): string {
  return word.split(/ +/).map((w) => (w.match(/(.)\1*/g) ?? []).map((run) => `${run[0]}{${run.length},}`).join('')).join('\\s+');
}
const SUFFIX = '(?:s|es|ed|d|er|ers|ing|ings|in)?';

type Latin = { words: RegExp | null; stems: RegExp | null; flat: Entry[]; allow: RegExp | null };
function buildLatin(): Latin {
  const flat = entriesOf(WORDS.en);
  const w = flat.filter((e) => !e.stem).map((e) => loose(e.word));
  const s = flat.filter((e) => e.stem).map((e) => loose(e.word));
  const allow = ALLOW.en.map((a) => a.toLowerCase().trim()).filter(Boolean).map((a) => escapeRe(a).replace(/ /g, '\\s+'));
  return {
    flat,
    words: w.length ? new RegExp(`(?<![a-z])(?:${w.join('|')})${SUFFIX}(?![a-z])`) : null,
    stems: s.length ? new RegExp(`(?:${s.join('|')})`) : null,
    allow: allow.length ? new RegExp(`(?<![a-z])(?:${allow.join('|')})(?![a-z])`, 'g') : null,
  };
}

/** 별표 같은 가림 낱말(f*ck, sh**) — 가림 글자 하나가 글자 하나. 가려지지 않은 글자는 같아야 하고, 어미(s · ing …)는 붙어도 된다 */
const MASK_ENDINGS = ['', 's', 'es', 'ed', 'd', 'er', 'ers', 'ing', 'ting', 'ty', 'in'];

/** 가림 글자가 든 덩어리를 원문에서 따로 모은다 */
function maskTokens(base: string, v: Variant): string[] {
  return leet(base, v).split(/\s+/).map((t) => t.replace(/^[^a-z*#%&•×]+|[^a-z*#%&•×]+$/g, '')).filter((t) => WILD.test(t) && /[a-z]/.test(t));
}
function matchesMasked(tok: string, flat: Entry[]): boolean {
  const letters = tok.replace(/[*#%&•×]/g, '').length;
  if (letters < 1 || tok.length < 3 || tok.length - letters > 4) return false;
  for (const { word } of flat) {
    if (word.includes(' ') || word.length < 3) continue;
    for (const end of MASK_ENDINGS) {
      const full = word + end;
      if (full.length !== tok.length) continue;
      let ok = true;
      for (let i = 0; i < full.length && ok; i++) ok = WILD.test(tok[i]!) || tok[i] === full[i];
      if (ok && letters >= 1) return true;
    }
  }
  return false;
}

let latin: Latin | null = null;
function latinHit(text: string, name: boolean): boolean {
  const L = (latin ??= buildLatin());
  const base = baseLatin(text, name);
  for (const v of VARIANTS) {
    let cand = candidate(base, v);
    if (L.allow) cand = cand.replace(L.allow, ' ');
    if (L.words?.test(cand) || L.stems?.test(cand)) return true;
    if (name) {
      // 이름은 더 엄격하게: 구분자를 모두 지운 채로도 안에 든 긴 낱말(*)을 찾는다
      let compact = squeeze(cand.replace(/[^a-z]/g, ''));
      if (L.allow) { const squeezed = ALLOW.en.map((a) => a.toLowerCase().replace(/[^a-z]/g, '')).filter(Boolean); for (const a of squeezed) compact = compact.split(a).join(''); }
      if (L.stems?.test(compact)) return true;
    }
    for (const tok of maskTokens(base, v)) if (matchesMasked(tok, L.flat)) return true;
  }
  return false;
}

// ── 한국어

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢ' + 'ㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const isSyllable = (c: string) => c >= '가' && c <= '힣';
const choOf = (c: string) => CHO[Math.floor((c.charCodeAt(0) - 0xac00) / 588)]!;

/** 낱자 자모(ㅅㅣㅂㅏㄹ)를 글자(시발)로 합친다 — 합칠 수 없는 낱자는 그대로 */
function composeJamo(s: string): string {
  const out: string[] = [];
  const cs = [...s];
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i]!;
    const next = cs[i + 1]; const cho = CHO.indexOf(c); const jung = next ? JUNG.indexOf(next) : -1;
    if (cho < 0 || jung < 0) { out.push(c); continue; }
    let jong = 0; let used = 2;
    const after = cs[i + 2]; const f = after ? JONG.indexOf(after) : -1; const vowelAfter = cs[i + 3];
    if (f > 0 && !(vowelAfter && JUNG.indexOf(vowelAfter) >= 0)) { jong = f; used = 3; }
    out.push(String.fromCharCode(0xac00 + (cho * 21 + jung) * 28 + jong));
    i += used - 1;
  }
  return out.join('');
}

const HANGUL_SEP = /[^가-힣ㄱ-ㆎ]+/;
function koCandidate(text: string): string {
  const t = composeJamo(text.slice(0, MAX_SCAN).normalize('NFC').replace(INVISIBLE, '')); // NFKC는 ㅅ 같은 낱자 자모를 다른 자모로 바꿔 버린다
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => { if (run.length >= 2) out.push(run.join('')); run = []; };
  for (const tok of t.split(/\s+/).filter(Boolean)) {
    const segs = tok.split(HANGUL_SEP).filter(Boolean);
    if (!segs.length) continue;
    out.push(...segs);
    if (segs.length > 1) out.push(segs.join(''));
    const joined = segs.join('');
    if ([...joined].length === 1) run.push(joined); else flush();
  }
  flush();
  return squeeze(out.join(' '));
}

type Simple = { re: RegExp | null; allow: RegExp | null };
function buildKo(): Simple {
  const alts = WORDS.ko.map((w) => w.trim()).filter(Boolean).map((w) => {
    const cs = [...w];
    const n = cs.filter(isSyllable).length;
    const plain = cs.map((c) => `${escapeRe(c)}+`);
    if (n < 2) return plain.join('');
    // 글자 하나를 초성(ㅅ발)이나 쪼갠 자모로 바꿔 쓴 것도 같은 낱말로. 다만 전부 초성이면(ㄱㄱ · ㅇㄷ 같은 흔한 줄임말과 겹친다) 막지 않는다 — 그런 줄임말(ㅅㅂ)은 목록에 따로 적는다
    const mixed = cs.map((_, keep) => cs.map((c, i) => (isSyllable(c) && i !== keep ? `[${c}${choOf(c)}]+` : plain[i]!)).join('')).filter((_, keep) => isSyllable(cs[keep]!));
    return [...new Set([plain.join(''), ...mixed])].join('|');
  });
  const allow = ALLOW.ko.map((a) => a.trim()).filter(Boolean).map(escapeRe);
  return { re: alts.length ? new RegExp(alts.join('|')) : null, allow: allow.length ? new RegExp(allow.join('|'), 'g') : null };
}
let ko: Simple | null = null;
function koHit(text: string): boolean {
  const K = (ko ??= buildKo());
  if (!K.re || !/[가-힣ㄱ-ㆎ]/.test(text)) return false;
  let cand = koCandidate(text);
  if (K.allow) cand = cand.replace(K.allow, ' ');
  return K.re.test(cand);
}

// ── 일본어

/** 가타카나 → 히라가나, 반각 → 전각(NFKC), 가나 · 한자 · 장음만 이어 붙인다 (일본어는 띄어쓰기가 없고 글자 사이 구분자로 우회한다) */
function jaFold(s: string): string {
  return s.normalize('NFKC').replace(INVISIBLE, '').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[^ぁ-ゖー々〆一-鿿]+/g, '');
}
type JaSet = { words: string[]; allow: string[] };
let ja: JaSet | null = null;
function jaHit(text: string): boolean {
  if (!/[぀-ヿｦ-ﾟ一-鿿]/.test(text)) return false;
  const J = (ja ??= { words: WORDS.ja.map(jaFold).filter(Boolean), allow: ALLOW.ja.map(jaFold).filter(Boolean) });
  let t = jaFold(text.slice(0, MAX_SCAN));
  for (const a of J.allow) if (t.includes(a)) t = t.split(a).join('');
  return J.words.some((w) => t.includes(w));
}

// ── 바깥 인터페이스

/**
 * 글에 부적절한 말이 있는지. name = true면 닉네임 · 핸들 같은 이름용으로 더 엄격하다 (구분자를 지우고 합친 글자에서도 긴 낱말을 찾고, 대문자 경계 BigAss도 나눈다)
 */
export function checkText(text: string | null | undefined, opts: { name?: boolean } = {}): TextCheck {
  const t = typeof text === 'string' ? text : '';
  if (!t.trim()) return { ok: true };
  return latinHit(t, !!opts.name) || koHit(t) || jaHit(t) ? { ok: false } : { ok: true };
}

/** 여러 칸을 한꺼번에 — 하나라도 걸리면 사용자에게 돌려줄 문구, 아니면 null (액션이 { error }로 돌려준다) */
export function contentError(...texts: (string | null | undefined)[]): string | null {
  return texts.some((t) => !checkText(t).ok) ? INAPPROPRIATE : null;
}
/** 이름 · 핸들용 (더 엄격) */
export function nameError(...texts: (string | null | undefined)[]): string | null {
  return texts.some((t) => !checkText(t, { name: true }).ok) ? INAPPROPRIATE : null;
}
/** 고친 칸만: 이전 값과 같으면 검사하지 않는다 (예전에 저장된 글은 그대로 두고 저장할 수 있다) */
export const changed = (next: string | null | undefined, prev: string | null | undefined): string | null => (next === prev ? null : next ?? null);

/** 던지는 쪽을 위한 예외 (lib 안쪽에서 쓴다) */
export class ContentError extends Error { constructor() { super(INAPPROPRIATE); this.name = 'ContentError'; } }
export function assertClean(...texts: (string | null | undefined)[]): void { if (contentError(...texts)) throw new ContentError(); }
