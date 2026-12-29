// 알림 한 줄의 문장. 서버는 영어 조각(verb · subject)과 값(meta)을 주고, 화면은 여기서 완성 문장 키로 옮긴다 — 언어마다 어순이 달라 조각을 이어 붙이지 않는다.
// React · '@/' 경로를 쓰지 않는다: apps/api 테스트가 그대로 읽는다
import { statusOf } from '@api/lib/user-feedback-config';
import type { NotificationItem } from '@api/lib/queries/notifications';
import { wantedName } from './wanted-name';

type Vars = Record<string, string | number>;
type Tr = ((s: string, vars?: Vars) => string) & {
  plural: (n: number, word: string, many?: string) => string;
  ctx: (s: string, context: string, vars?: Vars) => string;
  date: (iso: string, opts?: Intl.DateTimeFormatOptions) => string;
};

/** line의 <0>…</0> · <1>…</1> · <2>…</2> 자리에 bold[0] · bold[1] · bold[2]를 굵게 넣는다 */
export type NotificationText = { line: string; bold: string[]; excerpt: string | null; action: string | null };

// 0: 보낸 사람, 1: 대상, 2: 그 밖의 사람 수
const ONE: Record<string, string> = {
  'liked your post': '<0>{who}</0> liked your post',
  'liked your comment on': '<0>{who}</0> liked your comment on <1>{subject}</1>',
  'commented on': '<0>{who}</0> commented on <1>{subject}</1>',
  'replied in your thread on': '<0>{who}</0> replied in your thread on <1>{subject}</1>',
  'pinned a comment on': '<0>{who}</0> pinned a comment on <1>{subject}</1>',
  'pinned comments on': '<0>{who}</0> pinned comments on <1>{subject}</1>',
  'marked your comment as resolved on': '<0>{who}</0> marked your comment as resolved on <1>{subject}</1>',
  'started following you': '<0>{who}</0> started following you',
  'sent your parts quote for': '<0>{who}</0> sent your parts quote for <1>{subject}</1>',
  'couldn’t quote your parts for': '<0>{who}</0> couldn’t quote your parts for <1>{subject}</1>',
  'finished your import': '<0>{who}</0> finished your import <1>{subject}</1>',
  'couldn’t finish your import': '<0>{who}</0> couldn’t finish your import <1>{subject}</1>',
  updated: '<0>{who}</0> updated <1>{subject}</1>',
};
/** 여럿이 한 일을 한 줄로 묶었을 때 */
const MANY: Record<string, string> = {
  'liked your post': '<0>{who}</0> and <2>{others}</2> liked your post',
  'liked your comment on': '<0>{who}</0> and <2>{others}</2> liked your comment on <1>{subject}</1>',
  'pinned comments on': '<0>{who}</0> and <2>{others}</2> pinned comments on <1>{subject}</1>',
};
const MODERATION: Record<string, string> = {
  hidden: 'Lefa hid your <1>{subject}</1>', restored: 'Lefa restored your <1>{subject}</1>', suspended: 'Lefa suspended your account',
  unsuspended: 'Your account is active again', appeal_rejected: 'Lefa kept its decision on your <1>{subject}</1>',
};
/** 제목이 없을 때 서버가 넣는 말 — 사용자가 쓴 제목은 옮기지 않는다 */
const FALLBACK = new Set(['your post', 'a private work', 'your Wanted List']);

export function notificationText(n: NotificationItem, t: Tr): NotificationText {
  const m = n.meta ?? {};
  const action = n.action ? t(n.action.label) : null;
  const out = (line: string, bold: string[] = [], excerpt: string | null = null): NotificationText => ({ line, bold, excerpt, action });
  if (n.unavailable) {
    return out(n.kind === 'annotation' || n.kind === 'resolved' ? t('A 3D comment you were mentioned in is no longer available. The post was deleted or made private.')
      : n.kind === 'like' ? t('A post you were notified about is no longer available. The post was deleted or made private.')
        : t('A comment you were notified about is no longer available. The post was deleted or made private.'));
  }
  const quoted = n.excerpt ? `“${n.excerpt}”` : null;
  if (n.kind === 'founding') return out(t(n.verb), [], n.excerpt ? `${t(n.excerpt)}${n.note ? ` “${n.note}”` : ''}` : null);
  if (n.kind === 'feedback') return out(t(n.verb), [], m.feedbackStatus ? `${t(statusOf(m.feedbackStatus)[1])}${quoted ? ` · ${quoted}` : ''}` : quoted);
  if (n.kind === 'support') return out(t('Lefa replied to your request'), [], quoted);
  if (n.kind === 'moderation') {
    const subject = m.title === undefined ? '' : `${t.ctx(m.kind ?? '', 'moderation')} “${m.title}”`;
    const until = m.until ? t.date(m.until, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
    const why = m.reason ? (until ? t('{reason} until {date}', { reason: t(m.reason), date: until }) : t(m.reason)) : null;
    const excerpt = m.action === 'hidden' || m.action === 'suspended' ? [why, m.message && `“${m.message}”`, m.action === 'hidden' ? t('Open it to appeal') : null].filter(Boolean).join(' · ') || null
      : m.action === 'restored' ? t('It’s visible again') : m.action === 'appeal_rejected' ? t('Your appeal was reviewed; it stays hidden') : null;
    return out(t(MODERATION[m.action ?? ''] ?? 'Lefa updated your <1>{subject}</1>'), ['', subject], excerpt);
  }
  if (n.kind === 'project_update') {
    return out(n.version ? t('Your saved work <0>{title}</0> was updated to v{version}', { title: '', version: n.version }) : t('Your saved work <0>{title}</0> was updated', { title: '' }), [n.subject && FALLBACK.has(n.subject) ? t(n.subject) : n.subject ?? '']);
  }

  const who = n.actor?.displayName ?? 'Lefa';
  let subject = n.subject && FALLBACK.has(n.subject) ? t(n.subject) : n.subject ?? '';
  let excerpt = n.kind === 'like' ? n.excerpt : quoted;
  if (n.kind.startsWith('quote_') && m.listName !== undefined) subject = wantedName(t, m.listName);
  if (n.kind.startsWith('quote_') && m.totalKrw) {
    const price = `₩${m.totalKrw.toLocaleString('en')}`;
    subject = `${subject || t('your Wanted List')} · ${m.options && m.options > 1 ? t('{n} options from {price}', { n: m.options, price }) : price}`;
  }
  if (n.kind.startsWith('import_')) {
    subject = `“${m.jobTitle ?? t.ctx('Import', 'job title')}”`;
    const failed = m.failed ?? 0;
    if (n.kind === 'import_failed') excerpt = failed ? t('{n} couldn’t be created', { n: failed }) : t('Some couldn’t be created');
    else {
      const posts = m.posts ? t.plural(m.posts, 'post') : null;
      const made = [m.projects ? t.plural(m.projects, 'project draft') : null, posts && (m.publicPosts ? t('{posts} published', { posts }) : posts)].filter(Boolean).join(' · ');
      const next = failed ? t('{n} couldn’t be created', { n: failed }) : m.publicPosts ? t('your posts are public now — your projects are still drafts') : t('review and publish them in Studio');
      excerpt = [made, next].filter(Boolean).join(' — ');
    }
  }
  if (n.kind.startsWith('instructions_')) {
    excerpt = [m.reportKind && t(m.reportKind), m.revision && `v${m.revision}`, m.step && t('step {n}', { n: m.step }), m.pdfPage && t('PDF page {n}', { n: m.pdfPage }), m.excerpt && `“${m.excerpt}”`].filter(Boolean).join(' · ') || null;
  }
  const others = n.others > 0 ? t.plural(n.others, 'other') : '';
  // 설명서 신고 · 완성 기록의 말은 guide 카탈로그가 "님이 …했어요 —" 모양으로 갖고 있다
  const line = n.kind.startsWith('instructions_') || n.kind === 'build_record' ? `<0></0> ${t(n.verb)}${subject ? ' <1></1>' : ''}`
    : t((n.others > 0 ? MANY[n.verb] : undefined) ?? ONE[n.verb] ?? ONE.updated!);
  return out(line, [who, subject, others], excerpt);
}
