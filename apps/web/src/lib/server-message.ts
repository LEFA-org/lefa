// 서버 액션이 돌려주는 message · error는 영어다. 액션을 부르는 곳(lib/api · lib/media/upload)에서 한 번에 화면 언어로 옮긴다.
// 카탈로그 키가 그대로 있으면 그 번역, 값이 섞인 문장은 i18n/*/server-messages의 '{값}' 키와 맞춰 본다. 모르는 문장은 그대로.
// React · '@/' 경로를 쓰지 않는다: apps/api 테스트가 그대로 읽는다
import { CATALOGS } from '../i18n';
import { serverMessages } from '../i18n/ko/server-messages';

/** 화면이 영어 원문과 견줘 보이는 말 — 옮기는 일은 그 화면의 t()가 한다 (PriceSummary) */
const RAW = new Set(['Prices are already up to date.']);

// 글자가 많은(더 정확한) 모양부터 맞춰 본다
const TEMPLATES = Object.keys(serverMessages).filter((k) => /\{\w+\}/.test(k))
  .sort((a, b) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length)
  .map((key) => ({ key, re: new RegExp(`^${key.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, '(?<$1>.+?)')}$`) }));

export function serverMessage(locale: string, s: string): string {
  const cat = locale === 'ko' || locale === 'ja' ? CATALOGS[locale] : null;
  if (!cat || RAW.has(s)) return s;
  const exact = cat[s];
  if (exact) return exact;
  for (const { key, re } of TEMPLATES) {
    const m = re.exec(s);
    if (m) return cat[key]!.replace(/\{(\w+)\}/g, (_, k: string) => { const v = m.groups![k]!; return cat[`${v}|limit`] ?? v; });
  }
  return s;
}

/** 액션 결과의 message · error · formError와 failed[].error만 옮긴다. 바뀐 것이 없으면 받은 그대로 */
export function localizeReply<T>(locale: string, data: T): T {
  if (locale === 'en' || !data || typeof data !== 'object' || Array.isArray(data)) return data;
  const out = { ...data } as Record<string, unknown>; let changed = false;
  for (const k of ['message', 'error', 'formError']) {
    const v = out[k];
    if (typeof v !== 'string') continue;
    const next = serverMessage(locale, v);
    if (next !== v) { out[k] = next; changed = true; }
  }
  if (Array.isArray(out.failed)) {
    const failed = out.failed.map((f: unknown) => localizeReply(locale, f));
    if (failed.some((f, i) => f !== (out.failed as unknown[])[i])) { out.failed = failed; changed = true; }
  }
  return changed ? (out as T) : data;
}
