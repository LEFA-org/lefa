import { Award } from 'lucide-react';
import { Tag, Tooltip } from '@/ui';
import { useT } from '@/lib/i18n';

// Founding Creator 배지 (S2 · FND06 ~ 08 · FNDM03). 승인된 계정만 (CreatorRef.founding). 프로필 머리 · 작품 페이지 머리는 글자 태그,
// 작품 카드는 이름 뒤 아이콘 하나(14px) + 툴팁 — 스크린 리더는 "Founding Creator"로 읽는다. 댓글 · 알림 · 경로 표시에는 쓰지 않는다
export function FoundingTag() {
  const t = useT();
  return <Tag color="brand" className="lf-founding-tag">{t('Founding Creator')}</Tag>;
}

export function FoundingIcon() {
  const t = useT();
  return (
    <Tooltip content={t('Founding Creator')}>
      <span className="lf-founding-icon" tabIndex={0} role="img" aria-label={t('Founding Creator')}><Award size={14} aria-hidden /></span>
    </Tooltip>
  );
}
