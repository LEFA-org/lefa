import { Check, Globe } from 'lucide-react';
import { DropdownMenu, IconButton, MenuItem, SegmentedControl } from 'ultima-ds';
import { LOCALE_NAMES, LOCALES, setLocale, useLocale, useT } from '@/lib/i18n';

const OPTIONS = LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l] }));

/** 계정 메뉴 안의 언어 항목 (언어 이름은 그 언어로) */
export function LanguageMenuItems() {
  const locale = useLocale();
  return <>{LOCALES.map((l) => <MenuItem key={l} icon={l === locale ? <Check size={16} /> : <span style={{ width: 16 }} />} selected={l === locale} onClick={() => l !== locale && setLocale(l)}>{LOCALE_NAMES[l]}</MenuItem>)}</>;
}

/** 설정 → Appearance */
export function LanguageSwitch() {
  const locale = useLocale(); const t = useT();
  return <SegmentedControl aria-label={t('Language')} value={locale} onValueChange={(l) => l !== locale && setLocale(l as typeof locale)} options={OPTIONS} />;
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
