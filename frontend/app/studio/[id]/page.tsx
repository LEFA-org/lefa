import { notFound } from 'next/navigation';
import { EmptyState } from '@lefa/ui';
import { LoginPrompt } from '@/components/LoginPrompt';
import { StudioEditor, type RightsRecord } from '@/components/StudioEditor';
import { getMe, serverApi } from '@/lib/api';
import type { BuildLogEntry, CreationDetail } from '@/lib/types';

export const metadata = { title: '작품 편집' };

export default async function StudioCreation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getMe();
  if (!me) return <LoginPrompt next={`/studio/${id}`} />;
  const r = await serverApi<CreationDetail>(`/creations/${encodeURIComponent(id)}`);
  if (!r.ok) {
    if (r.status === 404 || r.status === 400) notFound();
    return <EmptyState title="작품을 불러오지 못했어요">{r.error.message}</EmptyState>;
  }
  if (!r.data.viewer.isOwner) notFound();
  const [rights, log] = await Promise.all([
    serverApi<{ items: RightsRecord[] }>(`/rights/${r.data.creation.id}`),
    serverApi<{ items: BuildLogEntry[] }>(`/creations/${r.data.creation.id}/build-log`),
  ]);
  return <StudioEditor detail={r.data} rights={rights.ok ? rights.data.items : []} buildLog={log.ok ? log.data.items : []} />;
}
