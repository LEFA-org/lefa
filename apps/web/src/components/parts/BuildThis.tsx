import { Boxes, Download, ListPlus, PackageCheck, ShoppingBag } from 'lucide-react';
import { getPartsForProject } from '@/app/actions/commerce';
import { createWantedFromProject, addProjectParts } from '@/app/actions/parts';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import type { BuildThis as Result } from '@/lib/queries/parts';
import { plural } from '@/lib/view';
import { Progress } from '@/ui';

// 프로젝트 › Parts 위: 내 부품과 견준 결과 (로그인하지 않았으면 안내만)
export function BuildThis({ projectId, revisionId, result, inventoryPieces, signedIn }: { projectId: string; revisionId: string; result: Result | null; inventoryPieces: number; signedIn: boolean }) {
  if (!signedIn) return (
    <section className="lf-panel lf-buildthis" aria-label="Build this">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Build this</h2><p className="lf-caption">Log in to compare this parts list with the parts you own.</p></div>
        <LinkButton href={`/login?next=${encodeURIComponent(`/projects/${projectId}?tab=parts`)}`}>Log in</LinkButton>
      </div>
    </section>
  );
  if (!result) return null;
  const s = result.summary;
  const empty = inventoryPieces === 0;
  const exportHref = (f: string) => `/api/projects/${projectId}/missing?rev=${revisionId}&format=${f}`;
  return (
    <section className="lf-panel lf-buildthis" aria-label="Build this">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h2 className="lf-h2">Build this</h2>
          <p className="lf-caption">{empty ? 'Add the parts you own to see what you’re missing.' : `Compared with My parts — ${plural(inventoryPieces, 'piece')}`}</p>
        </div>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          {empty ? <LinkButton href="/library?tab=parts" variant="primary" icon={<Boxes size={16} />}>Add my parts</LinkButton> : <>
            <ActionButton action={addProjectParts.bind(null, projectId)} variant="ghost" size="md" icon={<PackageCheck size={16} />} confirm="Add every part of this model to My parts?">I built this</ActionButton>
            {s.missingPieces > 0 && <a className="ult-button" data-variant="secondary" data-size="md" href={exportHref('bricklink')} download><Download size={16} aria-hidden /><span className="ult-button__label">BrickLink XML</span></a>}
            {s.missingPieces > 0 && <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId)} variant="secondary" size="md" icon={<ListPlus size={16} />}>Save as Wanted List</ActionButton>}
            {s.missingPieces > 0 && <ActionButton action={getPartsForProject.bind(null, projectId, revisionId)} variant="primary" size="md" icon={<ShoppingBag size={16} />}>Get parts from Lefa</ActionButton>}
          </>}
        </div>
      </div>
      {!empty && <>
        <div className="lf-buildthis__stats">
          <div><b>{s.havePieces.toLocaleString('en')}</b><span>{plural(s.haveKinds, 'kind')} you have</span></div>
          <div><b>{s.missingPieces.toLocaleString('en')}</b><span>missing · {plural(s.missingKinds + s.checkKinds, 'kind')}</span></div>
          <div data-tone={s.checkKinds ? 'warning' : undefined}><b>{s.checkKinds}</b><span>{s.checkKinds === 1 ? 'needs your check' : 'need your check'}</span></div>
        </div>
        <Progress value={result.owned} tone={result.owned === 100 ? 'success' : 'neutral'} label="Pieces you own" />
        <p className="lf-caption">{result.owned === 100 ? 'You have every piece.' : `${result.owned}% of the pieces are in My parts. “Need your check” means you have something close — a variant or a line we couldn’t match for sure — so it isn’t counted.`}</p>
      </>}
    </section>
  );
}
