import { useParams } from 'react-router-dom';
import { EmptyState } from '@lefa/ui';
import { LoginPrompt } from '@/components/LoginPrompt';
import { StudioEditor, type RightsRecord } from '@/components/StudioEditor';
import { Loading } from '@/components/Loading';
import { useApi, useSession, useTitle } from '@/lib/api';
import { NotFound } from '@/pages/NotFound';
import type { BuildLogEntry, CreationDetail } from '@/lib/types';

export function StudioCreation() {
  useTitle('작품 편집');
  const { id = '' } = useParams();
  const { me, ready } = useSession();
  const r = useApi<CreationDetail>(me ? `/creations/${encodeURIComponent(id)}` : null);
  const owned = r?.ok && r.data.viewer.isOwner ? r.data.creation.id : null;
  const rights = useApi<{ items: RightsRecord[] }>(owned && `/rights/${owned}`);
  const log = useApi<{ items: BuildLogEntry[] }>(owned && `/creations/${owned}/build-log`);
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/studio/${id}`} />;
  if (!r) return <Loading />;
  if (!r.ok) {
    if (r.status === 404 || r.status === 400) return <NotFound />;
    return <EmptyState title="작품을 불러오지 못했어요">{r.error.message}</EmptyState>;
  }
  if (!r.data.viewer.isOwner) return <NotFound />;
  if (!rights || !log) return <Loading />;
  return <StudioEditor detail={r.data} rights={rights.ok ? rights.data.items : []} buildLog={log.ok ? log.data.items : []} />;
}
