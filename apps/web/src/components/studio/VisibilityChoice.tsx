import { Globe, Link2, Lock } from 'lucide-react';
import { useTransition } from 'react';
import { Radio, useToast } from 'ultima-ds';
import { setProjectStatus, setProjectVisibility } from '@/actions/studio';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import type { ProjectVisibility } from '@api/lib/view';

// 누가 볼 수 있는지 (S1): Public = 목록 · 검색 · 프로필에도, Link-only = 주소를 아는 사람만, Private = 공개 내리기 (기존 Unpublish).
// 공개 전에는 공개할 때 쓸 값을 고른다 (Private는 지금 그대로라 보이지 않는다)
// D1 WE05: 아이콘이 있는 카드 셋 (이름은 Link-only를 쓴다)
const CHOICES = [
  ['public', 'Public', 'Everyone, including search engines. Shown in Explore, search and on your profile.', Globe],
  ['unlisted', 'Link-only', 'Only people with the link. Not in Explore, search or your profile, and not indexed.', Link2],
  ['private', 'Private', 'Only you. This unpublishes the work. Copies people already saved can’t be taken back.', Lock],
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
    <fieldset className="lf-stack" style={{ gap: 10, border: 0, padding: 0, margin: 0 }} role="radiogroup" aria-label={label} aria-busy={pending || undefined}>
      {/* 공개한 뒤에는 카드 제목(Who can see it)이 같은 말이라 화면에서는 숨긴다 */}
      <legend className={published ? 'lf-visually-hidden' : 'lf-caption'} style={{ padding: 0, marginBottom: 4 }}>{label}</legend>
      {CHOICES.filter(([k]) => published || k !== 'private').map(([k, l, hint, Icon]) => (
        <div key={k} className="lf-vis" data-on={visibility === k || undefined}>
          <Radio name={`visibility-${id}`} value={k} label={<span className="lf-row" style={{ gap: 6 }}><Icon size={16} aria-hidden />{t(l)}</span>} checked={visibility === k} disabled={pending} onChange={() => pick(k)} />
          <span className="lf-caption" style={{ paddingLeft: 28 }}>{t(hint)}</span>
        </div>
      ))}
      {!published && <div className="lf-vis lf-vis--off"><span className="lf-row" style={{ gap: 6, paddingLeft: 28 }}><Lock size={16} aria-hidden />{t('Private')}</span><span className="lf-caption" style={{ paddingLeft: 28 }}>{t('Only you, for now. Drafts stay private until you publish.')}</span></div>}
    </fieldset>
  );
}
