import { Alert, Badge, Button, Field, PriceTag, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { useApi, useRefresh } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import type { KitView, Price } from '@/lib/types';

interface StudioKits {
  snapshots: Array<{ id: string; version: string; creation: { title: string; slug: string }; diff: { identical: boolean; added: unknown[]; removed: unknown[]; changed: unknown[] }; creatorApprovedAt: string | null; locked: boolean }>;
  kits: KitView[];
  royalty: Price;
}

/** Creator side of kits (S6): sign off production BOMs that differ from the release; see kit status and royalties. */
export function KitStudio() {
  const r = useApi<StudioKits>('/studio/kits');
  if (!r) return <Loading />;
  if (!r.ok) return null;
  const { snapshots, kits, royalty } = r.data;
  if (!snapshots.length && !kits.length) return <p className="lefa-muted">아직 실물 키트로 준비 중인 작품이 없어요. 키트는 제휴 판매사와 LEFA 운영팀이 함께 만들어요.</p>;
  return (
    <div className="lefa-stack">
      <p style={{ margin: 0 }}>키트 로열티 누적: <PriceTag price={royalty} label="키트 로열티" /></p>
      {snapshots.filter((s) => !s.locked).map((s) => <SnapshotApproval key={s.id} s={s} />)}
      <ul className="list">
        {kits.map((k) => (
          <li key={k.id} className="list-item">
            <span><Link href={`/kits/${k.skuCode}`}>{k.title}</Link> · <PriceTag price={k.price} label="키트 가격" /> · 판매 {k.sold ?? 0}개</span>
            <span className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
              <Badge tone={k.status === 'active' ? 'success' : k.status === 'pilot' ? 'info' : 'neutral'}>{k.status}</Badge>
              {(k.blockers?.length ?? 0) > 0 && k.status === 'draft' && <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>남은 조건: {k.blockers!.map((b) => b.text).join(' · ')}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SnapshotApproval({ s }: { s: StudioKits['snapshots'][number] }) {
  const refresh = useRefresh();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (s.diff.identical) return <Alert tone="info">{s.creation.title} v{s.version}: 생산 BOM이 공개 릴리즈와 같아요. 운영팀이 잠그면 키트 준비가 이어져요.</Alert>;
  return (
    <Alert tone={s.creatorApprovedAt ? 'success' : 'warning'}>
      <strong>{s.creation.title} v{s.version} 생산 BOM이 공개 버전과 달라요</strong> — 추가 {s.diff.added.length}종 · 제외 {s.diff.removed.length}종 · 수량 변경 {s.diff.changed.length}건.{' '}
      <Link href={`/creations/${s.creation.slug}?tab=parts`}>공개 부품표</Link>와 비교해 조립 결과가 같다면 승인해 주세요.
      {s.creatorApprovedAt ? <div>승인했어요.</div> : (
        <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)', marginTop: 'var(--lefa-space-2)' }}>
          {error && <span className="bld-tone--danger">{error}</span>}
          <Field label="승인 메모">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          <div><Button size="sm" disabled={!note.trim()} onClick={async () => {
            try { await apiFetch(`/kit-snapshots/${s.id}/creator-approve`, { body: { note } }); refresh(); } catch (e) { setError(errorText(e)); }
          }}>대체 부품 승인</Button></div>
        </div>
      )}
    </Alert>
  );
}
