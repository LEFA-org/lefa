// Media Lab v2 프로젝트의 이름 바꾸기 · 복제 · 지우기 (D4 MLS01 카드 메뉴 · MLS04 개요 아래 버튼). 서버가 주인 · revision을 확인한다 —
// 다른 탭에서 먼저 바뀌었으면(REVISION_CONFLICT) 덮어쓰지 않고 알린 뒤 최신을 다시 읽는다. 지우기는 확인 대화상자를 거친다.
// 보관 · 되돌리기(lib/media-project-status)는 확인 없이 — 언제든 되돌릴 수 있고, 알림에 "Undo"가 있다
import { useState } from 'react';
import { Button, Dialog, Field, Input, useToast } from 'ultima-ds';
import { deleteMediaProject, duplicateMediaProject, renameMediaProject } from '@/actions/media-projects';
import { archiveMediaProject } from '@/actions/media-project-status';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { PROJECTS_MAX, TITLE_MAX } from '@api/lib/media-project-config';

type Target = { id: string; title: string; revision: number; uploadedModel?: boolean };

export function useProjectActions({ afterDelete, afterDuplicate }: { afterDelete?: () => void; afterDuplicate?: (id: string) => void } = {}) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [renaming, setRenaming] = useState<Target | null>(null); const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<Target | null>(null); const [pending, setPending] = useState(false);

  const rename = (p: Target) => { setRenaming(p); setName(p.title); };
  const saveName = async () => {
    if (!renaming || pending) return;
    setPending(true);
    try {
      const r = await renameMediaProject(renaming.id, name, renaming.revision);
      if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); if (r.code === 'REVISION_CONFLICT') { setRenaming(null); router.refresh(); } return; }
      setRenaming(null); toast({ title: t('Renamed'), tone: 'success' }); router.refresh();
    } finally { setPending(false); }
  };
  const duplicate = async (p: Target) => {
    const r = await duplicateMediaProject(p.id, t(' (copy)'));
    if ('error' in r) { toast({ title: t(r.error, { n: PROJECTS_MAX }), tone: 'danger' }); return; }
    toast({ title: t('Copy made'), tone: 'success' });
    if (afterDuplicate) afterDuplicate(r.id); else router.refresh();
  };
  const archive = async (p: Target, on: boolean) => {
    const r = await archiveMediaProject(p.id, on);
    if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
    toast({ title: on ? t('Project archived') : t('Project restored'), tone: 'success', ...(on ? { action: { label: t('Undo'), onClick: () => void archive(p, false) } } : {}) });
    router.refresh();
  };
  const remove = async () => {
    if (!deleting || pending) return;
    setPending(true);
    try {
      const r = await deleteMediaProject(deleting.id);
      if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
      setDeleting(null); toast({ title: t('Project deleted'), tone: 'success' });
      if (afterDelete) afterDelete(); else router.refresh();
    } finally { setPending(false); }
  };

  const dialogs = <>
    <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)} size="sm" title={t('Rename project')}
      footer={<><Button variant="ghost" onClick={() => setRenaming(null)}>{t('Cancel')}</Button><Button variant="primary" loading={pending} disabled={!name.trim()} onClick={saveName}>{t('Save')}</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
        <Field label={t('Project name')}><Input value={name} maxLength={TITLE_MAX} onChange={(e) => setName(e.currentTarget.value)} /></Field>
      </form>
    </Dialog>
    <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} size="sm" title={t('Delete “{title}”?', { title: deleting?.title ?? '' })}
      description={`${deleting?.uploadedModel
        ? t('The project, its settings and the model file you uploaded for it are removed. Images and videos you already downloaded stay where they are.')
        : t('The project and its settings are removed. Your work and its files aren’t changed. Images and videos you already downloaded stay where they are.')} ${t('Copies saved to your account stay until they expire or you delete them in Media › Exports.')}`}
      footer={<><Button variant="ghost" onClick={() => setDeleting(null)}>{t('Cancel')}</Button><Button variant="danger" loading={pending} onClick={remove}>{t('Delete project')}</Button></>} />
  </>;
  return { dialogs, rename, duplicate, archive, remove: (p: Target) => setDeleting(p) };
}
