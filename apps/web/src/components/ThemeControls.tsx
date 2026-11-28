'use client';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { MenuItem, SegmentedControl } from 'ultima-ds';
import { THEME_COOKIE, type ThemePref } from '@/lib/theme';

export const THEMES: { value: ThemePref; label: string; icon: React.ReactNode }[] = [
  { value: 'system', label: 'System', icon: <Monitor size={16} /> },
  { value: 'light', label: 'Light', icon: <Sun size={16} /> },
  { value: 'dark', label: 'Dark', icon: <Moon size={16} /> },
];

function applyTheme(pref: ThemePref) {
  document.cookie = `${THEME_COOKIE}=${pref}; path=/; max-age=31536000; samesite=lax`;
  const d = document.documentElement;
  d.dataset.themePref = pref;
  d.dataset.theme = pref === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : pref;
}

export function useTheme(initial: ThemePref): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = useState(initial);
  return [pref, (p) => { applyTheme(p); setPref(p); }];
}

/** 설정 → Appearance */
export function ThemeSwitch({ initial }: { initial: ThemePref }) {
  const [pref, setPref] = useTheme(initial);
  return <SegmentedControl aria-label="Theme" value={pref} onValueChange={setPref} options={THEMES} />;
}

/** 계정 메뉴 안의 테마 항목 */
export function ThemeMenuItems({ initial }: { initial: ThemePref }) {
  const [pref, setPref] = useTheme(initial);
  return <>{THEMES.map((t) => <MenuItem key={t.value} icon={t.icon} selected={pref === t.value} onClick={() => setPref(t.value)}>{t.label}</MenuItem>)}</>;
}
