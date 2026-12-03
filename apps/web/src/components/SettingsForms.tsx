import { Copy, ImageIcon, KeyRound, Pin } from 'lucide-react';
import { useActionState, useEffect, useState, useTransition } from 'react';
import { Alert, Button, Checkbox, Field, Input, NativeSelect, Switch, Textarea, useToast } from 'ultima-ds';
import { changePassword, newToken, saveProfile, setNotificationPref, unblockUser, type SettingsState } from '@/actions/settings';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { ProfileLinksField } from '@/components/ProfileLinks';
import type { ProfileLink } from '@lefa/db';
import { COUNTRIES, flagOf } from '@api/lib/countries';
import { EVENTS, PINS_PUBLISHED_ONLY, type ResolvedPrefs } from '@api/lib/notify-prefs';
import { profileHref, type CreatorRef } from '@api/lib/view';
import { useT } from '@/lib/i18n';

function useResult(state: SettingsState) {
  const { toast } = useToast();
  useEffect(() => { if (state?.ok && state.message) toast({ title: state.message, tone: 'success' }); }, [state, toast]);
}

/** 이미지 고르기 — 지금 이미지(또는 고른 것)를 미리 보여 주고 버튼으로 바꾼다 */
function ImagePick({ name, current, shape, label }: { name: string; current: string | null; shape: 'avatar' | 'cover'; label: string }) {
  const [preview, setPreview] = useState<string | null>(null); const t = useT();
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const src = preview ?? current;
  return (
    <div className="lf-imgpick" data-shape={shape}>
      <span className="lf-imgpick__thumb">{src ? <img src={src} alt="" /> : <ImageIcon size={20} aria-hidden />}</span>
      <label className="ult-button" data-variant="secondary" data-size="sm">
        <input type="file" name={name} accept="image/jpeg,image/png,image/webp" className="lf-visually-hidden" aria-label={label}
          onChange={(e) => { const file = e.target.files?.[0]; setPreview(file ? URL.createObjectURL(file) : null); }} />
        <span className="ult-button__label">{src ? t('Change') : t('Choose image')}</span>
      </label>
    </div>
  );
}

type MyProject = { id: string; title: string; coverUrl: string | null };

/** 프로필 맨 위에 고정할 프로젝트 — 공개한 것 중 3개까지, 고른 순서대로 */
function FeaturedPick({ projects, initial }: { projects: MyProject[]; initial: string[] }) {
  const [picked, setPicked] = useState(initial.filter((id) => projects.some((p) => p.id === id)));
  const toggle = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((i) => i !== id) : x.length >= 3 ? x : [...x, id])); const t = useT();
  if (!projects.length) return <p className="lf-caption">{t('Publish a project to feature it on your profile.')}</p>;
  return (
    <div className="lf-featpick">
      <input type="hidden" name="featuredSent" value="1" />
      {picked.map((id) => <input key={id} type="hidden" name="featured" value={id} />)}
      {projects.map((p) => {
        const n = picked.indexOf(p.id); const on = n >= 0;
        return (
          <button key={p.id} type="button" className="lf-featpick__item" aria-pressed={on} disabled={!on && picked.length >= 3} onClick={() => toggle(p.id)}>
            <span className="lf-featpick__thumb">{p.coverUrl ? <img src={p.coverUrl} alt="" /> : <ImageIcon size={18} aria-hidden />}{on && <span className="lf-featpick__n">{n + 1}</span>}</span>
            <span className="lf-featpick__title">{p.title}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 나라 · 지역: 화면 언어의 이름 순으로 */
export function countryOptions(locale: string): [string, string][] {
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  return COUNTRIES.map((c) => [c, names.of(c) ?? c] as [string, string]).sort((a, b) => a[1].localeCompare(b[1], locale));
}

export function ProfileForm({ p, projects }: { p: { displayName: string; handle: string | null; bio: string; location: string; country: string | null; links: ProfileLink[]; avatarUrl: string | null; coverUrl: string | null; featured: string[] }; projects: MyProject[] }) {
  const [state, action, pending] = useActionState(saveProfile, undefined); useResult(state); const t = useT();
  return (
    <form action={action} className="lf-stack" style={{ gap: 16 }}>
      {state?.error && <Alert tone="danger" title={t(state.error)} />}
      <Field label={t('Name')} required><Input name="displayName" defaultValue={p.displayName} maxLength={60} required /></Field>
      <Field label={t('Handle')} helper={p.handle ? t('Your profile: {url}', { url: `lefa.app/@${p.handle}` }) : t('Pick a handle to get a profile address and appear in Creators.')}><Input name="handle" defaultValue={p.handle ?? ''} placeholder="yourname" leadingIcon={<span aria-hidden>@</span>} maxLength={30} /></Field>
      <Field label={t('Bio')} optional><Textarea name="bio" defaultValue={p.bio} rows={3} maxLength={300} /></Field>
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label={t('Country or region')} optional helper={p.location && !p.country ? t('You wrote “{place}” before. Pick a country to show instead.', { place: p.location }) : t('Shown on your profile with its flag.')}>
          <NativeSelect name="country" defaultValue={p.country ?? ''}>
            <option value="">{t('Don’t show')}</option>
            {countryOptions(t.locale).map(([code, name]) => <option key={code} value={code}>{flagOf(code)} {name}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <ProfileLinksField initial={p.links} />
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label={t('Profile photo')} optional><ImagePick name="avatar" current={p.avatarUrl} shape="avatar" label={t('Profile photo')} /></Field>
        <Field label={t('Cover image')} optional helper={t('Shown across the top of your profile. 1600 × 400 works best.')}><ImagePick name="cover" current={p.coverUrl} shape="cover" label={t('Cover image')} /></Field>
      </div>
      <div className="lf-stack" style={{ gap: 8 }}>
        <div className="lf-row" style={{ gap: 6 }}><Pin size={14} aria-hidden /><b style={{ fontSize: 14, fontWeight: 500 }}>{t('Featured projects')}</b><span className="lf-caption">· {t('up to 3, shown first on your profile')}</span></div>
        <FeaturedPick projects={projects} initial={p.featured} />
      </div>
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}><Button type="submit" variant="primary" loading={pending}>{t('Save')}</Button></div>
    </form>
  );
}

/** hasPassword=false: Google로만 가입한 계정 — 지금 비밀번호 없이 새 비밀번호만 정한다 */
export function PasswordForm({ hasPassword = true }: { hasPassword?: boolean }) {
  const [state, action, pending] = useActionState(changePassword, undefined); useResult(state); const t = useT();
  return (
    <form action={action} className="lf-stack" style={{ gap: 16 }}>
      {state?.error && <Alert tone="danger" title={state.error} />}
      {hasPassword && <Field label={t('Current password')}><Input type="password" name="current" autoComplete="current-password" required /></Field>}
      <Field label={hasPassword ? t('New password') : t('Password')} helper={t('At least 8 characters, including a number.')}><Input type="password" name="next" autoComplete="new-password" required /></Field>
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}><Button type="submit" variant="primary" loading={pending}>{hasPassword ? t('Change password') : t('Set password')}</Button></div>
    </form>
  );
}

export function TokenForm({ origin }: { origin: string }) {
  const [state, action, pending] = useActionState(newToken, undefined);
  const { toast } = useToast(); const t = useT();
  return (
    <div className="lf-stack">
      <form action={action} className="lf-row" style={{ alignItems: 'flex-end' }}>
        <Field label={t('Token name')}><Input name="name" placeholder={t('Litor on my laptop')} maxLength={60} /></Field>
        <Checkbox name="readOnly" label={t('Read only')} />
        <Button type="submit" variant="primary" loading={pending} leadingIcon={<KeyRound size={16} />}>{t('Create token')}</Button>
      </form>
      {state?.token && (
        <Alert tone="success" title={t('Copy this token now — it won’t be shown again')}>
          <div className="lf-row" style={{ marginTop: 8 }}>
            <code className="lf-code lf-grow">{state.token}</code>
            <Button size="sm" variant="secondary" leadingIcon={<Copy size={14} />} onClick={async () => { await navigator.clipboard.writeText(state.token!); toast({ title: t('Token copied'), tone: 'success' }); }}>{t('Copy')}</Button>
          </div>
          <pre className="lf-code" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{`LEFA_URL=${origin} LEFA_TOKEN=${state.token} pnpm lefa publish model.litor --project <id>`}</pre>
        </Alert>
      )}
    </div>
  );
}

// ── Settings › Notifications: 종류별 앱 안 · 메일 스위치 + 3D 댓글 알림. 바꾸면 바로 저장

function PrefSwitch({ channel, k, on, label }: { channel: 'inApp' | 'email' | 'pins'; k: string; on: boolean; label: string }) {
  const [value, setValue] = useState(on);
  const [, start] = useTransition(); const { toast } = useToast();
  return <Switch checked={value} aria-label={label} onChange={(e) => { const next = e.currentTarget.checked; setValue(next);
    start(async () => { const r = await setNotificationPref(channel, k, next); if (r?.error) { setValue(!next); toast({ title: r.error, tone: 'danger' }); } }); }} />;
}

function PrefSelect({ channel, k, on, options, label }: { channel: 'inApp' | 'pins'; k: string; on: boolean; options: [string, string]; label: string }) {
  const [value, setValue] = useState(on);
  const [, start] = useTransition(); const { toast } = useToast();
  return (
    <NativeSelect aria-label={label} value={value ? 'on' : 'off'} onChange={(e) => { const next = e.currentTarget.value === 'on'; setValue(next);
      start(async () => { const r = await setNotificationPref(channel, k, next); if (r?.error) { setValue(!next); toast({ title: r.error, tone: 'danger' }); } }); }}>
      <option value="off">{options[0]}</option><option value="on">{options[1]}</option>
    </NativeSelect>
  );
}

export function NotificationPrefs({ prefs }: { prefs: ResolvedPrefs }) {
  const t = useT();
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <section className="lf-panel lf-prefs" aria-labelledby="prefs-what">
        <h3 id="prefs-what" className="lf-prefs__title">{t('What to notify me about')}</h3>
        <table className="lf-prefs__table">
          <thead><tr><th><span className="lf-visually-hidden">{t('Event')}</span></th><th>{t('In app')}</th><th>{t('Email')}</th></tr></thead>
          <tbody>{EVENTS.map((e) => (
            <tr key={e.kind}>
              <th scope="row"><span className="lf-prefs__label">{t(e.label)}</span>{'description' in e && <span className="lf-caption">{t(e.description)}</span>}</th>
              <td><PrefSwitch channel="inApp" k={e.kind} on={prefs.inApp[e.kind] ?? true} label={t('{event} in app', { event: t(e.label) })} /></td>
              <td><PrefSwitch channel="email" k={e.kind} on={prefs.email[e.kind] ?? false} label={t('{event} by email', { event: t(e.label) })} /></td>
            </tr>
          ))}</tbody>
        </table>
      </section>
      <section className="lf-panel lf-prefs" aria-labelledby="prefs-pins">
        <div className="lf-stack" style={{ gap: 2 }}><h3 id="prefs-pins" className="lf-prefs__title">{t('3D comment alerts')}</h3><p className="lf-caption">{t('Pins can come in bursts while people explore a model.')}</p></div>
        <div className="lf-prefs__row"><span className="lf-prefs__label">{t('Notify me about pins on')}</span>
          <PrefSelect channel="inApp" k={PINS_PUBLISHED_ONLY} on={prefs.pinsPublishedOnly} options={[t('All my projects'), t('Published projects only')]} label={t('Notify me about pins on')} /></div>
        <div className="lf-prefs__row"><span className="lf-prefs__label">{t('Group pin alerts')}</span>
          <PrefSelect channel="pins" k="group" on={prefs.groupPins} options={[t('Every pin'), t('Once an hour')]} label={t('Group pin alerts')} /></div>
        <div className="lf-prefs__row"><span className="lf-stack" style={{ gap: 2 }}><span className="lf-prefs__label">{t('Only when someone asks a question')}</span><span className="lf-caption">{t('Skip pins that are just reactions')}</span></span>
          <PrefSwitch channel="pins" k="onlyQuestions" on={prefs.onlyQuestions} label={t('Only when someone asks a question')} /></div>
      </section>
    </div>
  );
}

// ── Settings › Blocked & reports

export function BlockedList({ blocked }: { blocked: { user: CreatorRef; since: string }[] }) {
  const [list, setList] = useState(blocked);
  const [, start] = useTransition(); const { toast } = useToast(); const t = useT();
  if (!list.length) return <p className="lf-caption">{t('You haven’t blocked anyone. Blocked people can’t follow you or comment on your work, and you won’t see their posts.')}</p>;
  return (
    <ul className="lf-blocklist">{list.map((b) => (
      <li key={b.user.id} className="lf-row" style={{ gap: 12 }}>
        <Link href={profileHref(b.user)}><CreatorAvatar c={b.user} size="md" /></Link>
        <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}><Link href={profileHref(b.user)} style={{ fontWeight: 500, fontSize: 14 }}>{b.user.displayName}</Link><span className="lf-caption">{b.user.handle ? `@${b.user.handle} · ` : ''}{t('blocked {ago}', { ago: t.ago(b.since) })}</span></span>
        <Button size="sm" variant="secondary" onClick={() => start(async () => { const r = await unblockUser(b.user.id); if (r?.ok) { setList((x) => x.filter((y) => y.user.id !== b.user.id)); toast({ title: t('Unblocked {name}', { name: b.user.displayName }), tone: 'success' }); } })}>{t('Unblock')}</Button>
      </li>
    ))}</ul>
  );
}
