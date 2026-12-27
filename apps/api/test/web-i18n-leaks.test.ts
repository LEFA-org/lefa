// 한국어 · 일본어 화면에 영어가 새는 것을 막는다: 복수형 단위 · 서버 액션 메시지 (알림 문장은 notifications-i18n.int.test.ts)
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { CATALOGS } from '../../web/src/i18n';
import { localizeReply, serverMessage } from '../../web/src/lib/server-message';

const WEB = resolve(__dirname, '../../web/src');
const API = resolve(__dirname, '../src');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : []; });
const LANGS = ['ko', 'ja'] as const;

/** `t.plural(` 뒤의 인자를 괄호 짝에 맞춰 잘라 둘째 인자(단위 낱말)의 글자들을 모은다 */
function pluralWords(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/\bt\.plural\(/g)) {
    const args = ['']; let depth = 0; let quote = '';
    for (let i = m.index! + m[0].length; i < src.length; i++) {
      const c = src[i]!;
      if (quote) { if (c === quote) quote = ''; } else if (c === "'" || c === '"' || c === '`') quote = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (!depth) break; depth--; }
      else if (c === ',' && !depth) { args.push(''); continue; }
      args[args.length - 1] += c;
    }
    // 삼항의 조건에 있는 글자('instagram')는 빼고 결과 쪽만
    const word = args[1] ?? '';
    for (const s of (word.includes('?') ? word.slice(word.indexOf('?')) : word).matchAll(/'([^']+)'/g)) out.push(s[1]!);
  }
  return out;
}

describe('plural units', () => {
  it('every t.plural word has a unit in ko and ja', () => {
    const words = new Set(walk(WEB).flatMap((f) => pluralWords(readFileSync(f, 'utf8'))));
    expect(words.has('project draft')).toBe(true);
    for (const lang of LANGS) expect([...words].filter((w) => !CATALOGS[lang][`unit:${w}`]), lang).toEqual([]);
  });
});

// 액션이 돌려주는 메시지가 있는 곳. 빼는 것: 상거래(꺼져 있고 화면이 영어) · Litor API만 쓰는 말
const SOURCES = ['actions', 'lib/external-links.ts', 'lib/collections.ts', 'lib/compare.ts', 'lib/conversions.ts', 'lib/creator-feedback.ts', 'lib/entitlements.ts', 'lib/feedback.ts',
  'lib/founding.ts', 'lib/guide', 'lib/idempotency.ts', 'lib/moderation.ts', 'lib/photo-events.ts', 'lib/media-export-jobs.ts', 'lib/media-projects.ts', 'lib/media-project-config.ts',
  'lib/project-links.ts', 'lib/support.ts', 'lib/big-upload.ts', 'lib/media-project-save.ts', 'lib/photo-image-project.ts', 'lib/revision-upload.ts'];
const LITOR_ONLY = new Set(['partId must be a part instance id as a decimal string.', 'localPoint must be three numbers.', 'localNormal must be three numbers.', 'This pin had no part. Send localPoint in the part’s coordinates too.']);

/** 값이 섞인 메시지: 서버가 실제로 만드는 모양 */
const BUILT = [
  'You already imported this list on 3 Jan 2027. Importing it again adds the same 1,204 pieces a second time.',
  'Added 1,204 pieces in 30 lines.', 'Added 1,204 pieces in 30 lines — 1 needs a check.', 'Added 12 pieces in 3 lines — 2 need a check.', 'Added 12 pieces in 3 lines · 4 skipped.',
  'Added 12 pieces in 3 lines — 1 needs a check · 4 skipped.', 'Added 12 pieces in 3 lines — 2 need a check · 4 skipped.',
  'Enter a quantity from 1 to 9,999.', 'Enter a quantity from 0 to 9,999.', 'Use a quantity from 0 to 9999.',
  'Added 2 × Brick 2 x 4 · Red.', 'Added 2 × Brick 2 x 4 · Red — needs a check.', 'Added 2 × Brick 2 x 4 · Red to your Wanted List.',
  'Added 120 pieces from Red tower.', 'Added 120 pieces to My parts.', '3001x isn’t in the LDraw library.', 'Marked as Brick 2 x 4.', 'Using Red for Brick 2 x 4.',
  'Too many tries. Wait 15 minutes, or reset your password.', 'Too many tries. Wait 15 minutes.', 'The model changed to v3',
  '1 photo added', '3 photos added', '2 videos added', '4 files added', 'Uploaded v3. Converting…', 'Cancelled v3', 'v3 is now current.',
  'v3 is now current. 1 pinned comment needs a check.', 'v3 is now current. 2 pinned comments need a check.', 'Approved 3.', '@alex is taken.',
  'Order L-1001 is on its way. You can delete your account once it’s delivered or cancelled.', 'We sent a link to a@b.com',
  'A work can have up to 5 sales and download links.', 'You can have up to 50 collections.', 'A project can have up to 10 links.', 'Give the project a name (up to 80 characters).',
  'Up to 5 links.', 'Link 2 must start with https://.', 'Write at least 10 characters.', 'Keep it under 2,000 characters.', 'Over 5 MB — pick a smaller image.',
  'You’ve sent 5 today — thank you. You can send more tomorrow. For something urgent, use Contact Lefa.',
  'You’ve used all 3 videos for this month. It resets on 2027-02-01.', 'You’ve used all 1 image in this benefit.', 'You’ve used all 5 invite links in this benefit.',
  'Version 3 not found.', 'Version 3 is already converted, so there is nothing to cancel.', 'Version 3 isn’t converting, so there is nothing to cancel.', 'Version 3 is already converted.',
  'Version 3 is still stopping. Try again in a moment.', 'The uploaded file for version 3 is missing, so it can’t be converted again. Upload it again instead.',
  'You have 3 versions still converting — wait for them to finish first.', '10 of 10 spots taken. Close the round or raise the limit first.', 'No account @alex.',
];

describe('server action messages', () => {
  it('every literal message or error an action returns has ko and ja', () => {
    const found = new Set<string>();
    for (const src of SOURCES) {
      const p = `${API}/${src}`;
      for (const f of statSync(p).isDirectory() ? walk(p) : [p]) {
        if (f.endsWith('actions/commerce.ts')) continue;
        const text = readFileSync(f, 'utf8');
        const exprs = [...text.matchAll(/\b(?:message|error|formError)\s*:\s*((?:[^,\n{}]|\$\{[^}]*\})*)/g)].map((m) => m[1]!.replace(/`[^`]*`/g, ''));
        const fails = [...text.matchAll(/\bfail\('[A-Z_]+', ('(?:[^'\\\n]|\\.)*')/g)].map((m) => m[1]!);
        for (const e of [...exprs, ...fails]) for (const s of e.matchAll(/(?<![=!]==? )'([A-Z](?:[^'\\\n]|\\.)*)'/g)) if (/[a-z]/.test(s[1]!) && !LITOR_ONLY.has(s[1]!)) found.add(s[1]!);
      }
    }
    expect(found.has('Moved to drafts')).toBe(true);
    for (const lang of LANGS) expect([...found].filter((s) => !CATALOGS[lang][s]), lang).toEqual([]);
  });

  it('messages with values in them are translated too', () => {
    for (const lang of LANGS) expect(BUILT.filter((s) => serverMessage(lang, s) === s), lang).toEqual([]);
    expect(serverMessage('ko', 'v3 is now current. 2 pinned comments need a check.')).toContain('2');
    expect(serverMessage('ko', 'You’ve used all 3 videos for this month. It resets on 2027-02-01.')).not.toMatch(/video|reset/);
    expect(serverMessage('en', 'Moved to drafts')).toBe('Moved to drafts');
    expect(serverMessage('ko', 'Something nobody wrote down')).toBe('Something nobody wrote down');
  });

  it('a reply is translated in message, error and the failed list, and nothing else is touched', () => {
    const r = { ok: true, message: 'Moved to drafts', id: 'x', failed: [{ id: '1', error: 'Not found.' }] };
    expect(localizeReply('ko', r)).toEqual({ ok: true, message: '초안으로 옮겼어요', id: 'x', failed: [{ id: '1', error: CATALOGS.ko['Not found.'] }] });
    expect(localizeReply('en', r)).toBe(r);
    expect(localizeReply('ko', undefined)).toBeUndefined();
    // 화면이 영어 원문과 견주는 말은 그대로 둔다 (PriceSummary)
    expect(localizeReply('ko', { message: 'Prices are already up to date.' }).message).toBe('Prices are already up to date.');
  });

  it('every way of calling an action goes through the translator', () => {
    for (const f of ['lib/api.ts', 'lib/media/upload.ts']) expect(readFileSync(`${WEB}/${f}`, 'utf8'), f).toContain('localizeReply(');
  });
});
