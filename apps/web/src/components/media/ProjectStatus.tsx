// Media Lab v2 프로젝트 상태 배지 (D4 MLS01 카드 · MLS04 개요 · MLE01 위 막대). 상태는 로더가 정한다 (lib/media-project-status).
// data-state는 E2E가 읽는다
import { Tag } from 'ultima-ds';
import type { T } from '@/lib/i18n';
import type { ProjectState } from '@api/lib/media-project-status';

export const projectStatusTag = (t: T, s: ProjectState) => {
  const [label, color] = s.key === 'rendering' ? [t('Rendering · {pct}%', { pct: s.progress }), 'info'] as const
    : s.key === 'attention' ? [t('Needs attention'), 'warning'] as const : s.key === 'preparing' ? [t('Preparing files'), 'info'] as const
    : s.key === 'exported' ? [t('Exported'), 'success'] as const : s.key === 'archived' ? [t('Archived'), 'neutral'] as const : [t('Draft'), 'neutral'] as const;
  return <Tag color={color} dot data-state={s.key}>{label}</Tag>;
};
