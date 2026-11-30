// 알림 설정 (users.notification_prefs). 비어 있으면 아래 기본값 — Figma A01 Settings · Notifications
// 워커(메일 발송)도 이 파일을 쓴다: 순수 함수만 두고 서버 전용 import는 하지 않는다
import type { NotificationPrefs } from '@lefa/db';

/** 설정 표의 한 줄 = 알림 종류 하나 */
export const EVENTS = [
  { kind: 'annotation', label: '3D comments on my work', description: 'Pins on your projects and posts', inApp: true, email: true },
  { kind: 'reply', label: 'Replies to my comments', description: 'Including 3D threads you joined', inApp: true, email: true },
  { kind: 'resolved', label: 'My comment was resolved', inApp: true, email: false },
  { kind: 'comment', label: 'Comments', inApp: true, email: false },
  { kind: 'like', label: 'Likes', inApp: true, email: false },
  { kind: 'follow', label: 'New followers', inApp: true, email: false },
  { kind: 'project_update', label: 'Updates to saved projects', description: 'New versions and instructions', inApp: true, email: true },
  // 가져오기가 끝났거나 실패했을 때 — 한 줄 설정이 import_failed도 함께 다룬다
  { kind: 'import_done', label: 'Imports', description: 'When an import from Instagram or your files finishes or fails', inApp: true, email: true },
] as const satisfies readonly { kind: string; label: string; description?: string; inApp: boolean; email: boolean }[];

export type Channel = 'inApp' | 'email';
/** 3D 댓글 알림 범위: 모든 내 프로젝트 · 공개한 프로젝트만 (inApp 안의 키로 둔다) */
export const PINS_PUBLISHED_ONLY = 'pins_published_only';

export type ResolvedPrefs = {
  inApp: Record<string, boolean>;
  email: Record<string, boolean>;
  pinsPublishedOnly: boolean;
  /** 핀 알림을 한 시간에 한 번으로 묶는다 */
  groupPins: boolean;
  /** 물음표가 있는 핀만 */
  onlyQuestions: boolean;
};

export function resolvePrefs(raw: NotificationPrefs | null | undefined): ResolvedPrefs {
  const p = raw ?? {};
  const inApp: Record<string, boolean> = {}, email: Record<string, boolean> = {};
  for (const e of EVENTS) {
    inApp[e.kind] = p.inApp?.[e.kind] ?? e.inApp;
    email[e.kind] = p.email?.[e.kind] ?? e.email;
  }
  inApp.import_failed = inApp.import_done!; email.import_failed = email.import_done!;
  // 댓글 좋아요는 좋아요 설정을 따른다 (03-08)
  inApp.comment_like = inApp.like!; email.comment_like = email.like!;
  return { inApp, email, pinsPublishedOnly: p.inApp?.[PINS_PUBLISHED_ONLY] ?? false, groupPins: p.pins?.group ?? false, onlyQuestions: p.pins?.onlyQuestions ?? false };
}

/** 앱 안에서 감출 종류 (표에 없는 종류 — 견적 등 — 는 늘 보인다) */
export const hiddenKinds = (p: ResolvedPrefs) => Object.entries(p.inApp).filter(([, on]) => !on).map(([k]) => k);
/** 메일로 보낼 종류 */
export const emailKinds = (p: ResolvedPrefs) => Object.entries(p.email).filter(([, on]) => on).map(([k]) => k);
/** 핀 알림을 이 설정이 거르는지 (질문만) */
export const isQuestion = (excerpt: string | null | undefined) => (excerpt ?? '').includes('?');
