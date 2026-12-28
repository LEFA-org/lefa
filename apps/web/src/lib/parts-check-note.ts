// React · '@/' 경로를 쓰지 않는다: apps/api 테스트가 그대로 읽는다
type Tr = (s: string, vars?: Record<string, string>) => string;

// 내 부품의 "확인 필요" 까닭은 서버가 영어 문장으로 저장한다(api lib/parts/lookup · import-rows, 여러 개면 '; '로 이어 붙임).
// 화면에서는 문장 틀을 알아보고 값만 뽑아 옮긴다. 모르는 문장은 그대로 보인다
const NOTES: [RegExp, string, string[]][] = [
  [/^BrickLink (.+) matches more than one LDraw part \((.+)\)$/, 'BrickLink {id} matches more than one LDraw part ({parts})', ['id', 'parts']],
  [/^BrickLink (.+) matches more than one (?:LDraw )?part$/, 'BrickLink {id} matches more than one LDraw part', ['id']],
  [/^BrickLink (.+) isn’t in the LDraw library$/, 'BrickLink {id} isn’t in the LDraw library', ['id']],
  [/^BrickLink colour (\d+) has no LDraw match$/, 'BrickLink colour {n} has no LDraw match', ['n']],
  [/^Rebrickable colour (\d+) has no LDraw match$/, 'Rebrickable colour {n} has no LDraw match', ['n']],
  [/^colour “(.*)” isn’t a colour number$/, 'colour “{value}” isn’t a colour number', ['value']],
  [/^part (.+) isn’t in the LDraw library$/, 'part {id} isn’t in the LDraw library', ['id']],
  [/^no colour given$/, 'no colour given', []],
  [/^BrickLink condition is “any” \(not new or used\) — saved as new, confirm it$/, 'BrickLink condition is “any” (not new or used) — saved as new, confirm it', []],
];

export function checkNote(t: Tr, note: string): string {
  return note.split('; ').map((s) => {
    for (const [re, key, names] of NOTES) {
      const m = re.exec(s);
      if (m) return t(key, Object.fromEntries(names.map((n, i) => [n, m[i + 1]!])));
    }
    return s;
  }).join(' · ');
}
