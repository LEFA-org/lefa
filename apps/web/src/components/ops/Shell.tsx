import { ExternalLink, Menu, X } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AppShell, Avatar, Badge, Breadcrumb, CommandMenu, IconButton, Input, Sidebar, Tag } from '@/ui';
import Link from '@/components/Link';
import { usePathname, useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { activeItem, navGroups, OPS_LOGO, subLabel, type NavGroup, type NavKey } from './nav';
import '@/styles/ops-shell.css';

export type Badges = { invited: number; inbox: number; publication: number; reports: number; applications: number };
const COUNT: Record<NavKey, keyof Badges> = { testers: 'applications', inbox: 'inbox', publication: 'publication', reports: 'reports' };

// 페이지가 위 줄 오른쪽(칩 · 버튼)에 넣을 것을 여기로 보낸다
const Slot = createContext<HTMLElement | null>(null);
export function HeaderEnd({ children }: { children: ReactNode }) {
  const el = useContext(Slot);
  return el ? createPortal(children, el) : null;
}

function Nav({ groups, badges, path, big, onGo }: { groups: NavGroup[]; badges: Badges; path: string; big?: boolean; onGo?: () => void }) {
  const on = activeItem(path, groups)?.item.href;
  return (
    <nav aria-label="Ops" className={big ? 'ops-navbody ops-navbody--m' : 'ops-navbody'}>
      {groups.map((g) => (
        <div key={g.label ?? 'top'} className="ops-navgroup">
          {g.label && <div className="ops-navlabel">{g.label}</div>}
          {g.items.map((it) => {
            const n = it.count ? badges[COUNT[it.count]] : 0;
            return (
              <Link key={it.href} href={it.href} className={`ops-nav${big ? ' ops-nav--big' : ''}`} aria-current={on === it.href ? 'page' : undefined} onClick={onGo}>
                <it.icon size={16} aria-hidden /><span className="ops-nav__t">{it.label}</span>{n > 0 && <Badge count={n} />}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function Logo() { return <span className="ops-logo" aria-hidden><OPS_LOGO size={16} /></span>; }
function PhaseTag({ phase }: { phase: string }) { return <Tag color="neutral" dot={false}>{phase}</Tag>; }

/** 운영 화면 틀 (시안 v3): 왼쪽 사이드바 · 위 줄(위치) · 본문. 모바일은 서랍 (scrim만, 그림자 없음) */
export function OpsShell({ commerce, badges, children }: { commerce: boolean; badges: Badges; children: ReactNode }) {
  const path = usePathname(); const router = useRouter(); const { phase, viewer } = useRoot();
  const groups = useMemo(() => navGroups(commerce), [commerce]);
  const here = activeItem(path, groups);
  const [menu, setMenu] = useState(false); const [jump, setJump] = useState(false); const [slot, setSlot] = useState<HTMLElement | null>(null);
  const opener = useRef<HTMLButtonElement>(null); const drawer = useRef<HTMLDivElement>(null);
  const name = viewer?.displayName ?? 'Owner';
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => {
    if (!menu) return;
    const prev = document.activeElement as HTMLElement | null;
    drawer.current?.querySelector<HTMLElement>('button, a')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
      if (e.key !== 'Tab' || !drawer.current) return;
      const f = Array.from(drawer.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input'));
      if (!f.length) return;
      const first = f[0]!, last = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); (prev ?? opener.current)?.focus?.(); };
  }, [menu]);

  const jumpItems = useMemo(() => [
    ...groups.flatMap((g) => g.items.map((it) => ({ id: it.href, label: it.label, group: g.label ?? 'Ops', icon: <it.icon size={16} aria-hidden />, keywords: it.keywords, onSelect: () => router.push(it.href) }))),
    { id: '/ops/access', label: 'Access history', group: 'People', keywords: ['revoke', 'invite', 'history'], onSelect: () => router.push('/ops/access') },
    { id: '/ops/support', label: 'Support requests (list)', group: 'Inbox', keywords: ['support'], onSelect: () => router.push('/ops/support') },
    { id: '/ops/feedback', label: 'Feedback dashboard', group: 'Inbox', keywords: ['feedback'], onSelect: () => router.push('/ops/feedback') },
  ], [groups, router]);

  const jumpField = (size: 'md' | 'lg') => <Input size={size} readOnly placeholder="Jump to… ⌘K" aria-label="Jump to… (Ctrl or Command K)" aria-haspopup="dialog" value="" onChange={() => {}}
    onClick={() => { setMenu(false); setJump(true); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMenu(false); setJump(true); } }} />;
  const sub = subLabel(path);
  const groupCrumb = here && here.group.label !== here.item.label ? [{ label: here.group.label ?? 'Ops', href: here.group.label ? undefined : '/ops' }] : []; // 그룹과 메뉴 이름이 같으면(Inbox) 한 번만
  const crumbs = here ? [...groupCrumb, sub ? { label: here.item.label, href: here.item.href } : { label: here.item.label }, ...(sub ? [{ label: sub }] : [])] : [{ label: 'Ops' }];
  const foot = (size: 'md' | 'xl') => (
    <>
      <Avatar name={name} size="sm" tone="neutral" />
      <span className="ops-sidefoot__t"><b>{name}</b><span>Staff</span></span>
      <Link href="/" aria-label="Open LEFA" className="ops-ext" data-size={size}><ExternalLink size={16} aria-hidden /></Link>
    </>
  );

  return (
    <>
      <AppShell className="ops-shell" style={{ height: '100dvh' }}
        sidebar={<Sidebar className="ops-side" aria-label="Ops menu" title={<span className="ops-brand"><Logo />LEFA Ops</span>} actions={<PhaseTag phase={phase} />} top={jumpField('md')} footer={<div className="ops-sidefoot">{foot('md')}</div>}><Nav groups={groups} badges={badges} path={path} /></Sidebar>}
        header={(
          <div className="ops-head">
            <span className="ops-menubtn"><IconButton ref={opener} size="xl" icon={<Menu />} aria-label="Open menu" aria-haspopup="dialog" onClick={() => setMenu(true)} /></span>
            <Breadcrumb className="ops-crumbs" items={crumbs} aria-label="Location" />
            <b className="ops-mhead__t">{sub ?? here?.item.label ?? 'Ops'}</b>
            <span className="ops-grow" />
            <span className="ops-headend" ref={setSlot} />
          </div>
        )}>
        <Slot.Provider value={slot}>{children}</Slot.Provider>
      </AppShell>
      {menu && (
        <>
          <div className="ops-scrim" aria-hidden onClick={() => setMenu(false)} />
          <div className="ops-drawer" role="dialog" aria-modal="true" aria-label="Ops menu" ref={drawer}>
            <div className="ult-sidebar__header"><Logo /><div className="ult-sidebar__title">LEFA Ops</div><PhaseTag phase={phase} /><IconButton size="xl" icon={<X />} aria-label="Close menu" onClick={() => setMenu(false)} /></div>
            <div className="ult-sidebar__top">{jumpField('lg')}</div>
            <Nav groups={groups} badges={badges} path={path} big onGo={() => setMenu(false)} />
            <div className="ops-sidefoot">{foot('xl')}</div>
          </div>
        </>
      )}
      <CommandMenu open={jump} onOpenChange={setJump} items={jumpItems} placeholder="Jump to a page…" emptyText="No page with that name" />
    </>
  );
}
