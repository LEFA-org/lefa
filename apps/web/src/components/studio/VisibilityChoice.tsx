import { useTransition } from 'react';
import { Radio, useToast } from 'ultima-ds';
import { setProjectStatus, setProjectVisibility } from '@/actions/studio';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import type { ProjectVisibility } from '@api/lib/view';

// 누가 볼 수 있는지 (S1): Public = 목록 · 검색 · 프로필에도, Link-only = 주소를 아는 사람만, Private = 공개 내리기 (기존 Unpublish).
// 공개 전에는 공개할 때 쓸 값을 고른다 (Private는 지금 그대로라 보이지 않는다)
const CHOICES = [
  ['public', 'Public', 'Listed in Explore, search and your profile.'],
  ['unlisted', 'Link-only', 'Only people with the link can open it. It isn’t listed anywhere, and search engines don’t index it.'],
  ['private', 'Private', 'Only you. This unpublishes the project.'],
] as const;

export function VisibilityChoice({ id, status, visibility }: { id: string; status: string; visibility: ProjectVisibility }) {
  const [pending, start] = useTransition(); const router = useRouter(); const { toast } = useToast(); const t = useT();
  const published = status === 'published';
  const pick = (v: ProjectVisibility) => v !== visibility && start(async () => {
    const r = v === 'private' ? await setProjectStatus(id, 'draft') : await setProjectVisibility(id, v);
    if (r?.error) toast({ title: t(r.error), tone: 'danger' });
    else if (published) toast({ title: t(r?.message ?? 'Saved'), tone: 'success' });
    router.refresh();
  });
  const label = published ? t('Who can see it') : t('When you publish');
  return (
    <fieldset className="lf-stack" style={{ gap: 8, border: 0, padding: 0, margin: 0 }} role="radiogroup" aria-label={label} aria-busy={pending || undefined}>
      <legend className="lf-caption" style={{ padding: 0, marginBottom: 4 }}>{label}</legend>
      {CHOICES.filter(([k]) => published || k !== 'private').map(([k, l, hint]) => (
        <div key={k} className="lf-stack" style={{ gap: 2 }}>
          <Radio name={`visibility-${id}`} value={k} label={t(l)} checked={visibility === k} disabled={pending} onChange={() => pick(k)} />
          <span className="lf-caption" style={{ paddingLeft: 28 }}>{t(hint)}</span>
        </div>
      ))}
    </fieldset>
  );
}
