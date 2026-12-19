import { describe, expect, it } from 'vitest';
import { acceptedLocales, languageForCountry, localeForCountry, pickLocale } from '../src/lib/locale';

describe('screen language', () => {
  it('uses the saved choice first', () => {
    expect(pickLocale('ja', 'ko-KR,ko;q=0.9', 'KR')).toBe('ja');
    expect(pickLocale('fr', 'ko', null)).toBe('ko'); // 모르는 값은 무시
  });
  it('follows the browser order by q value, and keeps English when nothing else is listed', () => {
    expect(pickLocale(null, 'ko-KR,ko;q=0.9,en-US;q=0.8')).toBe('ko');
    expect(pickLocale(null, 'en-US,en;q=0.9,ko;q=0.8')).toBe('en');
    expect(pickLocale(null, 'fr-FR,fr;q=0.9,ja;q=0.5')).toBe('en'); // ja는 잠시 멈춤(PAUSED_LOCALES)
    expect(pickLocale(null, 'ko;q=0, en')).toBe('en');
    expect(pickLocale(null, 'de')).toBe('en');
    expect(pickLocale(null, null)).toBe('en');
    expect(acceptedLocales('en;q=0.5, ko;q=0.9, ja')).toEqual(['ko', 'en']);
  });
  it('starts in Korean or Japanese for someone connecting from there whose browser also lists it', () => {
    expect(pickLocale(null, 'en-US,en;q=0.9,ko;q=0.8', 'KR')).toBe('ko');
    expect(pickLocale(null, 'en-US,ja;q=0.5', 'jp')).toBe('en'); // ja는 잠시 멈춤
    expect(pickLocale(null, 'en-US,en;q=0.9', 'KR')).toBe('en'); // 브라우저가 한국어를 안 적었다
    expect(pickLocale(null, 'en-US,ko;q=0.8', 'US')).toBe('en');
    expect(localeForCountry('KR')).toBe('ko'); expect(localeForCountry('US')).toBeNull(); expect(localeForCountry(null)).toBeNull();
  });
  it('sets the language from the country picked at signup: Korea Korean, every other country English (Japanese is paused)', () => {
    expect(languageForCountry('KR')).toBe('ko'); expect(languageForCountry('jp')).toBe('en'); // ja는 잠시 멈춤
    for (const c of ['US', 'GB', 'DE', 'FR', 'CN', 'BR', 'AU']) expect(languageForCountry(c)).toBe('en');
    expect(languageForCountry(null)).toBe('en'); expect(languageForCountry('')).toBe('en');
  });
});
