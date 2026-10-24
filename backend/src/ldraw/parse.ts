/**
 * Minimal LDraw (.ldr / .mpd) reader for BOM extraction (PRD S2 BLD-02, §5).
 * Runs on the server only; clients receive the result (BOM, stats) or a packed model, never raw paths.
 *
 * - MPD: "0 FILE name" sections; the first section is the main model.
 * - Type-1 lines reference a submodel (recursed, colour inherited via code 16) or a library part (counted).
 * - A reference is a *part* when it is not a submodel of this file; library lookup decides "known/unknown".
 */

export interface PartUse { partId: string; colorId: number; quantity: number }
export interface ParseResult {
  mainName: string;
  submodels: string[];
  bom: PartUse[];
  stats: {
    totalParts: number;
    uniqueParts: number;
    steps: number;
    /** Bounding box of part origins in LDU (1 LDU = 0.4 mm). An estimate, not geometry. */
    extentLdu: [number, number, number] | null;
  };
  /** Library files referenced directly by the model (normalised names, e.g. "3001.dat"). */
  references: string[];
  /**
   * Building steps of the main model (S7): top-level references per step, and the parts each step adds
   * with submodels expanded. Empty STEPs are skipped; content after the last STEP is a step of its own.
   */
  stepRefs: number[];
  stepParts: PartUse[][];
}

export class LDrawParseError extends Error {}

const MAX_DEPTH = 32;
const MAX_LINES = 400_000;
const MAX_PARTS = 200_000;

/** Same normalisation as three.js LDrawLoader so packed names line up with viewer lookups. */
export function normalizeRef(ref: string): string {
  let name = ref.trim().replace(/\\/g, '/').toLowerCase();
  if (name.startsWith('s/')) name = 'parts/' + name;
  else if (name.startsWith('48/') || name.startsWith('8/')) name = 'p/' + name;
  return name;
}

/** Part ID used in BOMs: file name without extension, lower case ("3001.dat" → "3001"). */
export function partIdOf(ref: string): string {
  return normalizeRef(ref).replace(/^parts\//, '').replace(/\.dat$/, '');
}

function splitSections(text: string): Map<string, string[]> {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > MAX_LINES) throw new LDrawParseError('모델 파일이 너무 큽니다.');
  const sections = new Map<string, string[]>();
  let current: string[] | null = null;
  let firstName: string | null = null;
  for (const line of lines) {
    const m = /^\s*0\s+FILE\s+(.+?)\s*$/i.exec(line);
    if (m) {
      const name = normalizeRef(m[1]!);
      current = [];
      sections.set(name, current);
      firstName ??= name;
      continue;
    }
    if (!current) {
      // Plain .ldr without FILE headers: one implicit main section.
      current = [];
      sections.set('__main__', current);
      firstName = '__main__';
    }
    current.push(line);
  }
  if (!firstName) throw new LDrawParseError('빈 모델 파일입니다.');
  // Ensure the main model is iterated first.
  const main = sections.get(firstName)!;
  sections.delete(firstName);
  return new Map([[firstName, main], ...sections]);
}

export function parseLDraw(text: string): ParseResult {
  if (text.includes('\u0000')) throw new LDrawParseError('텍스트 LDraw 파일이 아닙니다.');
  const sections = splitSections(text);
  const [mainName] = sections.keys();
  const counts = new Map<string, number>();
  const references = new Set<string>();
  let total = 0;
  let steps = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let sawType1 = false;
  const stepRefs: number[] = [0];
  const stepCounts: Array<Map<string, number>> = [new Map()];

  // transform: 3x4 matrix as [a,b,c,x, d,e,f,y, g,h,i,z]
  type M = number[];
  const IDENTITY: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  const mul = (p: M, c: M): M => {
    const r: M = new Array(12).fill(0);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        r[row * 4 + col] = p[row * 4]! * c[col]! + p[row * 4 + 1]! * c[4 + col]! + p[row * 4 + 2]! * c[8 + col]!;
      }
      r[row * 4 + 3] = p[row * 4]! * c[3]! + p[row * 4 + 1]! * c[7]! + p[row * 4 + 2]! * c[11]! + p[row * 4 + 3]!;
    }
    return r;
  };

  const walk = (name: string, color: number, transform: M, depth: number, stack: string[]) => {
    if (depth > MAX_DEPTH) throw new LDrawParseError('서브모델 중첩이 너무 깊습니다.');
    if (stack.includes(name)) throw new LDrawParseError(`서브모델 순환 참조: ${name}`);
    const lines = sections.get(name)!;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (depth === 0 && /^0\s+(STEP|ROTSTEP)\b/i.test(line)) {
        steps++;
        if (stepRefs[stepRefs.length - 1]! > 0) { stepRefs.push(0); stepCounts.push(new Map()); }
      }
      if (!line.startsWith('1')) continue;
      const tok = line.split(/\s+/);
      if (tok[0] !== '1' || tok.length < 15) throw new LDrawParseError(`잘못된 참조 줄: ${line.slice(0, 80)}`);
      sawType1 = true;
      const nums = tok.slice(1, 14).map(Number);
      if (nums.some((n) => !Number.isFinite(n))) throw new LDrawParseError(`숫자가 아닌 값: ${line.slice(0, 80)}`);
      const [code, x, y, z, a, b, c, d, e, f, g, h, i] = nums as [number, ...number[]];
      const ref = tok.slice(14).join(' ');
      const resolved = code === 16 ? color : code;
      const local: M = [a!, b!, c!, x!, d!, e!, f!, y!, g!, h!, i!, z!];
      const world = mul(transform, local);
      const sub = normalizeRef(ref);
      if (depth === 0) stepRefs[stepRefs.length - 1]! += 1;
      if (sections.has(sub)) {
        walk(sub, resolved, world, depth + 1, [...stack, name]);
        continue;
      }
      const key = `${partIdOf(ref)}|${resolved}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const stepMap = stepCounts[stepCounts.length - 1]!;
      stepMap.set(key, (stepMap.get(key) ?? 0) + 1);
      references.add(sub);
      if (++total > MAX_PARTS) throw new LDrawParseError('부품 수가 처리 한도를 넘었습니다.');
      for (let k = 0; k < 3; k++) {
        const v = world[k * 4 + 3]!;
        min[k] = Math.min(min[k]!, v);
        max[k] = Math.max(max[k]!, v);
      }
    }
  };
  walk(mainName!, 16, IDENTITY, 0, []);
  if (!sawType1) throw new LDrawParseError('부품 참조(타입 1 줄)가 없는 모델입니다.');

  const bom = [...counts.entries()]
    .map(([k, quantity]) => {
      const [partId, colorId] = k.split('|');
      return { partId: partId!, colorId: Number(colorId), quantity };
    })
    .sort((p, q) => p.partId.localeCompare(q.partId) || p.colorId - q.colorId);
  return {
    mainName: mainName!,
    submodels: [...sections.keys()].slice(1),
    bom,
    stats: {
      totalParts: total,
      uniqueParts: new Set(bom.map((r) => r.partId)).size,
      steps,
      extentLdu: total ? [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!].map((v) => Math.round(v)) as [number, number, number] : null,
    },
    references: [...references].sort(),
    stepRefs: stepRefs[stepRefs.length - 1] === 0 ? stepRefs.slice(0, -1) : stepRefs,
    stepParts: (stepRefs[stepRefs.length - 1] === 0 ? stepCounts.slice(0, -1) : stepCounts).map((m) => toUses(m)),
  };
}

function toUses(m: Map<string, number>): PartUse[] {
  return [...m.entries()]
    .map(([k, quantity]) => { const [partId, colorId] = k.split('|'); return { partId: partId!, colorId: Number(colorId), quantity }; })
    .sort((p, q) => p.partId.localeCompare(q.partId) || p.colorId - q.colorId);
}
