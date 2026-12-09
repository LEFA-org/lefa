// 실제 레고처럼 보이기 2단계 (LEFA_viewer_realism_plan §3 R1 · R3 · R5): 부품 겉면(finish) · 둥근 모서리(bevel) · 품질 모드.
// three를 쓰지 않는 순수 함수와 값만 둔다 — 웹 화면(@lefa/viewer/realism)이 three 없이 가져다 쓰고, 테스트가 WebGL 없이 돈다.
//
// 겉면은 parts.json에서 알아낸다: instances[].color는 LDraw 색 번호, colors[]에 그 번호의 이름이 있다 (litor-pack이 LDConfig 이름의 _를 띄어 쓴 것,
// 예: "Chrome Silver" · "Pearl Gold" · "Rubber Black" · "Trans Clear"). LDConfig가 없는 변환기는 이름이 "C383"처럼 나오므로 번호 표를 먼저 본다.
// glb 재질은 모두 거칠기 0.4 · 금속 0이라 (litor-pack glb.rs) 겉면 정보가 없다 — 변환기를 바꾸지 않고 뷰어가 정한다.

/** 부품 겉면. abs = 보통 레고 플라스틱 */
export type Finish = 'abs' | 'matte' | 'transparent' | 'chrome' | 'metallic' | 'pearl' | 'rubber' | 'speckle' | 'glitter';
/** 반짝이 · 얼룩 알갱이의 색 */
export type FleckTint = 'silver' | 'gold' | 'copper' | 'white';
/** 한 부품 복사본의 겉면 (같은 것끼리 한 재질로 그린다) */
export type Surface = { finish: Finish; fleck: FleckTint | null };

type FinishLook = {
  roughness: number; metalness: number; clearcoat: number; clearcoatRoughness: number; specularIntensity: number;
  /** 환경(스튜디오 소프트박스) 반사 세기 — 금속은 비친 빛이 곧 색이라 더 세게 */
  envMapIntensity: number;
  /** 알갱이: 셀 크기(mm) · 알갱이가 있는 셀의 비율 · 알갱이 거칠기. null이면 없음 */
  fleck: { cellMm: number; fraction: number; roughness: number } | null;
};

/**
 * 모든 숫자는 여기 한 곳에 — TBD (눈으로 맞춘 시작값이고 잰 값이 아니다. 실제 사진과 나란히 놓고 사람이 다시 본다).
 *  - finishes: 겉면마다 MeshPhysicalMaterial 값. abs는 #130에서 맞춘 값 그대로 (Standard 화면 · Media Lab이 그대로 보이게)
 *  - fleckColors: 알갱이 색 (sRGB)
 *  - bevel: 가짜 둥근 모서리 — 모서리에서 widthMm 안쪽의 법선을 이웃 면 쪽으로 휜다. strength 1이면 모서리에서 45°
 *  - quality: 이보다 약한 기기는 처음에 Standard
 */
export const REALISM = {
  finishes: {
    abs: { roughness: 0.32, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.22, specularIntensity: 1, envMapIntensity: 1, fleck: null },
    matte: { roughness: 0.58, metalness: 0, clearcoat: 0, clearcoatRoughness: 0, specularIntensity: 0.6, envMapIntensity: 1, fleck: null },
    transparent: { roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 1, envMapIntensity: 1, fleck: null },
    chrome: { roughness: 0.06, metalness: 1, clearcoat: 0, clearcoatRoughness: 0, specularIntensity: 1, envMapIntensity: 1.8, fleck: null },
    metallic: { roughness: 0.34, metalness: 0.85, clearcoat: 0.25, clearcoatRoughness: 0.25, specularIntensity: 1, envMapIntensity: 1.6, fleck: null },
    pearl: { roughness: 0.3, metalness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.12, specularIntensity: 1, envMapIntensity: 1.4, fleck: null },
    rubber: { roughness: 0.85, metalness: 0, clearcoat: 0, clearcoatRoughness: 0, specularIntensity: 0.35, envMapIntensity: 1, fleck: null },
    speckle: { roughness: 0.32, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.22, specularIntensity: 1, envMapIntensity: 1, fleck: { cellMm: 0.3, fraction: 0.5, roughness: 0.25 } },
    glitter: { roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 1, envMapIntensity: 1, fleck: { cellMm: 0.35, fraction: 0.3, roughness: 0.1 } },
  } satisfies Record<Finish, FinishLook>,
  fleckColors: { silver: '#b4b8c2', gold: '#d6ac4c', copper: '#c07a4a', white: '#ffffff' } satisfies Record<FleckTint, string>,
  bevel: { widthMm: 0.65, strength: 1 },
  quality: { minCores: 4, minMemoryGB: 4 },
} as const;

// LDConfig.ldr (2024 판)의 겉면 표지(CHROME · PEARLESCENT · METAL · RUBBER · GLITTER · SPECKLE)를 번호로. 이름이 "C<번호>"뿐일 때 쓴다
const CODES: [Finish, number[]][] = [
  ['chrome', [60, 61, 62, 63, 64, 334, 383]],
  ['metallic', [80, 81, 82, 87, 300, 10045, 10046, 10049]],
  ['pearl', [83, 134, 135, 137, 142, 147, 148, 150, 176, 178, 179, 183, 184, 185, 186, 187, 189, 200, 296, 297, 315, 316, 346]],
  ['rubber', [65, 256, 273, 324, 350, 375, 406, 449, 490, 496, 504, 511]],
  ['glitter', [114, 117, 129, 302, 339, 341, 10351]],
  ['speckle', [75, 76, 132, 133]],
  // 우윳빛 · 야광 · 전도성 검정: 광택 없이 뿌옇다
  ['matte', [21, 79, 294, 329, 342]],
];
const BY_CODE = new Map(CODES.flatMap(([f, codes]) => codes.map((c) => [c, f] as const)));

const norm = (s: unknown) => (typeof s === 'string' ? s : '').replace(/_/g, ' ').trim().toLowerCase();

/** 색 이름 · 번호 → 겉면. 이름이 먼저 (새 색도 맞는다), 이름이 "C<번호>" · "Unknown"이면 번호 표 */
export function finishOfColor(color: { code?: number | null; name?: string | null; alpha?: number | null } | null | undefined): Finish {
  if (!color) return 'abs';
  const n = norm(color.name);
  const has = (re: RegExp) => re.test(n);
  // 순서가 중요하다: "Rubber Pearl Gold"는 고무, "Glitter Trans Clear"는 반짝이 (투명보다 먼저)
  if (has(/\bchrome\b/)) return 'chrome';
  if (has(/\brubber\b/)) return 'rubber';
  if (has(/\bglitter\b/)) return 'glitter';
  if (has(/\bspeckle\b/)) return 'speckle';
  if (has(/\b(milky|glow in dark|conductive|matte|fabric)\b/)) return 'matte';
  if (has(/\bmetallic (silver|green|gold|dark gr[ae]y|copper|light blue|pink|light pink)\b/)) return 'metallic';
  if (has(/\b(pearl|metallic|metal|flat silver|copper|titanium|cool silver|reddish gold)\b/)) return 'pearl';
  const byCode = typeof color.code === 'number' ? BY_CODE.get(color.code) : undefined;
  if (byCode) return byCode;
  if ((typeof color.alpha === 'number' && color.alpha < 1) || has(/\b(trans|opal)\b/)) return 'transparent';
  return 'abs';
}

/** 타이어 · 고무 부품은 검정(0)으로 만든 모델이 많다 — 부품 이름 · 분류로 고무 */
export function isRubberPart(part: { name?: string | null; category?: string | null } | null | undefined): boolean {
  if (!part) return false;
  return /^(tyre|tire)s?$/.test(norm(part.category)) || /^(tyre|tire|rubber)\b/.test(norm(part.name));
}

/** 알갱이 색: 이름에 금 · 구리가 있으면 그 색, 반짝이(투명)는 흰빛, 나머지는 은 */
export function fleckTintOf(finish: Finish, name: unknown): FleckTint | null {
  if (!REALISM.finishes[finish].fleck) return null;
  const n = norm(name);
  if (/\bgold\b/.test(n)) return 'gold';
  if (/\bcopper\b/.test(n)) return 'copper';
  return finish === 'glitter' ? 'white' : 'silver';
}

/** 한 복사본의 겉면: 색이 먼저, 보통 플라스틱 · 무광 색인데 타이어 부품이면 고무 */
export function surfaceOf(color: Parameters<typeof finishOfColor>[0], part?: Parameters<typeof isRubberPart>[0]): Surface {
  let finish = finishOfColor(color);
  if ((finish === 'abs' || finish === 'matte') && isRubberPart(part)) finish = 'rubber';
  return { finish, fleck: fleckTintOf(finish, color?.name) };
}
export const surfaceKey = (s: Surface) => (s.fleck ? `${s.finish}:${s.fleck}` : s.finish);
export const ABS: Surface = { finish: 'abs', fleck: null };

/**
 * glb 재질의 투명 여부와 맞춘다: 투명 노드(alphaMode BLEND)인데 색 이름으로 모르면 유리, 불투명 노드인데 이름만 투명이면 보통 플라스틱
 * (재질의 투명도는 litor-pack이 노드마다 정한 것이 맞다)
 */
export function finishForMaterial(finish: Finish, transparent: boolean): Finish {
  if (transparent && finish === 'abs') return 'transparent';
  if (!transparent && (finish === 'transparent' || finish === 'glitter')) return finish === 'glitter' ? 'speckle' : 'abs';
  return finish;
}

// ── 품질 모드 (R5): Standard = #130까지의 모습, Realistic = + 둥근 모서리
export type Quality = 'standard' | 'realistic';
export const isQuality = (v: unknown): v is Quality => v === 'standard' || v === 'realistic';
export const QUALITY_STORAGE_KEY = 'lefa:quality';

/** 이 기기 · 모델에 맞는 처음 품질. 모르는 값(null)은 약하다고 보지 않는다 (Safari는 deviceMemory가 없다) */
export function autoQuality(d: { cores?: number | null; memoryGB?: number | null; mobile?: boolean; heavy?: boolean }): Quality {
  const q = REALISM.quality;
  if (d.heavy || d.mobile) return 'standard';
  if (typeof d.cores === 'number' && d.cores > 0 && d.cores < q.minCores) return 'standard';
  if (typeof d.memoryGB === 'number' && d.memoryGB > 0 && d.memoryGB < q.minMemoryGB) return 'standard';
  return 'realistic';
}

/** 주소의 ?quality=standard|realistic (QA용). 없거나 이상하면 null */
export function qualityFromSearch(search: string | null | undefined): Quality | null {
  try { const v = new URLSearchParams(search ?? '').get('quality'); return isQuality(v) ? v : null; } catch { return null; }
}

type Store = { getItem: (k: string) => string | null } | null | undefined;
/** 이 기기에 저장한 품질 (localStorage lefa:quality). 못 읽거나 이상하면 null */
export function readQualityChoice(store: Store): Quality | null {
  try { const v = store?.getItem(QUALITY_STORAGE_KEY); return isQuality(v) ? v : null; } catch { return null; }
}

/** 처음 품질: 주소(QA) → 이 기기에 저장한 것 → 기기 · 모델로 정한 것 */
export function resolveQuality(fromUrl: Quality | null, stored: Quality | null, auto: Quality): Quality {
  return fromUrl ?? stored ?? auto;
}

type Nav = { userAgent?: string; maxTouchPoints?: number; hardwareConcurrency?: number; deviceMemory?: number; userAgentData?: { mobile?: boolean } };
/**
 * 작품 화면 · Studio 미리보기의 처음 품질 (브라우저 값을 넘겨 받는 순수 함수): ?quality= → lefa:quality → 기기 · 모델.
 * heavy: 삼각형이 EDGE_HEAVY_TRIANGLES를 넘는 모델 (테두리를 처음에 끄는 것과 같은 기준)
 */
export function chooseQuality(env: { search?: string | null; store?: Store; nav?: Nav | null; screenWidth?: number; heavy?: boolean }): Quality {
  return resolveQuality(qualityFromSearch(env.search), readQualityChoice(env.store), deviceQuality(env));
}

/** 브라우저 값으로 본 자동 품질 (저장값 · 주소는 보지 않는다) — 보기 옵션의 "Auto"가 지금 무엇인지 */
export function deviceQuality(env: { nav?: Nav | null; screenWidth?: number; heavy?: boolean }): Quality {
  const nav = env.nav ?? null;
  return autoQuality({ cores: nav?.hardwareConcurrency ?? null, memoryGB: nav?.deviceMemory ?? null, mobile: isMobileDevice(nav, env.screenWidth), heavy: env.heavy });
}

// ── 고르는 화면 (보기 옵션 › 품질): 자동 · 표준 · 실감. 자동은 저장하지 않는다 — 고르면 키를 지워서 기기 · 모델을 다시 따른다
export type QualityChoice = 'auto' | Quality;
export const QUALITY_CHOICES: readonly QualityChoice[] = ['auto', 'standard', 'realistic'];

/** 저장한 값 · 자동으로 정한 값 (· 주소 ?quality=) → 고른 것(라디오)과 실제로 그리는 품질. 주소가 가장 먼저, 다음 저장값, 없으면 자동 */
export function qualityState(stored: Quality | null, auto: Quality, fromUrl: Quality | null = null): { choice: QualityChoice; effective: Quality } {
  return { choice: stored ?? 'auto', effective: resolveQuality(fromUrl, stored, auto) };
}

/** 고른 것을 이 기기에 남긴다: Standard · Realistic은 저장, Auto는 키를 지운다. 저장소를 못 써도 조용히 넘어간다 */
export function writeQualityChoice(store: { setItem: (k: string, v: string) => void; removeItem: (k: string) => void } | null | undefined, choice: QualityChoice): void {
  try { if (choice === 'auto') store?.removeItem(QUALITY_STORAGE_KEY); else if (isQuality(choice)) store?.setItem(QUALITY_STORAGE_KEY, choice); } catch { /* 저장소를 못 쓰는 브라우저 */ }
}

/** 모바일인지: userAgentData.mobile → UA의 Mobi/Android/iPhone/iPad → 터치만 되는 작은 화면 */
export function isMobileDevice(nav: { userAgent?: string; maxTouchPoints?: number; userAgentData?: { mobile?: boolean } } | null | undefined, screenWidth?: number): boolean {
  if (!nav) return false;
  if (typeof nav.userAgentData?.mobile === 'boolean') return nav.userAgentData.mobile;
  if (/Mobi|Android|iPhone|iPad|iPod/i.test(nav.userAgent ?? '')) return true;
  // iPadOS 사파리는 데스크톱 UA — 터치가 되고 화면이 작으면 모바일로
  return (nav.maxTouchPoints ?? 0) > 1 && typeof screenWidth === 'number' && screenWidth > 0 && screenWidth < 1100;
}
