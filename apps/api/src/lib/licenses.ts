// 작품 라이선스 — 목록 · 이름 · 라이선스 글 주소가 여기 한 곳에 있다. Studio의 고르기(웹 ProjectFields) · 저장(actions/studio) · 작품 페이지의 표시(LicenseBadge) ·
// 샘플 · 사진의 출처 줄(creditLine) · 내 데이터 내려받기가 모두 이것을 읽는다. 순수 모듈 (웹도 그대로 읽는다)
// 저장하는 값(= 번역 키)은 예전 그대로 id 문자열이다. 이름을 바꾸거나 새로 더하면 ko · ja 카탈로그(i18n/{ko,ja}/license.ts)도 함께 — apps/api/test/licenses.test.ts가 잡는다

export type LicenseKind = 'reserved' | 'cc' | 'public-domain' | 'other';
export type LicenseInfo = {
  /** 저장하는 값이자 화면의 이름(번역 키). 라이선스 이름은 번역하지 않는 표기라 ko · ja 글도 같은 코드를 쓴다 */
  id: string;
  kind: LicenseKind;
  /** 출처 줄(크레딧)에 쓰는 짧은 이름 */
  short: string;
  /** 라이선스 글. 없으면 null (모든 권리 보유 · 예전 값) */
  url: string | null;
  /** 창작자가 Studio에서 고를 수 있다 */
  selectable: boolean;
};

const cc = (id: string, path: string, selectable = true): LicenseInfo => ({ id, kind: 'cc', short: id, url: `https://creativecommons.org/licenses/${path}/`, selectable });

export const LICENSE_INFO: readonly LicenseInfo[] = [
  { id: 'All rights reserved', kind: 'reserved', short: 'All rights reserved', url: null, selectable: true },
  cc('CC BY 4.0', 'by/4.0'),
  cc('CC BY-SA 4.0', 'by-sa/4.0'),
  cc('CC BY-NC 4.0', 'by-nc/4.0'),
  cc('CC BY-NC-SA 4.0', 'by-nc-sa/4.0'),
  // CC BY 2.0은 남의 CC BY 2.0 작품(LDraw OMR 모델 등)을 그대로 올릴 때 — 다른 판으로 바꿔 달 권리가 없다
  cc('CC BY 2.0', 'by/2.0'),
  { id: 'CC0 (public domain)', kind: 'public-domain', short: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/', selectable: true },
  // 고르기에는 없지만 출처 줄에 나오는 것: Wikimedia Commons 사진(자유 이용 사진) · LDraw 샘플
  cc('CC BY-SA 2.0', 'by-sa/2.0', false),
  { id: 'LDraw sample model', kind: 'other', short: 'LDraw sample model', url: null, selectable: false },
];

/** 창작자가 고를 수 있는 라이선스 (고르기 칸의 순서) */
export const LICENSES: string[] = LICENSE_INFO.filter((l) => l.selectable).map((l) => l.id);
export const DEFAULT_LICENSE = 'All rights reserved';

/** 목록에 없는 값(예전 값 · 시드 값)도 그대로 보여 준다: 이름은 그 값, 글 주소는 없음 */
export function licenseInfo(id: string | null | undefined): LicenseInfo {
  const v = (id ?? '').trim() || DEFAULT_LICENSE;
  return LICENSE_INFO.find((l) => l.id === v) ?? { id: v, kind: 'other', short: v, url: null, selectable: false };
}

/** 라이선스 글 주소. Creative Commons는 언어별 요약 글(deed.ko · deed.ja)이 있어 화면 언어를 따른다 */
export function licenseUrl(id: string | null | undefined, locale: 'en' | 'ko' | 'ja' = 'en'): string | null {
  const u = licenseInfo(id).url;
  return u && locale !== 'en' ? `${u}deed.${locale}` : u;
}

/** 출처 줄: "Model: Orion Pobursky · CC BY 2.0". 번역하지 않는 데이터다 (샘플 · 사진의 출처 · 라이선스 표기) */
export function creditLine(role: string, who: string, license: string): string {
  return `${role}: ${who} · ${licenseInfo(license).short}`;
}

/**
 * 저장할 라이선스: 목록에 있는 것, 또는 지금 값 그대로 (목록 밖의 예전 값 · 시드 값은 고르기 칸에 남아 다시 보내진다).
 * 비었으면 기본값, 그 밖의 모르는 값은 받지 않고 지금 값을 둔다
 */
export function licenseOf(raw: unknown, current: string | null | undefined): string {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (!v) return DEFAULT_LICENSE;
  if (LICENSES.includes(v) || v === current) return v;
  return current || DEFAULT_LICENSE;
}
