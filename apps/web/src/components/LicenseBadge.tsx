import { Copyright, Globe, Scale } from 'lucide-react';
import { licenseInfo, licenseUrl, type LicenseKind } from '@api/lib/licenses';
import { useLocale, useT } from '@/lib/i18n';

const ICON: Record<LicenseKind, typeof Scale> = { reserved: Copyright, cc: Scale, 'public-domain': Globe, other: Copyright };

/**
 * 작품의 라이선스 표시 — 어디서든 이 한 가지 모양: 아이콘 + 이름(번역 키는 저장하는 값 그대로), Creative Commons는 그 언어의 라이선스 글로 가는 링크.
 * 이름 · 주소의 원본은 @api/lib/licenses
 */
export function LicenseBadge({ id }: { id: string | null | undefined }) {
  const t = useT(); const locale = useLocale();
  const l = licenseInfo(id); const Icon = ICON[l.kind]; const url = licenseUrl(l.id, locale);
  const name = t(l.id);
  return (
    <span className="lf-license" data-license={l.kind}>
      <Icon size={14} aria-hidden />
      {url ? <a className="lf-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} — ${t('License text')}`}>{name}</a> : <span>{name}</span>}
    </span>
  );
}
