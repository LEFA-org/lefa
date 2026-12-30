// 모델을 바꿔 끊긴 장면 (PRD R19): 장면마다 연결 복구 · 기존 캡처 사용 · 장면 제외. 비슷한 부품으로 자동으로 바꾸지 않는다
import { ArrowLeft, Check, Image as ImageIcon, Link2, EyeOff } from 'lucide-react';
import { Alert, Button, Tag } from 'ultima-ds';
import { useT, type T } from '@/lib/i18n';
import type { StoryFiles } from '@api/lib/story';
import type { StoryDoc } from '@api/lib/story-config';
import { confirmPoint, scenesToFix, setHidden, useCapture as keepCapture, type SpaceEdit } from '@api/lib/story-space';
import type { PointStatus, SpacePoint, SpaceTarget } from '@api/lib/story-space-config';
import { sceneName, SceneThumb } from './common';

export function reasonText(t: T, point: SpacePoint, status: PointStatus, version: number): string {
  const n = status.partIds?.length ?? 0; const kept = point.source.partIds.length - n;
  switch (status.reason) {
    case 'removed': if (!kept) return t('All of the chosen parts are gone in v{v}.', { v: version });
      return t('{n} of the chosen parts are gone in v{v}. The other {kept} are unchanged.', { n, v: version, kept });
    case 'replaced': return t('{n} of the chosen parts became different parts in v{v}.', { n, v: version });
    case 'moved': return t('{n} of the chosen parts moved in v{v}. Check that the scene still fits.', { n, v: version });
    case 'recolored': return t('{n} of the chosen parts changed color in v{v}. Check that the scene still fits.', { n, v: version });
    case 'no_stable_id': return t('This model doesn’t keep part numbers between versions, so the parts can’t be matched.');
    default: return t('The 3D model for this scene can’t be read.');
  }
}

export function BrokenScenes({ doc, files, target, statuses, edit, onRelink, onBack }: {
  doc: StoryDoc; files: StoryFiles; target: SpaceTarget | null; statuses: PointStatus[]; edit: (e: (d: StoryDoc) => SpaceEdit) => void; onRelink: (pointId: string) => void; onBack: () => void;
}) {
  const t = useT();
  const list = scenesToFix(doc.points ?? [], statuses);
  const fine = (doc.points ?? []).filter((p) => !list.some((x) => x.point.id === p.id));
  const version = target?.number ?? 0;
  return (
    <div className="lf-s3d__fix" data-testid="broken-scenes">
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        <Button variant="ghost" leadingIcon={<ArrowLeft size={16} />} onClick={onBack}>{t('Back to blocks')}</Button>
        <h2 className="lf-h2">{t('Check scene links')}</h2>
      </div>
      {list.length ? (
        <Alert tone="warning" title={t('The 3D model is now v{v} and {n} scenes need a look', { v: version, n: list.length })}>{t('The published work stays as it is. Similar parts aren’t swapped in automatically, so choose for each scene.')}</Alert>
      ) : <Alert tone="success" title={t('All scenes are linked')}>{null}</Alert>}
      <div className="lf-s3d__tourcols">
        <ul className="lf-s3d__list">
          {list.map(({ point, status }) => (
            <li key={point.id} className="lf-s3d__broken lf-panel" data-testid="broken-scene">
              <div className="lf-s3d__row">
                <SceneThumb point={point} files={files} />
                <span className="lf-s3d__meta"><b>{sceneName(t, point)}</b><Tag color="warning" dot={false}>{t(status.status === 'broken' ? 'Part link broken' : 'Check the change')}</Tag></span>
              </div>
              <p className="lf-caption">{reasonText(t, point, status, version)}</p>
              <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
                {target && <Button variant="primary" leadingIcon={<Link2 size={16} />} onClick={() => onRelink(point.id)}>{t('Relink')}</Button>}
                {target && status.status === 'changed' && <Button variant="secondary" leadingIcon={<Check size={16} />} onClick={() => edit((d) => confirmPoint(d, point.id, target.revisionId))}>{t('Keep as it is')}</Button>}
                {point.capture && <Button variant="secondary" leadingIcon={<ImageIcon size={16} />} onClick={() => edit((d) => keepCapture(d, point.id))}>{t('Use the old picture')}</Button>}
                <Button variant="ghost" leadingIcon={<EyeOff size={16} />} onClick={() => edit((d) => setHidden(d, point.id, true))}>{t('Leave the scene out')}</Button>
              </div>
            </li>
          ))}
        </ul>
        <aside className="lf-panel lf-s3d__help">
          <b>{t('Three choices')}</b>
          <dl>
            <dt>{t('Relink')}</dt><dd>{t('Choose the parts again on the new model. The title and description stay.')}</dd>
            <dt>{t('Use the old picture')}</dt><dd>{t('Show the picture taken before, with its description. No 3D highlight.')}</dd>
            <dt>{t('Leave the scene out')}</dt><dd>{t('It’s left out of the next published version. The scene stays here.')}</dd>
          </dl>
          {fine.length > 0 && <p className="lf-caption">{t('Fine: {names}', { names: fine.map((p) => sceneName(t, p)).join(', ') })}</p>}
        </aside>
      </div>
    </div>
  );
}
