import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`lefa-badge lefa-badge--${tone}`}>{children}</span>;
}

/** Shared wording + tone for every status enum in the schema. */
const STATUS: Record<string, [string, Tone]> = {
  // creation lifecycle
  draft: ['초안', 'neutral'], active: ['공개됨', 'success'], restricted: ['임시 제한', 'warning'], removed: ['삭제됨', 'danger'],
  // visibility
  private: ['비공개', 'neutral'], unlisted: ['링크 공개', 'info'], public: ['전체 공개', 'success'],
  // release
  in_review: ['검토 중', 'info'], published: ['배포 중', 'success'], paused: ['일시 중지', 'warning'],
  // rights
  submitted: ['검토 요청', 'info'], needs_info: ['보완 요청', 'warning'], approved: ['승인', 'success'], rejected: ['반려', 'danger'], revoked: ['철회', 'danger'],
  // moderation
  open: ['접수됨', 'info'], temporary_action: ['임시 조치', 'warning'], awaiting_response: ['소명 대기', 'warning'],
  resolved_restored: ['복원', 'success'], resolved_removed: ['삭제', 'danger'], dismissed: ['조치 없음', 'neutral'],
  // assets
  pending_upload: ['업로드 대기', 'neutral'], ready: ['정상', 'success'],
};

export function StatusBadge({ status }: { status: string }) {
  const [label, tone] = STATUS[status] ?? [status, 'neutral' as Tone];
  return <Badge tone={tone}>{label}</Badge>;
}
