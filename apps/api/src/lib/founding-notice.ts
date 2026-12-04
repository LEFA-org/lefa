// Founding 알림 한 줄 (S2 · FND05 "Notifications · how decisions arrive"): 제목 · 설명 · 누르면 갈 곳. 앱 안 알림(queries/notifications)과 메일(worker/notify-mail)이 같은 말을 쓴다
// 워커도 읽는다: 순수 값만 두고 import하지 않는다
export const FOUNDING_LINE: Record<'received' | 'approved' | 'rejected' | 'duplicate' | 'granted' | 'revoked', [string, string, string]> = {
  received: ['Application received', 'We’ll answer by email and in Notifications.', '/founding-creators/application'],
  approved: ['You’re a Founding Creator', 'Your benefits are on. See what you get.', '/founding-creators/application'],
  rejected: ['About your Founding Creators application', 'It wasn’t accepted this time. See why.', '/founding-creators/application'],
  duplicate: ['About your Founding Creators application', 'It was closed because you’d already applied.', '/founding-creators/application'],
  granted: ['Lefa gave you a benefit', 'See it in Settings › Benefits.', '/settings/benefits'],
  revoked: ['Lefa removed a benefit', 'See Settings › Benefits.', '/settings/benefits'],
};
