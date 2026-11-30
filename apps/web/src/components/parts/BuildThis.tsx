import { AlertTriangle, Boxes, CheckCircle2, Download, ListPlus, MoreHorizontal, PackageCheck, PackageSearch, ShoppingBag, Sparkles } from 'lucide-react';
import { getPartsForProject } from '@/actions/commerce';
import { addProjectParts, createWantedFromProject } from '@/actions/parts';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { DropdownMenu, IconButton, MenuItem, Progress, SegmentedControl, useToast } from '@/ui';
import type { BuildThis as Result } from '@api/lib/queries/parts';
import { plural } from '@api/lib/view';

export type PartsView = 'all' | 'have' | 'missing';

// 프로젝트 › Parts 위: 내 부품과 견준 결과 (Figma DC01). view · onView가 있으면 아래 부품 표를 같이 거른다
export function BuildThis({ projectId, revisionId, result, inventoryPieces, signedIn, view, onView }: {
  projectId: string; revisionId: string; result: Result | null; inventoryPieces: number; signedIn: boolean; view?: PartsView; onView?: (v: PartsView) => void;
}) {
  const router = useRouter(); const { toast } = useToast(); const { commerce } = useRoot();
  if (!signedIn) return (
    <section className="lf-panel lf-buildthis" aria-label="Build this">
      <div className="lf-buildthis__head">
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">Build this</h2><p className="lf-caption">Log in to compare this parts list with the parts you own.</p></div>
        <LinkButton href={`/login?next=${encodeURIComponent(`/projects/${projectId}?tab=parts`)}`}>Log in</LinkButton>
      </div>
    </section>
  );
  if (!result) return null;
  const s = result.summary;
  const empty = inventoryPieces === 0;
  const exportHref = (f: string) => `/api/projects/${projectId}/missing?rev=${revisionId}&format=${f}`;
  const builtIt = async () => {
    if (!window.confirm('Add every part of this model to My parts?')) return;
    const r = await addProjectParts(projectId);
    toast({ title: r?.error ?? r?.message ?? 'Added to My parts', tone: r?.error ? 'danger' : 'success' }); router.refresh();
  };
  return (
    <section className="lf-panel lf-buildthis" aria-label="Build this">
      <div className="lf-buildthis__head">
        <div className="lf-stack" style={{ gap: 4 }}>
          <h2 className="lf-h2">Build this</h2>
          <p className="lf-caption">{empty ? 'Add the parts you own to see what you’re missing.' : `Compared with My parts — ${plural(inventoryPieces, 'piece')}`}</p>
        </div>
        {!empty && onView && <SegmentedControl aria-label="Show parts" size="sm" value={view ?? 'all'} onValueChange={(v) => onView(v as PartsView)}
          options={[{ value: 'all', label: 'All parts' }, { value: 'have', label: 'I have' }, { value: 'missing', label: 'Missing' }]} />}
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          {empty ? <>
            <ActionButton action={addProjectParts.bind(null, projectId)} variant="ghost" size="md" icon={<PackageCheck size={16} />} confirm="Add every part of this model to My parts?">I built this</ActionButton>
            <LinkButton href="/library?tab=parts" variant="primary" icon={<Boxes size={16} />}>Add my parts</LinkButton>
          </> : <>
            <DropdownMenu aria-label="More" width={240} trigger={<IconButton variant="ghost" icon={<MoreHorizontal size={16} />} aria-label="More" />}>
              <MenuItem icon={<PackageCheck size={16} />} onClick={builtIt}>I built this — add all to My parts</MenuItem>
              {s.missingPieces > 0 && <MenuItem icon={<Download size={16} />} onClick={() => { location.href = exportHref('bricklink'); }}>Missing parts · BrickLink XML</MenuItem>}
            </DropdownMenu>
            {s.missingPieces > 0 && <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId)} variant="ghost" size="md" icon={<ListPlus size={16} />}>Save as Wanted List</ActionButton>}
            {!commerce && s.missingPieces > 0 && <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId, 'plan')} variant="primary" size="md" icon={<Sparkles size={16} />}>Plan purchase</ActionButton>}
            {commerce && s.missingPieces > 0 && <ActionButton action={getPartsForProject.bind(null, projectId, revisionId)} variant="primary" size="md" icon={<ShoppingBag size={16} />}>Get parts from Lefa</ActionButton>}
          </>}
        </div>
      </div>
      {!empty && <>
        <div className="lf-buildthis__stats">
          <div><CheckCircle2 size={20} aria-hidden data-tone="success" /><span className="lf-buildthis__stat"><b>{plural(s.havePieces, 'piece')}</b><span>you already have · {plural(s.haveKinds, 'kind')}</span></span></div>
          <div><PackageSearch size={20} aria-hidden /><span className="lf-buildthis__stat"><b>{plural(s.missingPieces, 'piece')}</b><span>missing · {plural(s.missingKinds + s.checkKinds, 'kind')}</span></span></div>
          <div data-tone={s.checkKinds ? 'warning' : undefined}><AlertTriangle size={20} aria-hidden /><span className="lf-buildthis__stat"><b>{plural(s.checkKinds, 'kind')}</b><span>need your choice before buying</span></span></div>
        </div>
        <Progress value={result.owned} tone={result.owned === 100 ? 'success' : 'neutral'} label="Pieces you own" />
        <p className="lf-caption">{result.owned === 100 ? 'You have every piece.' : `${result.owned}% of the pieces are in My parts.${commerce ? ' Lefa can get the missing pieces for you — you see a firm price before you pay.' : ' Plan purchase finds the cheapest way to buy the rest on BrickLink.'}`}</p>
      </>}
    </section>
  );
}
