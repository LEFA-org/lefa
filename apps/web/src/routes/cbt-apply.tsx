// /apply: CBT 참여 신청 (승인 시안 11 · 12a). ?entry= 로 어느 화면에서 왔는지 (없으면 direct). CBT_APPLY_ENABLED가 꺼져 있으면 서버가 404
import { useLoaderData, useSearchParams } from 'react-router';
import { ApplyForm, type ApplyEntry } from '@/components/cbt-apply/ApplyForm';
import { WaitlistShell } from '@/components/waitlist/WaitlistShell';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/cbt-apply';

export const loader = apiLoader<typeof load>('cbt-apply');
export const meta = () => title('Apply for the closed beta');

const ENTRIES: readonly ApplyEntry[] = ['home', 'work', 'creator', 'direct'];

export default function CbtApply() {
  const info = useLoaderData<typeof loader>();
  const [sp] = useSearchParams();
  const entry = ENTRIES.find((e) => e === sp.get('entry')) ?? 'direct';
  return (
    <WaitlistShell contact={info.contact}>
      <ApplyForm entry={entry} info={info} />
    </WaitlistShell>
  );
}
