// 작업실 S02: 다른 탭 · 기기가 같은 칸을 먼저 바꿨을 때 (시안 5-S02-작품편집-충돌). 아무것도 덮어쓰지 않고 어느 쪽을 남길지 묻는다
import { Check, Copy, RefreshCw } from 'lucide-react';
import { Button, Dialog } from 'ultima-ds';
import { EDGE_LABEL } from '@/components/EdgesControl';
import { useT, type T } from '@/lib/i18n';
import { PRODUCTION_METHODS, WORK_TOPICS } from '@api/lib/creator-space-config';
import type { Conflict, DraftKey } from '@api/lib/work-draft-rules';
import { agoText } from './Bits';

const NAME: Record<DraftKey, string> = {
  title: 'Title', description: 'Description', category: 'Category', tags: 'Tags', kind: 'Work type', productionMethod: 'Build method', topics: 'Topics',
  designDiffNote: 'How it differs from the design', designReference: 'For design reference', currentRevisionId: '3D model',
  'showcase.autoRotate': 'Auto-rotate', 'showcase.speed': 'Speed', 'showcase.background': 'Background', 'showcase.edges': 'Edges for visitors',
  'permissions.viewModel': 'Who can view the 3D model', 'permissions.viewParts': 'Who can see the parts list', 'permissions.sourceFile': 'Download the model file',
  'permissions.allowDownloads': 'Download instructions and parts list', 'permissions.allowComments': 'Allow comments', 'permissions.allow3dComments': 'Allow 3D comments',
  'permissions.allowBuilds': 'Others may build and show it', 'permissions.license': 'License',
};
const WORD: Record<string, string> = {
  everyone: 'Everyone', followers: 'Followers only', nobody: 'Only me', not_shared: 'Not shared', showcase: 'Showcase', buildable: 'Buildable',
  slow: 'Slow', medium: 'Medium', fast: 'Fast', studio_light: 'Studio light', studio_dark: 'Studio dark', transparent: 'Transparent',
};

function show(t: T, key: DraftKey, v: unknown): string {
  if (typeof v === 'boolean') return t(v ? 'Switched on' : 'Switched off');
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return '—';
  if (key === 'tags') return (v as string[]).map((x) => `#${x}`).join(' ');
  if (key === 'topics') return (v as string[]).map((x) => t(WORK_TOPICS.find(([k]) => k === x)?.[1] ?? x)).join(' · ');
  if (key === 'productionMethod') return t(PRODUCTION_METHODS.find(([k]) => k === v)?.[1] ?? String(v));
  if (key === 'showcase.edges') return t.ctx(EDGE_LABEL[v as keyof typeof EDGE_LABEL], 'edges');
  if (key === 'category' || key === 'permissions.license') return t(String(v));
  if (key === 'title' || key === 'description' || key === 'designDiffNote') return String(v);
  return WORD[String(v)] ? t(WORD[String(v)]!) : String(v);
}

/** 긴 글은 서로 갈라지는 자리부터 보여 준다 */
function excerpt(a: string, b: string): string {
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const from = a.length > 60 && i > 20 ? i - 12 : 0;
  return `${from ? '… ' : ''}${a.slice(from, from + 80)}${a.length > from + 80 ? ' …' : ''}`;
}

export function ConflictDialog({ open, onClose, conflict, onMine, onTheirs, onCopy, copying }: {
  open: boolean; onClose: () => void; conflict: { fields: Conflict[]; savedAt: string } | null; onMine: () => void; onTheirs: () => void; onCopy: () => void; copying: boolean;
}) {
  const t = useT();
  const rows = (conflict?.fields ?? []).map((f) => {
    const mine = show(t, f.key, f.mine); const theirs = show(t, f.key, f.theirs);
    return { key: f.key, name: t(NAME[f.key]), mine: excerpt(mine, theirs), theirs: excerpt(theirs, mine) };
  });
  const latest = conflict ? t('Latest saved · {ago}', { ago: agoText(t, conflict.savedAt) }) : '';
  return (
    <Dialog open={open && !!conflict} onOpenChange={(o) => { if (!o) onClose(); }} size="md" className="lf-wk__conflict" closeLabel={t('Close')}
      title={t('Changed in another tab')} description={t('We stopped without overwriting anything. What you wrote in this tab is still here.')}
      footer={<div className="lf-wk__conflictfoot">
        <Button variant="ghost" leadingIcon={<Copy size={16} />} loading={copying} onClick={onCopy}>{t('Save mine as a copy')}</Button>
        <Button variant="secondary" leadingIcon={<RefreshCw size={16} />} onClick={onTheirs}>{t('Load the latest')}</Button>
        <Button variant="primary" leadingIcon={<Check size={16} />} onClick={onMine}>{t('Save mine')}</Button>
      </div>}>
      <table className="lf-wk__diff">
        <thead><tr><th scope="col">{t('Changed field')}</th><th scope="col">{t('Written in this tab')}</th><th scope="col">{latest}</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.key}><th scope="row">{r.name}</th><td data-label={t('This tab')}>{r.mine}</td><td data-label={t('Latest saved')}>{r.theirs}</td></tr>)}
        </tbody>
      </table>
    </Dialog>
  );
}
