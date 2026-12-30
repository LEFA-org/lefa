// D02 · 블록에 3D 장면 연결: 연결한 장면(연결만 풀기 · 고치기), 저장한 장면에서 더 고르기, 새 시점 저장하기
import { Pencil, Plus, Unlink } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { Button, Checkbox, IconButton } from 'ultima-ds';
import type { StoryFiles } from '@api/lib/story';
import type { StoryBlockContent, StoryDoc } from '@api/lib/story-config';
import { linkPoint, unlinkPoint, type SpaceEdit } from '@api/lib/story-space';
import { SceneRow, sceneName, SceneThumb } from './common';

export function SceneBlockSection({ doc, block, files, edit, onNew, onEdit }: {
  doc: StoryDoc; block: StoryBlockContent; files: StoryFiles; edit: (e: (d: StoryDoc) => SpaceEdit) => void; onNew: () => void; onEdit: (pointId: string) => void;
}) {
  const t = useT();
  const points = doc.points ?? []; const ids = block.data.pointIds ?? [];
  const linked = ids.flatMap((id) => points.find((p) => p.id === id) ?? []);
  const rest = points.filter((p) => !ids.includes(p.id));
  return (
    <section className="lf-stack" style={{ gap: 10 }} aria-label={t('3D scenes')}>
      <b>{t('Linked scenes: {n}', { n: linked.length })}</b>
      {linked.length > 0 && (
        <>
          <ul className="lf-s3d__list">
            {linked.map((p) => (
              <SceneRow key={p.id} point={p} files={files} sub={p.hidden ? t('Private') : undefined}>
                <IconButton variant="ghost" icon={<Pencil size={16} />} aria-label={t('Edit {name}', { name: sceneName(t, p) })} onClick={() => onEdit(p.id)} />
                <IconButton variant="ghost" icon={<Unlink size={16} />} aria-label={t('Unlink {name}', { name: sceneName(t, p) })} onClick={() => edit((d) => unlinkPoint(d, block.id, p.id))} />
              </SceneRow>
            ))}
          </ul>
          <p className="lf-caption">{t('Unlinking keeps the saved scene.')}</p>
        </>
      )}
      {rest.length > 0 && (
        <div className="lf-stack" style={{ gap: 6 }}>
          <span className="lf-caption">{t('Pick more from saved scenes')}</span>
          <ul className="lf-s3d__list">
            {rest.map((p) => (
              <li key={p.id} className="lf-s3d__row">
                <SceneThumb point={p} files={files} />
                <Checkbox className="lf-s3d__pick" label={sceneName(t, p)} checked={false} onChange={() => edit((d) => linkPoint(d, block.id, p.id))} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button variant="secondary" style={{ width: '100%' }} leadingIcon={<Plus size={16} />} onClick={onNew}>{t('Save a new view')}</Button>
    </section>
  );
}
