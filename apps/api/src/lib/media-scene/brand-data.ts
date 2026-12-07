// 브랜드 프리셋의 내용 (ML-105 · IA-14 · D-05): 색 1 ~ 3개 · 글자 모양 기본값 · 손잡이(@handle) · 끝맺는 말. 순수 — 웹 · 서버 · 스냅샷 검증이 같이 쓴다 (import 없음).
// 로고는 여기 없다 — 프리셋 행의 logo_media_id (서버가 lib/media로 확인 · 저장한다)

/**
 * 고를 수 있는 글꼴: 미리보기와 내보내기(둘 다 이 브라우저의 캔버스)가 똑같이 그리는, 앱에 들어 있는 글꼴만.
 * 지금은 Wanted Sans 하나 (root.tsx가 싣는다). 사용자 글꼴 파일은 받지 않는다 — 글꼴 라이선스 결정 전 (TBD)
 */
export const BRAND_FONTS = ['wanted-sans'] as const;
export type BrandFont = (typeof BRAND_FONTS)[number];
export const BRAND_FONT_NAME: Record<BrandFont, string> = { 'wanted-sans': 'Wanted Sans' };
export const BRAND_WEIGHTS = [400, 500, 700] as const;
export type BrandWeight = (typeof BRAND_WEIGHTS)[number];
export const BRAND_ALIGNS = ['left', 'center', 'right'] as const;
export type BrandAlign = (typeof BRAND_ALIGNS)[number];

/** 한도. TBD — 사람이 정하지 않은 임시값 */
export const BRAND_LIMITS = {
  /** 한 사람의 프리셋 수 */
  perUser: 5,
  nameMax: 40,
  colorsMin: 1,
  colorsMax: 3,
  /** 손잡이 · 크레딧 줄 ("@brickmaker · Instructions on Lefa") */
  handleMax: 60,
  /** 끝맺는 말 ("Get the instructions on lefa.pics") */
  outroMax: 80,
} as const;

/**
 * 색의 쓰임: 1 = 제목 · 큰 글자, 2 = 둘째 줄 · 작은 글자(없으면 1), 3 = 끝맺는 말 · 행동 유도(없으면 1).
 * 굵기는 제목 · 작은 글자 따로, 정렬은 모두 같이
 */
export type BrandData = {
  colors: string[];
  font: BrandFont;
  titleWeight: BrandWeight;
  bodyWeight: BrandWeight;
  align: BrandAlign;
  handle: string | null;
  outro: string | null;
};

export const DEFAULT_BRAND: BrandData = { colors: ['#ffffff'], font: 'wanted-sans', titleWeight: 700, bodyWeight: 500, align: 'left', handle: null, outro: null };

/** 프로젝트에 적용한 브랜드 (스냅샷 · media_projects.brand): 프리셋이 나중에 바뀌거나 지워져도 그때의 값 그대로 */
export type AppliedBrand = { presetId: string | null; name: string; data: BrandData; logoAssetId: string | null };

const HEX = /^#[0-9a-f]{6}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 한 줄 글: 제어 문자 · 줄바꿈을 빼고 공백을 하나로. 빈 글은 null */
const line = (v: unknown): string | null => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() || null : null);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

export type BrandIssue = { field: 'name' | 'colors' | 'font' | 'titleWeight' | 'bodyWeight' | 'align' | 'handle' | 'outro' | 'data'; error: string };

/** 프리셋 이름 (화면이 보낸 것). 빈 이름 · 너무 긴 이름은 null */
export function cleanBrandName(v: unknown): string | null {
  const s = line(v);
  return s && s.length <= BRAND_LIMITS.nameMax ? s : null;
}

/** 화면 · 저장된 값 → 깨끗한 BrandData. 모르는 값은 기본값으로 바꾸지 않고 거절한다 (고른 것과 다른 것이 저장되지 않게) */
export function validateBrandData(x: unknown): { ok: true; data: BrandData } | { ok: false; issues: BrandIssue[] } {
  if (!isObj(x)) return { ok: false, issues: [{ field: 'data', error: 'Reload the page and try again.' }] };
  const issues: BrandIssue[] = [];
  const colors = Array.isArray(x.colors) ? x.colors : null;
  if (!colors || colors.length < BRAND_LIMITS.colorsMin || colors.length > BRAND_LIMITS.colorsMax || !colors.every((c) => typeof c === 'string' && HEX.test(c))) {
    issues.push({ field: 'colors', error: 'Choose one to three colours.' });
  }
  if (!(BRAND_FONTS as readonly unknown[]).includes(x.font)) issues.push({ field: 'font', error: 'Choose a font from the list.' });
  for (const k of ['titleWeight', 'bodyWeight'] as const) if (!(BRAND_WEIGHTS as readonly unknown[]).includes(x[k])) issues.push({ field: k, error: 'Choose a weight from the list.' });
  if (!(BRAND_ALIGNS as readonly unknown[]).includes(x.align)) issues.push({ field: 'align', error: 'Choose how text lines up.' });
  const handle = x.handle == null ? null : line(x.handle);
  if (x.handle != null && typeof x.handle !== 'string') issues.push({ field: 'handle', error: 'Reload the page and try again.' });
  else if (handle && handle.length > BRAND_LIMITS.handleMax) issues.push({ field: 'handle', error: `Keep the handle or credit line to ${BRAND_LIMITS.handleMax} characters.` });
  const outro = x.outro == null ? null : line(x.outro);
  if (x.outro != null && typeof x.outro !== 'string') issues.push({ field: 'outro', error: 'Reload the page and try again.' });
  else if (outro && outro.length > BRAND_LIMITS.outroMax) issues.push({ field: 'outro', error: `Keep the closing line to ${BRAND_LIMITS.outroMax} characters.` });
  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    data: {
      colors: (colors as string[]).map((c) => c.toLowerCase()), font: x.font as BrandFont, titleWeight: x.titleWeight as BrandWeight, bodyWeight: x.bodyWeight as BrandWeight,
      align: x.align as BrandAlign, handle, outro,
    },
  };
}

/** 스냅샷 · 프로젝트에 저장된 적용 기록의 모양 (검증만 — 값은 그대로 쓴다) */
export function validAppliedBrand(x: unknown): x is AppliedBrand {
  if (!isObj(x)) return false;
  if (!(x.presetId === null || (typeof x.presetId === 'string' && UUID.test(x.presetId)))) return false;
  if (typeof x.name !== 'string' || !x.name || x.name.length > BRAND_LIMITS.nameMax || x.name.includes('\u0000')) return false;
  if (!(x.logoAssetId === null || (typeof x.logoAssetId === 'string' && x.logoAssetId.length > 0 && x.logoAssetId.length <= 64))) return false;
  // 정리한 값과 같아야 한다 (저장된 jsonb는 키 순서가 바뀌니 칸마다 비교)
  const v = validateBrandData(x.data); const d = x.data as Record<string, unknown>;
  return v.ok && (Object.keys(v.data) as (keyof BrandData)[]).every((k) => JSON.stringify(v.data[k]) === JSON.stringify(d[k]));
}

/** 색 하나의 쓰임 (1 제목 · 2 둘째 줄 · 3 끝맺는 말) — 없으면 첫 색 */
export const brandColor = (d: BrandData, role: 'title' | 'body' | 'outro') => d.colors[role === 'title' ? 0 : role === 'body' ? 1 : 2] ?? d.colors[0]!;
