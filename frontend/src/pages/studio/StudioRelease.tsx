import { useParams } from 'react-router-dom';
import { EmptyState } from '@lefa/ui';
import { ReleaseEditor } from '@/components/build/ReleaseEditor';
import { LoginPrompt } from '@/components/LoginPrompt';
import { Loading } from '@/components/Loading';
import { useApi, useSession, useTitle } from '@/lib/api';
import { NotFound } from '@/pages/NotFound';
import type { CreationDetail, ReleaseDetail } from '@/lib/types';

/** Owner-only release workspace: instructions, model, BOM, readiness, submit (PRD S2 §3). */
export function StudioRelease() {
  useTitle('릴리즈 편집');
  const { id = '', releaseId = '' } = useParams();
  const { me, ready } = useSession();
  const c = useApi<CreationDetail>(me ? `/creations/${encodeURIComponent(id)}` : null);
  const r = useApi<ReleaseDetail>(me ? `/releases/${encodeURIComponent(releaseId)}` : null);
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/studio/${id}/releases/${releaseId}`} />;
  if (!c || !r) return <Loading />;
  if (!c.ok || !r.ok) {
    const status = !c.ok ? c.status : !r.ok ? r.status : 500;
    if (status === 404 || status === 400) return <NotFound />;
    return <EmptyState title="릴리즈를 불러오지 못했어요">{!c.ok ? c.error.message : !r.ok ? r.error.message : ''}</EmptyState>;
  }
  if (!c.data.viewer.isOwner || r.data.creation.id !== c.data.creation.id) return <NotFound />;
  return <ReleaseEditor initial={r.data} creationId={c.data.creation.id} />;
}
