import { useLoaderData } from 'react-router';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { EmptyState, NativeSelect } from '@/ui';
import type { load } from '@api/loaders/ops-audit';

export const clientLoader = apiClientLoader<typeof load>('ops-audit');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Audit log · Ops');

const GROUPS = [['', 'All actions'], ['report', 'Reports'], ['content', 'Hide · restore'], ['user', 'Accounts'], ['appeal', 'Appeals'], ['revision', 'Public versions'], ['project', 'Work status'], ['media', 'Media Lab']] as const;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const detail = (d: Record<string, unknown>) => Object.entries(d).map(([k, v]) => `${k} ${v}`).join(' · ');

// Ops › Audit log (Figma MOD03): 누가 · 무엇을 · 어디에 · 언제 — 메일 · 메시지 · 결제 정보 없이 (13-08)
export default function OpsAudit() {
  const { entries, action } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <div className="lf-row" style={{ gap: 8 }}>
        <NativeSelect aria-label="Action" value={action} onChange={(e) => router.push(e.target.value ? `/ops/audit?action=${e.target.value}` : '/ops/audit')}>
          {GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </NativeSelect>
      </div>
      {entries.length ? (
        <div className="lf-panel lf-cm-flush"><table className="lf-table"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
          <tbody>{entries.map((e) => <tr key={e.id}><td className="lf-nowrap">{when(e.at)}</td><td>{e.actor}</td><td><code className="lf-caption">{e.action}</code></td>
            <td className="lf-caption">{e.targetKind} {e.targetId.slice(0, 8)}…</td><td className="lf-caption">{detail(e.data)}</td></tr>)}</tbody></table></div>
      ) : <EmptyState title="Nothing logged yet" />}
      <p className="lf-caption">Kept for 2 years. No email addresses, messages or payment details are recorded here — only who, what, which and when.</p>
    </div>
  );
}
