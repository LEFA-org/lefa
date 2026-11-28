// 화면 테마 — 고른 값은 쿠키에 두어 서버가 첫 HTML부터 맞는 테마로 그린다
export type ThemePref = 'system' | 'light' | 'dark';
export const THEME_COOKIE = 'lefa_theme';

export function parseTheme(v: string | null | undefined): ThemePref {
  return v === 'light' || v === 'dark' ? v : 'system';
}

/** 'system'이면 첫 그림 전에 기기 설정을 읽고, 기기 설정이 바뀌면 따라간다 (깜빡임 방지) */
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,m=matchMedia('(prefers-color-scheme: light)');function a(){if(d.dataset.themePref==='system')d.dataset.theme=m.matches?'light':'dark'}a();m.addEventListener('change',a)}catch(e){}})()`;
