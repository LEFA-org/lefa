import { Award, BadgeCheck, Blocks, CalendarCheck, Clapperboard, CreditCard, Factory, FileText, Flag, Funnel, Gift, Inbox, Mail, Package, Rocket, ScrollText, Users, type LucideIcon } from 'lucide-react';

// Ops 사이드바의 메뉴 구성 (시안 v3). 운영 화면은 영어만이다.
// match: 이 주소들이 이 메뉴의 화면이다 (상세 · 옛 목록 포함). 기존 주소는 하나도 없애지 않는다
export type NavKey = 'testers' | 'inbox' | 'publication' | 'reports';
export type NavItem = { href: string; label: string; icon: LucideIcon; count?: NavKey; match?: string[]; keywords?: string[] };
export type NavGroup = { label: string | null; items: NavItem[] };

export const NAV: NavGroup[] = [
  { label: null, items: [{ href: '/ops', label: 'Today', icon: CalendarCheck }] },
  { label: 'People', items: [
    { href: '/ops/testers', label: 'Testers', icon: Users, count: 'testers', match: ['/ops/testers', '/ops/access'], keywords: ['cbt', 'access', 'invite', 'approve', 'applied'] },
    { href: '/ops/applications', label: 'Founding applications', icon: Award, keywords: ['founding', 'creators'] },
    { href: '/ops/entitlements', label: 'Benefits', icon: Gift, keywords: ['entitlements', 'perks'] },
  ] },
  { label: 'Inbox', items: [{ href: '/ops/inbox', label: 'Inbox', icon: Inbox, count: 'inbox', match: ['/ops/inbox', '/ops/support', '/ops/feedback'], keywords: ['support', 'feedback', 'messages'] }] },
  { label: 'Review', items: [
    { href: '/ops/publications', label: 'Publication', icon: BadgeCheck, count: 'publication', keywords: ['public review'] },
    { href: '/ops/reports', label: 'Reports & appeals', icon: Flag, count: 'reports', keywords: ['moderation'] },
  ] },
  { label: 'Product', items: [
    { href: '/ops/media', label: 'Media Lab', icon: Clapperboard, keywords: ['media', 'jobs'] },
    { href: '/ops/funnel', label: 'Funnel', icon: Funnel, keywords: ['analytics'] },
  ] },
  { label: 'Launch', items: [
    { href: '/ops/waitlist', label: 'Waitlist', icon: Mail, keywords: ['mail', 'campaign'] },
    { href: '/ops/launch', label: 'Launch', icon: Rocket, keywords: ['phase', 'checklist'] },
  ] },
  { label: 'System', items: [{ href: '/ops/audit', label: 'Audit log', icon: ScrollText }] },
];

// 직접 판매가 켜져 있을 때만
export const COMMERCE_NAV: NavGroup = { label: 'Commerce', items: [
  { href: '/ops/quotes', label: 'Quotes', icon: FileText },
  { href: '/ops/orders', label: 'Orders', icon: Package },
  { href: '/ops/suppliers', label: 'Suppliers', icon: Factory },
  { href: '/ops/payments', label: 'Payments', icon: CreditCard },
] };

export const OPS_LOGO = Blocks;

export const navGroups = (commerce: boolean): NavGroup[] => (commerce ? [...NAV, COMMERCE_NAV] : NAV);

const isOn = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** 지금 주소가 속한 메뉴 (없으면 null) */
export function activeItem(path: string, groups: NavGroup[]): { group: NavGroup; item: NavItem } | null {
  if (path === '/ops') return { group: groups[0]!, item: groups[0]!.items[0]! };
  let best: { group: NavGroup; item: NavItem; len: number } | null = null;
  for (const group of groups) for (const item of group.items) {
    if (item.href === '/ops') continue;
    for (const base of item.match ?? [item.href]) if (isOn(path, base) && (!best || base.length > best.len)) best = { group, item, len: base.length };
  }
  return best;
}

/** 메뉴 안의 옛 목록 화면 (기능 · 주소는 그대로): 위 줄과 제목에 이 이름을 한 단계 더 적는다 */
export const SUB: [string, string][] = [['/ops/access', 'Access history'], ['/ops/support', 'Support requests'], ['/ops/feedback', 'Feedback dashboard']];
export const subLabel = (path: string): string | null => SUB.find(([base]) => isOn(path, base))?.[1] ?? null;
