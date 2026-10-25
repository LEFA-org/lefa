import { useState } from 'react';
import { Alert, Button, Field, Input, Textarea } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import type { Me } from '@/lib/types';

export function ProfileForm({ me }: { me: Me }) {
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await apiFetch('/me/profile', { method: 'PATCH', body: { displayName: f.get('displayName'), bio: f.get('bio') } });
      setMsg({ tone: 'success', text: '저장했어요.' });
    } catch (err) {
      setMsg({ tone: 'danger', text: errorText(err) });
    }
  }
  return (
    <form className="form" onSubmit={onSubmit}>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Field label="표시 이름">{(id) => <Input id={id} name="displayName" defaultValue={me.user.displayName} maxLength={60} required />}</Field>
      <Field label="소개" hint="최대 500자">{(id, d) => <Textarea id={id} aria-describedby={d} name="bio" defaultValue={me.profile.bio} maxLength={500} />}</Field>
      <div><Button type="submit">저장</Button></div>
    </form>
  );
}

export function BecomeCreator() {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
      {error && <Alert tone="danger">{error}</Alert>}
      <div>
        <Button onClick={async () => {
          try { await apiFetch('/me/creator', { body: {} }); window.location.reload(); } catch (e) { setError(errorText(e)); }
        }}>창작자로 시작하기</Button>
      </div>
    </div>
  );
}

export function LogoutAction() {
  return (
    <Button variant="secondary" onClick={async () => {
      await apiFetch('/auth/logout', { body: {} }).catch(() => {});
      window.location.href = '/';
    }}>로그아웃</Button>
  );
}

const PREF_KEYS = ['follow_uploads', 'comments', 'follows', 'builds'] as const;
const PREF_LABEL: Record<string, string> = {
  follow_uploads: '팔로우한 창작자의 새 작품',
  comments: '내 작품의 댓글 · 내 댓글의 답글',
  follows: '새 팔로워',
  builds: '조립 문제 신고·답변, 조립 중인 작품의 새 버전, 완성 후기',
};

/** In-app notification switches (no push by default — COM-07). Saves on toggle. */
export function NotificationPrefs({ initial }: { initial: Record<string, boolean> }) {
  const [prefs, setPrefs] = useState(initial);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  async function toggle(key: string, on: boolean) {
    const prev = prefs;
    setPrefs({ ...prefs, [key]: on }); setMsg(null);
    try {
      setPrefs(await apiFetch<Record<string, boolean>>('/me/notification-prefs', { method: 'PATCH', body: { [key]: on } }));
      setMsg({ tone: 'success', text: '알림 설정을 저장했어요.' });
    } catch (e) {
      setPrefs(prev);
      setMsg({ tone: 'danger', text: errorText(e) });
    }
  }
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
      {PREF_KEYS.map((k) => (
        <label key={k} className="lefa-checkbox">
          <input type="checkbox" checked={prefs[k] !== false} onChange={(e) => void toggle(k, e.target.checked)} />
          {PREF_LABEL[k]}
        </label>
      ))}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}

/** Profile links (https only, max 5) and pinned work. The API validates URLs; this mirrors it for feedback. */
export function ProfileExtrasForm({ links: initialLinks, pinnedCreationId, works }: {
  links: Array<{ label: string; url: string }>; pinnedCreationId: string | null; works: Array<{ id: string; title: string }>;
}) {
  const [links, setLinks] = useState(initialLinks.length ? initialLinks : [{ label: '', url: '' }]);
  const [pinned, setPinned] = useState(pinnedCreationId ?? '');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    const clean = links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })).filter((l) => l.label || l.url);
    if (clean.some((l) => !l.label || !/^https:\/\//i.test(l.url))) {
      setMsg({ tone: 'danger', text: '링크는 이름과 https:// 로 시작하는 주소가 모두 필요해요.' });
      return;
    }
    try {
      await apiFetch('/me/profile/extras', { method: 'PATCH', body: { links: clean, pinnedCreationId: pinned || null } });
      setMsg({ tone: 'success', text: '프로필 링크와 대표 작품을 저장했어요.' });
    } catch (err) {
      setMsg({ tone: 'danger', text: errorText(err) });
    }
  }
  return (
    <form className="form" onSubmit={save}>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <fieldset className="links-editor">
        <legend className="lefa-field__label">외부 링크 (최대 5개, https만)</legend>
        {links.map((l, i) => (
          <div key={i} className="links-editor__row">
            <Input aria-label={`링크 ${i + 1} 이름`} placeholder="이름 (예: 블로그)" value={l.label} maxLength={40}
              onChange={(e) => setLinks(links.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
            <Input aria-label={`링크 ${i + 1} 주소`} placeholder="https://" type="url" value={l.url} maxLength={200}
              onChange={(e) => setLinks(links.map((x, k) => (k === i ? { ...x, url: e.target.value } : x)))} />
            <Button size="sm" variant="ghost" aria-label={`링크 ${i + 1} 삭제`} onClick={() => setLinks(links.filter((_, k) => k !== i))}>삭제</Button>
          </div>
        ))}
        {links.length < 5 && <div><Button size="sm" variant="secondary" onClick={() => setLinks([...links, { label: '', url: '' }])}>링크 추가</Button></div>}
      </fieldset>
      {works.length > 0 && (
        <Field label="대표 작품" hint="프로필 맨 위에 고정돼요. 공개된 내 작품만 고를 수 있어요.">
          {(id, d) => (
            <select id={id} aria-describedby={d} className="lefa-select" value={pinned} onChange={(e) => setPinned(e.target.value)}>
              <option value="">선택 안 함</option>
              {works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
            </select>
          )}
        </Field>
      )}
      <div><Button type="submit">저장</Button></div>
    </form>
  );
}
