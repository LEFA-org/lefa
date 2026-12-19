import { Globe } from 'lucide-react';
import { DropdownMenu, IconButton, MenuItem, SegmentedControl } from 'ultima-ds';
import { LOCALE_NAMES, LOCALES, isPaused, setLocale, useLocale, useT } from '@/lib/i18n';

/** 잠시 멈춘 언어는 목록에서 뺀다. 이미 그 언어로 보고 있는 사람에겐 지금 고른 것만 남겨 둔다 */
const shown = (current: string) => LOCALES.filter((l) => !isPaused(l) || l === current);

/** 계정 메뉴 안의 언어 항목 (언어 이름은 그 언어로) */
export function LanguageMenuItems() {
  const locale = useLocale();
  return <>{shown(locale).map((l) => <MenuItem key={l} lang={l} selected={l === locale} onClick={() => l !== locale && setLocale(l)}>{LOCALE_NAMES[l]}</MenuItem>)}</>;
}

/** 설정 → Appearance */
export function LanguageSwitch() {
  const locale = useLocale(); const t = useT();
  return <SegmentedControl aria-label={t('Language')} value={locale} onValueChange={(l) => l !== locale && setLocale(l as typeof locale)} options={shown(locale).map((l) => ({ value: l, label: LOCALE_NAMES[l] }))} />;
}

/** 로그인하지 않은 사람: 머리의 지구 아이콘 */
export function LanguageButton() {
  const t = useT();
  return (
    <DropdownMenu aria-label={t('Language')} width={180} trigger={<IconButton variant="ghost" icon={<Globe size={18} />} aria-label={t('Language')} />}>
      <LanguageMenuItems />
    </DropdownMenu>
  );
}
