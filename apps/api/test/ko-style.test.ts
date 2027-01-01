// 한국어 카탈로그 기계 검사 (apps/web/src/i18n/ko/*.ts — 영어 문장이 키). 문체는 사람이 고치되, 정규식으로 잡히는 규칙만 여기서 막는다.
// 규칙: placeholder(변수·태그 보존) · particle(조사 자리표시) · blank(앞뒤 공백) · newline(줄바꿈 개수) · formal(격식체) · pronoun(번역투 대명사)
//       · chatbot(줘요 · 줄게요 · 줘서 · 줘도) · command(문장 끝 ~하세요) · ratio(N개 중 M개) · bullet(문장 속 ' · ') · vague(이 숫자 · 이 수치 · 이것도)
// 기존 위반은 ko-style-baseline/<카탈로그>.json에 `키::규칙`으로 적어 두고 새 위반만 실패시킨다. 고친 위반이 목록에 남아 있어도 실패한다 (목록은 줄어들기만 한다).
// 기준선이 카탈로그마다 한 파일이라, 자기 카탈로그만 고치는 작업은 자기 기준선 파일만 건드린다 (병합 충돌 없음).
// 목록 다시 만들기: KO_STYLE_UPDATE=1 pnpm -F api exec vitest run test/ko-style.test.ts
//   일부만: KO_STYLE_UPDATE=1 KO_STYLE_ONLY=media-director,analytics (카탈로그 이름, 쉼표로 구분) · 규칙별 개수 보기: KO_STYLE_REPORT=1
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '../../web/src/i18n/ko');
const BASELINE_DIR = resolve(__dirname, 'ko-style-baseline');
const ONLY = (process.env.KO_STYLE_ONLY ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const UPDATE = process.env.KO_STYLE_UPDATE === '1';
const REPORT = process.env.KO_STYLE_REPORT === '1';

// 격식체가 맞는 문서 카탈로그 (법적 문서 본문). 규칙 formal · pronoun을 건너뛴다. 다른 규칙은 여기서도 지킨다
const FORMAL_FILES = new Set(['legal', 'legal-notices', 'privacy']);

type Rule = 'placeholder' | 'particle' | 'blank' | 'newline' | 'formal' | 'pronoun' | 'chatbot' | 'command' | 'ratio' | 'bullet' | 'vague';
const RULES: Rule[] = ['placeholder', 'particle', 'blank', 'newline', 'formal', 'pronoun', 'chatbot', 'command', 'ratio', 'bullet', 'vague'];
const WHAT: Record<Rule, string> = {
  placeholder: '영어 키의 {변수} · <0>태그</0> · %s가 값에 같은 이름 · 같은 개수로 있어야 한다',
  particle: '조사 자리표시(은(는) · 이(가) · (으)로 …)는 쓰지 않는다 — 문장을 바꿔 피한다',
  blank: '값이 비었거나, 키에 없는 앞뒤 공백이 있다',
  newline: '줄바꿈(\\n) 개수가 키와 같아야 한다',
  formal: '~합니다 · ~습니다 · ~십시오 같은 격식체 대신 해요체 (법적 문서 제외)',
  pronoun: '당신 · 그것을 · 이것을 · 우리의 같은 번역투 대명사는 쓰지 않는다 (법적 문서 제외)',
  chatbot: '챗봇 말투(보여 줘요 · 알려 줄게요 · 해 줘서)는 쓰지 않는다 — 서비스가 하는 일은 “~가 나와요 · ~를 알려드려요”로 쓴다 (법적 문서 제외)',
  command: '문장 끝 ~하세요 명령 대신 “~해 주세요 · ~해 보세요”나 평서문 (법적 문서 제외)',
  ratio: '“N개 중 M개” 직역은 쓰지 않는다 — 라벨이면 {n}/{max}, 문장이면 “{n}개만”처럼 쓴다 (법적 문서 제외)',
  bullet: '문장(~요 · ~다로 끝나는 값) 속 나열에 ` · ` 대신 쉼표와 와/과를 쓴다 — 짧은 라벨의 `A · B`는 괜찮다 (법적 문서 제외)',
  vague: '“이 숫자 · 이 수치 · 이것도”처럼 가리키는 말 대신 대상을 직접 쓴다 (법적 문서 제외)',
};

const PARTICLES = ['은(는)', '는(은)', '이(가)', '가(이)', '을(를)', '를(을)', '(으)로', '으로(로)', '과(와)', '와(과)', '(이)', '(을)', '(은)'];
const PRONOUNS = ['당신', '그것을', '이것을', '우리의'];

// 정규식 규칙 (조사 · 오탐은 LEFA_ko_ux_aitone_scan.md §4). 견줘요(비교)는 챗봇 말투가 아니다. 무료로 줘요(값을 치르지 않고 준다)도 마찬가지다
const CHATBOT = /(?<!견)(?<!무료로 )(줘요|줄게요|줘서|줘도)/;
const COMMAND = /(?<![보주])세요(?![가-힣])/;
const RATIO = /(\{\w+\}|\d)[가-힣]{0,2} 중 (\{\w+\}|\d)/;
const BULLET = /[가-힣A-Za-z0-9)}”’] · [가-힣A-Za-z0-9({“‘].*[요다][.?!]?$/;
const VAGUE = /이 숫자|이 수치|이것(?![가-힣]*을)/;

/** ㅂ받침 글자 + 니다/니까 (합니다 · 습니다 · 입니다 · 됩니다 · 갑니까) 또는 십시오 */
const isFormal = (s: string) => {
  if (/십시오/.test(s)) return true;
  for (const m of s.matchAll(/니[다까]/g)) {
    const code = (s.codePointAt(m.index! - 1) ?? 0) - 0xac00;
    if (m.index! > 0 && code >= 0 && code < 11172 && code % 28 === 17) return true;
  }
  return false;
};

/** {name} · <0> · </0> · %s — 영어 키에서 실제로 쓰이는 모양들 (웹 lib/i18n의 fill은 {\w+}만 채운다) */
const tokens = (s: string) => [...s.matchAll(/\{\w+\}|<\/?\d+>|%[sdf]/g)].map((m) => m[0]).sort();
const count = (s: string, ch: string) => s.split(ch).length - 1;

/** 'X|맥락'(ctx)은 영어 X, 'unit:단위'(plural)는 {n} 하나만 쓴다 — 웹 lib/i18n의 makeT와 같은 규칙 */
const english = (key: string) => (key.startsWith('unit:') ? null : key.replace(/\|[a-z0-9 -]+$/i, ''));

type Hit = { file: string; key: string; rule: Rule; value: string };

function check(file: string, key: string, value: string): Hit[] {
  const hit = (rule: Rule): Hit => ({ file, key, rule, value });
  const out: Hit[] = [];
  const en = english(key);
  const want = en === null ? ['{n}'] : tokens(en);
  if (tokens(value).join('\u0000') !== want.join('\u0000')) out.push(hit('placeholder'));
  if (PARTICLES.some((p) => value.includes(p))) out.push(hit('particle'));
  const lead = (s: string) => /^\s*/.exec(s)![0], tail = (s: string) => /\s*$/.exec(s)![0];
  // 앞 문장에 이어 붙는 조각 키(", {n} of them hidden inside")는 값이 공백으로 시작해도 된다
  const glued = en !== null && /^[,.;:·—–)\]]/.test(en);
  if (!value.trim() || (en !== null && ((!glued && lead(value) !== lead(en)) || tail(value) !== tail(en)))) out.push(hit('blank'));
  if (en !== null && count(value, '\n') !== count(en, '\n')) out.push(hit('newline'));
  if (!FORMAL_FILES.has(file)) {
    if (isFormal(value)) out.push(hit('formal'));
    if (PRONOUNS.some((p) => value.includes(p))) out.push(hit('pronoun'));
    if (CHATBOT.test(value)) out.push(hit('chatbot'));
    if (COMMAND.test(value)) out.push(hit('command'));
    if (RATIO.test(value)) out.push(hit('ratio'));
    if (BULLET.test(value)) out.push(hit('bullet'));
    if (VAGUE.test(value)) out.push(hit('vague'));
  }
  return out;
}

const id = (h: Hit) => `${h.file}::${h.key}::${h.rule}`;
let hits: Hit[] = [];
let total = 0;
let baseline = new Set<string>();

beforeAll(async () => {
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.ts')).sort()) {
    const file = f.replace(/\.ts$/, '');
    const mod = (await import(/* @vite-ignore */ `${DIR}/${f}`)) as Record<string, unknown>;
    for (const val of Object.values(mod)) {
      if (!val || typeof val !== 'object' || !Object.values(val).every((v) => typeof v === 'string')) continue;
      for (const [key, value] of Object.entries(val as Record<string, string>)) { total++; hits.push(...check(file, key, value)); }
    }
  }
  if (UPDATE) {
    // 카탈로그마다 파일 하나. 위반이 없으면 파일을 지운다. KO_STYLE_ONLY가 있으면 그 카탈로그만 다시 만든다
    mkdirSync(BASELINE_DIR, { recursive: true });
    const files = readdirSync(DIR).filter((x) => x.endsWith('.ts')).map((x) => x.replace(/\.ts$/, ''));
    for (const file of ONLY.length ? ONLY : files) {
      const path = resolve(BASELINE_DIR, `${file}.json`);
      const mine = [...new Set(hits.filter((h) => h.file === file).map((h) => `${h.key}::${h.rule}`))].sort();
      if (mine.length) writeFileSync(path, `[\n${mine.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n]\n`);
      else rmSync(path, { force: true });
    }
  }
  if (existsSync(BASELINE_DIR)) {
    for (const f of readdirSync(BASELINE_DIR).filter((x) => x.endsWith('.json')).sort()) {
      const file = f.replace(/\.json$/, '');
      for (const entry of JSON.parse(readFileSync(resolve(BASELINE_DIR, f), 'utf8')) as string[]) baseline.add(`${file}::${entry}`);
    }
  }
});

describe('Korean catalogs: mechanical style rules', () => {
  it('reads every ko catalog file', () => {
    expect(readdirSync(DIR).filter((x) => x.endsWith('.ts')).length).toBeGreaterThanOrEqual(85);
    expect(total).toBeGreaterThan(5000);
    });

  for (const rule of RULES) {
    it(`${rule}: ${WHAT[rule]}`, () => {
      const now = new Map(hits.filter((h) => h.rule === rule).map((h) => [id(h), h.value]));
      const fresh = [...now].filter(([k]) => !baseline.has(k)).map(([k, v]) => `${k}\n      → ${v}`);
      const stale = [...baseline].filter((k) => k.endsWith(`::${rule}`) && !now.has(k));
      expect(fresh, `새 위반 ${fresh.length}건 — 값을 고친다 (규칙: ${WHAT[rule]})`).toEqual([]);
      expect(stale, `고쳐진 위반 ${stale.length}건이 기준선(ko-style-baseline/<카탈로그>.json)에 남아 있다 — KO_STYLE_UPDATE=1 KO_STYLE_ONLY=<카탈로그>로 목록을 다시 만든다`).toEqual([]);
    });
  }
});

afterAll(() => {
  if (!REPORT) return;
  const lines = RULES.map((r) => {
    const mine = hits.filter((h) => h.rule === r);
    const inBase = mine.filter((h) => baseline.has(id(h))).length;
    const ex = mine.slice(0, 3).map((h) => `      ${h.file}: "${h.key}" → "${h.value}"`).join('\n');
    return `  ${r.padEnd(12)} ${String(mine.length).padStart(5)}건 (기준선 ${inBase})\n${ex}`;
  });
  console.log(`\nko-style 위반 현황 (검사한 키 ${total}개 · 총 ${hits.length}건 · 기준선 ${baseline.size}줄)\n${lines.join('\n')}\n`);
});
