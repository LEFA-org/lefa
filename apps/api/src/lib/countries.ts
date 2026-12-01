// 프로필의 나라 · 지역 (ISO 3166-1 alpha-2). 이름은 화면이 그 언어로 그린다 (Intl.DisplayNames)
export const COUNTRIES = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ '
  + 'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM '
  + 'PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ '
  + 'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
const KNOWN = new Set(COUNTRIES);
export const cleanCountry = (v: unknown): string | null => (typeof v === 'string' && KNOWN.has(v.toUpperCase()) ? v.toUpperCase() : null);
/** 🇰🇷 — 지역 표시 문자 두 개 */
export const flagOf = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

/** 언어만 있을 때 그 언어를 가장 많이 쓰는 나라 */
const LANG_COUNTRY: Record<string, string> = { ko: 'KR', ja: 'JP', zh: 'CN', de: 'DE', fr: 'FR', it: 'IT', es: 'ES', pt: 'BR', nl: 'NL', sv: 'SE', da: 'DK', nb: 'NO', fi: 'FI', pl: 'PL', cs: 'CZ', tr: 'TR', th: 'TH', vi: 'VN', id: 'ID', ru: 'RU', uk: 'UA', en: 'US' };
/** 언어 태그들에서 나라를 짐작한다 (Accept-Language 또는 navigator.languages): ko-KR → KR, 지역이 없으면 그 언어의 나라 */
export function guessCountry(languages: string | readonly string[] | null | undefined): string | null {
  const tags = typeof languages === 'string' ? languages.split(',').map((p) => p.trim().split(';')[0]!) : [...(languages ?? [])];
  for (const tag of tags) {
    const [lang, region] = tag.split('-');
    const byRegion = region && region.length === 2 ? cleanCountry(region) : null;
    if (byRegion) return byRegion;
    const byLang = lang ? cleanCountry(LANG_COUNTRY[lang.toLowerCase()]) : null;
    if (byLang) return byLang;
  }
  return null;
}
