'use client';
import { Copy, ImageIcon, KeyRound } from 'lucide-react';
import { useActionState, useEffect, useState } from 'react';
import { Alert, Button, Field, Input, Textarea, useToast } from 'ultima-ds';
import { changePassword, newToken, saveProfile, type SettingsState } from '@/app/actions/settings';

function useResult(state: SettingsState) {
  const { toast } = useToast();
  useEffect(() => { if (state?.ok && state.message) toast({ title: state.message, tone: 'success' }); }, [state, toast]);
}

/** 이미지 고르기 — 지금 이미지(또는 고른 것)를 미리 보여 주고 버튼으로 바꾼다 */
function ImagePick({ name, current, shape, label }: { name: string; current: string | null; shape: 'avatar' | 'cover'; label: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const src = preview ?? current;
  return (
    <div className="lf-imgpick" data-shape={shape}>
      <span className="lf-imgpick__thumb">{src ? <img src={src} alt="" /> : <ImageIcon size={20} aria-hidden />}</span>
      <label className="ult-button" data-variant="secondary" data-size="sm">
        <input type="file" name={name} accept="image/jpeg,image/png,image/webp" className="lf-visually-hidden" aria-label={label}
          onChange={(e) => { const file = e.target.files?.[0]; setPreview(file ? URL.createObjectURL(file) : null); }} />
        <span className="ult-button__label">{src ? 'Change' : 'Choose image'}</span>
      </label>
    </div>
  );
}

export function ProfileForm({ p }: { p: { displayName: string; handle: string | null; bio: string; location: string; links: string[]; avatarUrl: string | null; coverUrl: string | null } }) {
  const [state, action, pending] = useActionState(saveProfile, undefined); useResult(state);
  return (
    <form action={action} className="lf-stack" style={{ gap: 16 }}>
      {state?.error && <Alert tone="danger" title={state.error} />}
      <Field label="Name" required><Input name="displayName" defaultValue={p.displayName} maxLength={60} required /></Field>
      <Field label="Handle" helper={p.handle ? `Your profile: lefa.app/@${p.handle}` : 'Pick a handle to get a profile address and appear in Creators.'}><Input name="handle" defaultValue={p.handle ?? ''} placeholder="yourname" leadingIcon={<span aria-hidden>@</span>} maxLength={30} /></Field>
      <Field label="Bio" optional><Textarea name="bio" defaultValue={p.bio} rows={3} maxLength={300} /></Field>
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label="Location" optional><Input name="location" defaultValue={p.location} maxLength={60} /></Field>
        <Field label="Links" optional helper="Up to 4, one per line"><Textarea name="links" defaultValue={p.links.join('\n')} rows={2} /></Field>
      </div>
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label="Profile photo" optional><ImagePick name="avatar" current={p.avatarUrl} shape="avatar" label="Profile photo" /></Field>
        <Field label="Cover image" optional><ImagePick name="cover" current={p.coverUrl} shape="cover" label="Cover image" /></Field>
      </div>
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}><Button type="submit" variant="primary" loading={pending}>Save</Button></div>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined); useResult(state);
  return (
    <form action={action} className="lf-stack" style={{ gap: 16 }}>
      {state?.error && <Alert tone="danger" title={state.error} />}
      <Field label="Current password"><Input type="password" name="current" autoComplete="current-password" required /></Field>
      <Field label="New password" helper="At least 8 characters, including a number."><Input type="password" name="next" autoComplete="new-password" required /></Field>
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}><Button type="submit" variant="primary" loading={pending}>Change password</Button></div>
    </form>
  );
}

export function TokenForm({ origin }: { origin: string }) {
  const [state, action, pending] = useActionState(newToken, undefined);
  const { toast } = useToast();
  return (
    <div className="lf-stack">
      <form action={action} className="lf-row" style={{ alignItems: 'flex-end' }}>
        <Field label="Token name"><Input name="name" placeholder="Litor on my laptop" maxLength={60} /></Field>
        <Button type="submit" variant="primary" loading={pending} leadingIcon={<KeyRound size={16} />}>Create token</Button>
      </form>
      {state?.token && (
        <Alert tone="success" title="Copy this token now — it won’t be shown again">
          <div className="lf-row" style={{ marginTop: 8 }}>
            <code className="lf-code lf-grow">{state.token}</code>
            <Button size="sm" variant="secondary" leadingIcon={<Copy size={14} />} onClick={async () => { await navigator.clipboard.writeText(state.token!); toast({ title: 'Token copied', tone: 'success' }); }}>Copy</Button>
          </div>
          <pre className="lf-code" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{`LEFA_URL=${origin} LEFA_TOKEN=${state.token} pnpm lefa publish model.litor --project <id>`}</pre>
        </Alert>
      )}
    </div>
  );
}
