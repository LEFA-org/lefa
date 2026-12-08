// 올린 원본에서 실제 조립 단계 세기 (편집기 D5 — 갤러리가 변환을 기다리지 않고 Assembly Preview를 잠그거나 연다). 순수 · 싸다: 줄을 한 번 훑는다.
// LDraw(.ldr · .mpd · .dat · .l3b) 글만 읽는다. Studio .io · LDD .lxf 같은 압축 파일은 변환기만 안다 — null (모름).
// 단계 = `0 STEP` 또는 `0 ROTSTEP …` 줄로 나뉜 구간 중 부품(1번 줄 — 부품 · 서브모델 놓기)이 있는 것. 주석(`0 // … step …`) · 파일 이름(`0 FILE house-step2.ldr`)은 세지 않는다.
// 변환기(litor_io is_step)는 낱말 STEP이 든 메타 줄을 모두 센다 — 그 차이는 보고서에 (이 저장소 밖)
const TEXT_EXT = /\.(ldr|mpd|dat|l3b)$/i;

/** 메타 줄이 단계 끝인지: 둘째 낱말이 STEP · ROTSTEP (대소문자 무시) */
export function isStepLine(line: string): boolean {
  const t = line.trim().split(/\s+/);
  return t[0] === '0' && !!t[1] && /^(ROT)?STEP$/i.test(t[1]);
}

/**
 * LDraw 글의 실제 단계 수: 주 모델(첫 파일)의 부품이 있는 단계 + 서브모델마다 (부품이 있는 단계 - 1) — 서브모델의 마지막 단계는 그것을 놓는 단계와 합쳐진다
 * (변환기 litor_io from_ldr와 같은 규칙). 단계 줄이 없는 모델은 1 (부품이 없으면 0)
 */
export function countSourceSteps(text: string): number {
  const sections: string[][] = [];
  let cur: string[] | null = null; let header = false;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    const t = line.split(/\s+/);
    if (t[0] === '0' && /^FILE$/i.test(t[1] ?? '')) {
      // 첫 FILE 앞의 머리 줄(부품 없음)은 주 모델이 아니다
      if (header && sections.length === 1 && !sections[0]!.some((l) => /^1\s/.test(l))) sections.pop();
      header = false; cur = []; sections.push(cur); continue;
    }
    if (t[0] === '0' && /^NOFILE$/i.test(t[1] ?? '')) { cur = null; continue; }
    if (!cur) { if (sections.length) continue; cur = []; sections.push(cur); header = true; }
    cur.push(line);
  }
  const placing = (lines: string[]) => {
    let n = 0; let has = false;
    for (const l of lines) {
      if (isStepLine(l)) { if (has) n++; has = false; continue; }
      if (/^1\s/.test(l)) has = true;
    }
    return n + (has ? 1 : 0);
  };
  const [main, ...subs] = sections;
  if (!main) return 0;
  return placing(main) + subs.reduce((sum, s) => sum + Math.max(0, placing(s) - 1), 0);
}

/** 올린 파일의 실제 단계 수 (갤러리의 "This file has 1 step."). 읽을 수 없는 형식이면 null */
export function sourceStepCount(bytes: Uint8Array, fileName: string): number | null {
  if (!TEXT_EXT.test(fileName)) return null;
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) return null; // 이름만 .ldr인 압축 파일
  return countSourceSteps(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
}
/** 올린 파일에 실제 조립 단계가 있는지 (2단계 이상 — 변환기의 capabilities.steps와 같은 기준). 읽을 수 없는 형식이면 null */
export function sourceHasSteps(bytes: Uint8Array, fileName: string): boolean | null {
  const n = sourceStepCount(bytes, fileName);
  return n === null ? null : n > 1;
}
