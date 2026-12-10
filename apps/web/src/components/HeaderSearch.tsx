import { ArrowDown, ArrowUp, Box, Clock, CornerDownLeft, Hash, Search, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { SearchInput } from 'ultima-ds';
import type { SearchSuggest } from '@api/routes/search';
import { profileHref } from '@api/lib/view';
import { useT, type T } from '@/lib/i18n';
import { rich } from './DocPage';
import { CreatorAvatar } from './CreatorChip';

const RECENT_KEY = 'lefa:recent-searches';
const EMPTY: SearchSuggest = { projects: [], creators: [], tags: [] };

function readRecent(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[]; } catch { return []; }
}
function writeRecent(list: string[]) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* 저장 못 해도 검색은 된다 */ }
}

type Item = { key: string; href: string; query?: string; icon?: ReactNode; label: ReactNode; meta?: string; onRemove?: () => void };
// chips: 태그처럼 줄바꿈되는 알약으로 보인다 (키보드로는 다른 항목과 똑같이 고른다)
type Group = { title: string; action?: ReactNode; items: Item[]; chips?: boolean };

const creatorMeta = (c: SearchSuggest['creators'][number], t: T) => [c.topCategory ? t(c.topCategory) : t('Creator'), t.plural(c.followers, 'follower')].join(' · ');

export function HeaderSearch() {
  const router = useRouter(); const t = useT();
  const pathname = usePathname();
  const params = useSearchParams();
  // 검색 결과 화면에서만 검색어를 채운다 (/parts?q= 같은 다른 화면의 q는 헤더 검색어가 아니다)
  const fromUrl = () => (pathname === '/search' ? params.get('q') ?? '' : '');
  const [q, setQ] = useState(fromUrl);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [data, setData] = useState<SearchSuggest>(EMPTY);
  const [recent, setRecent] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  // ⌘K / Ctrl+K는 브라우저에서만 알 수 있다 — 마운트 뒤에 보인다 (hydration 불일치 방지)
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); setRecent(readRecent()); }, []);

  // 다른 화면으로 가면 닫는다
  useEffect(() => { setOpen(false); setQ(fromUrl()); }, [pathname, params]); // eslint-disable-line react-hooks/exhaustive-deps

  // 입력이 잠깐 멈추면 추천을 받아 온다. 늦게 온 이전 응답은 버린다
  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q.trim())}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : EMPTY)).then((d: SearchSuggest) => { setData(d); setActive(-1); })
        .catch(() => {});
    }, q.trim() ? 150 : 0);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [q, open]);

  // 바깥을 누르면 닫는다
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const term = q.trim();
  const searchHref = (v: string) => `/search?q=${encodeURIComponent(v)}`;
  const removeRecent = (v: string) => { const next = recent.filter((r) => r !== v); setRecent(next); writeRecent(next); };
  const groups: Group[] = term ? [
    { title: '', items: [{ key: 'go', href: searchHref(term), query: term, icon: <Search size={16} />, label: rich(t('Search for <0>“{q}”</0>'), [(s) => <b>{s.replace('{q}', term)}</b>]) }] },
    { title: 'Works', items: data.projects.map((p) => ({ key: `p${p.id}`, href: `/projects/${p.id}`, query: term, icon: p.cover ? <img src={p.cover} alt="" className="lf-hsearch__thumb" /> : <span className="lf-hsearch__thumb"><Box size={14} /></span>, label: p.title, meta: [p.owner, p.category && t(p.category)].filter(Boolean).join(' · ') })) },
    { title: 'Creators', items: data.creators.map((c) => ({ key: `c${c.id}`, href: profileHref(c), icon: <CreatorAvatar c={c} size="sm" />, label: c.displayName, meta: creatorMeta(c, t) })) },
    { title: 'Tags', items: data.tags.map((tag) => ({ key: `t${tag}`, href: searchHref(tag), query: tag, icon: <Hash size={16} />, label: tag })) },
  ] : [
    { title: 'Recent searches', action: recent.length > 0 && <button type="button" className="lf-hsearch__clear" onClick={() => { setRecent([]); writeRecent([]); }}>{t('Clear all')}</button>,
      items: recent.map((r) => ({ key: `r${r}`, href: searchHref(r), query: r, icon: <Clock size={16} />, label: r, onRemove: () => removeRecent(r) })) },
    { title: 'Popular tags', chips: true, items: data.tags.map((tag) => ({ key: `t${tag}`, href: searchHref(tag), query: tag, label: `#${tag}` })) },
    { title: 'Creators', items: data.creators.map((c) => ({ key: `c${c.id}`, href: profileHref(c), icon: <CreatorAvatar c={c} size="sm" />, label: c.displayName, meta: creatorMeta(c, t) })) },
  ];
  const shown = groups.filter((g) => g.items.length > 0);
  const flat = shown.flatMap((g) => g.items);

  function go(item: Item | null) {
    const v = item?.query ?? term;
    if (v) { const next = [v, ...recent.filter((r) => r.toLowerCase() !== v.toLowerCase())].slice(0, 6); setRecent(next); writeRecent(next); }
    setOpen(false); input.current?.blur();
    router.push(item?.href ?? (v ? searchHref(v) : '/search'));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') { if (open) { e.preventDefault(); setOpen(false); } else input.current?.blur(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); setOpen(true);
      if (flat.length) setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % flat.length : (i <= 0 ? flat.length - 1 : i - 1)));
    }
  }

  const listId = `${id}-list`;
  const optId = (i: number) => `${id}-opt-${i}`;
  let index = -1;
  return (
    <div className="lf-hsearch" ref={box}>
      <form role="search" onSubmit={(e) => { e.preventDefault(); go(open && active >= 0 ? flat[active] ?? null : null); }}>
        <SearchInput ref={input} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
          placeholder={t('Search works, posts and creators')} hotkey="mod+k" showHotkey={mounted} aria-label={t('Search')} autoComplete="off"
          role="combobox" aria-autocomplete="list" aria-expanded={open && flat.length > 0} aria-controls={listId} aria-activedescendant={open && active >= 0 ? optId(active) : undefined} />
      </form>
      {open && flat.length > 0 && (
        <div className="lf-hsearch__panel" id={listId} role="listbox" aria-label={t('Suggestions')}>
          {shown.map((g) => (
            <div key={g.title || 'top'} role="group" aria-label={t(g.title || 'Search')}>
              {g.title && <div className="lf-hsearch__head" role="presentation"><span>{t(g.title)}</span>{g.action}</div>}
              {g.chips ? <div className="lf-hsearch__chips">{g.items.map((item) => {
                const i = ++index;
                return <div key={item.key} id={optId(i)} role="option" aria-selected={i === active} className="lf-hsearch__chip" onPointerEnter={() => setActive(i)} onClick={() => go(item)}>{item.label}</div>;
              })}</div> : g.items.map((item) => {
                const i = ++index;
                return (
                  <div key={item.key} id={optId(i)} role="option" aria-selected={i === active} className="lf-hsearch__item"
                    onPointerEnter={() => setActive(i)} onClick={() => go(item)}>
                    <span className="lf-hsearch__icon" aria-hidden>{item.icon}</span>
                    <span className="lf-hsearch__text"><span className="lf-clamp1">{item.label}</span>{item.meta && <span className="lf-hsearch__meta lf-clamp1">{item.meta}</span>}</span>
                    {item.onRemove && <button type="button" className="lf-hsearch__remove" aria-label={t('Remove {q} from recent searches', { q: item.query ?? '' })} onClick={(e) => { e.stopPropagation(); item.onRemove!(); }}><X size={14} /></button>}
                  </div>
                );
              })}
            </div>
          ))}
          <div className="lf-hsearch__foot" aria-hidden>
            <span><kbd><ArrowUp size={12} /></kbd><kbd><ArrowDown size={12} /></kbd>{t('Navigate')}</span>
            <span><kbd><CornerDownLeft size={12} /></kbd>{t('Search')}</span>
            <span><kbd>esc</kbd>{t('Close')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
