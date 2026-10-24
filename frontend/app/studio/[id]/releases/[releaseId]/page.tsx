import { notFound } from 'next/navigation';
import { EmptyState } from '@lefa/ui';
import { ReleaseEditor } from '@/components/build/ReleaseEditor';
import { LoginPrompt } from '@/components/LoginPrompt';
import { getMe, serverApi } from '@/lib/api';
import type { CreationDetail, ReleaseDetail } from '@/lib/types';

export const metadata = { title: '릴리즈 편집' };

/** Owner-only release workspace: instructions, model, BOM, readiness, submit (PRD S2 §3). */
export default async function StudioRelease({ params }: { params: Promise<{ id: string; releaseId: string }> }) {
  const { id, releaseId } = await params;
  const me = await getMe();
  if (!me) return <LoginPrompt next={`/studio/${id}/releases/${releaseId}`} />;
  const [c, r] = await Promise.all([
    serverApi<CreationDetail>(`/creations/${encodeURIComponent(id)}`),
    serverApi<ReleaseDetail>(`/releases/${encodeURIComponent(releaseId)}`),
  ]);
  if (!c.ok || !r.ok) {
    const status = !c.ok ? c.status : !r.ok ? r.status : 500;
    if (status === 404 || status === 400) notFound();
    return <EmptyState title="릴리즈를 불러오지 못했어요">{!c.ok ? c.error.message : !r.ok ? r.error.message : ''}</EmptyState>;
  }
  if (!c.data.viewer.isOwner || r.data.creation.id !== c.data.creation.id) notFound();
  return <ReleaseEditor initial={r.data} creationId={c.data.creation.id} />;
}
