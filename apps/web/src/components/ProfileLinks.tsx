import { AtSign, Blocks, ChevronDown, ChevronUp, Globe, Link2, Plus, ShoppingBag, X } from 'lucide-react';
import { useState } from 'react';
import { Button, Field, IconButton, Input, NativeSelect } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { checkLinkUrl, MAX_PROFILE_LINKS, PROFILE_KINDS } from '@api/lib/link-policy';
import type { ProfileLink } from '@lefa/db';

// 프로필의 이름 붙은 링크 (S1 · PTF-03 · 06): Settings › Profile에서 종류 · 이름 · 주소 · 순서를 고치고, 공개 프로필에 그 순서로 보인다
type Kind = ProfileLink['kind'];
export const KIND: Record<Kind, string> = { website: 'Website', instagram: 'Instagram', rebrickable: 'Rebrickable', shop: 'Store', social: 'Social', other: 'Other' };
const ICON: Record<Kind, typeof Globe> = { website: Globe, instagram: AtSign, rebrickable: Blocks, shop: ShoppingBag, social: AtSign, other: Link2 };

/** 편집: 줄마다 linkKind · linkLabel · linkUrl을 보낸 순서대로 (서버 saveProfile이 같은 규칙으로 다시 확인한다) */
export function ProfileLinksField({ initial }: { initial: ProfileLink[] }) {
  const t = useT();
  const [rows, setRows] = useState(() => initial.map((l, i) => ({ ...l, key: i })));
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [next, setNext] = useState(initial.length);
  const set = (key: number, p: Partial<ProfileLink>) => { setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x))); if (p.url !== undefined) setErrors((e) => ({ ...e, [key]: '' })); };
  const move = (i: number, by: -1 | 1) => setRows((r) => { const c = [...r]; [c[i], c[i + by]] = [c[i + by]!, c[i]!]; return c; });
  const check = (key: number, url: string) => { const c = url.trim() ? checkLinkUrl(url) : null; setErrors((e) => ({ ...e, [key]: c && !c.ok ? c.error : '' })); };
  return (
    <fieldset className="lf-stack lf-pl" style={{ gap: 8 }}>
      <legend className="lf-pl__legend">{t('Links')} <span className="lf-caption">· {t('up to {n}, shown on your profile in this order', { n: MAX_PROFILE_LINKS })}</span></legend>
      <input type="hidden" name="linksSent" value="1" />
      {rows.map((r, i) => (
        <div key={r.key} className="lf-pl__row" role="group" aria-label={t('Link {n}', { n: i + 1 })}>
          <Field label={t('Type')}><NativeSelect name="linkKind" value={r.kind} onChange={(e) => set(r.key, { kind: e.currentTarget.value as Kind })}>
            {PROFILE_KINDS.map((k) => <option key={k} value={k}>{t(KIND[k])}</option>)}
          </NativeSelect></Field>
          <Field label={t('Name')} optional><Input name="linkLabel" value={r.label} maxLength={40} placeholder={t('My shop')} onChange={(e) => set(r.key, { label: e.currentTarget.value })} /></Field>
          <Field label={t('Link')} error={errors[r.key] ? t(errors[r.key]!) : undefined}>
            <Input name="linkUrl" inputMode="url" autoComplete="url" spellCheck={false} value={r.url} placeholder="https://" onChange={(e) => set(r.key, { url: e.currentTarget.value })} onBlur={(e) => check(r.key, e.currentTarget.value)} />
          </Field>
          <span className="lf-row lf-pl__tools" style={{ gap: 0, flexWrap: 'nowrap' }}>
            <IconButton size="sm" variant="ghost" icon={<ChevronUp size={16} />} aria-label={t('Move link {n} up', { n: i + 1 })} disabled={i === 0} onClick={() => move(i, -1)} />
            <IconButton size="sm" variant="ghost" icon={<ChevronDown size={16} />} aria-label={t('Move link {n} down', { n: i + 1 })} disabled={i === rows.length - 1} onClick={() => move(i, 1)} />
            <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Remove link {n}', { n: i + 1 })} onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} />
          </span>
        </div>
      ))}
      {rows.length < MAX_PROFILE_LINKS && <div><Button type="button" size="sm" variant="ghost" leadingIcon={<Plus size={14} />} onClick={() => { setRows((r) => [...r, { kind: 'website', label: '', url: '', key: next }]); setNext((n) => n + 1); }}>{t('Add a link')}</Button></div>}
    </fieldset>
  );
}

/** 공개 프로필: 이름과 아이콘. 누르면 그 사람에게 "외부 링크를 누름"을 센다 (POST /api/events — 본인 · 봇은 서버가 거른다) */
export function ProfileLinkList({ userId, links }: { userId: string; links: ProfileLink[] }) {
  if (!links.length) return null;
  const sent = (url: string) => { try { void fetch('/api/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'external_link_clicked', target: { kind: 'profile', id: userId }, detail: url }) }).catch(() => undefined); } catch { /* 세지 못해도 간다 */ } };
  return (
    <div className="lf-row lf-row--wrap lf-profile-links">
      {links.map((l) => { const Icon = ICON[l.kind] ?? Link2; return <a key={l.url} href={l.url} rel="me noopener noreferrer nofollow ugc" target="_blank" className="lf-row" style={{ gap: 4 }} onClick={() => sent(l.url)}><Icon size={14} aria-hidden /><span>{l.label}</span></a>; })}
    </div>
  );
}
