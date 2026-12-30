// 장면을 지우기 전에 달라지는 곳을 보여 준다 (PRD R17 · D02): 연결한 블록, 관람 순서, 감상.
import { checkStorySpace } from '@/actions/story-space';
import { useConfirm } from '@/components/Confirm';
import { blockTitle } from '@/components/story/StoryView';
import { useT } from '@/lib/i18n';
import type { StoryDoc } from '@api/lib/story-config';
import { pointUsage } from '@api/lib/story-space';
import { sceneName } from './common';

export function useDeleteScene(workId: string, published: boolean) {
  const t = useT(); const confirm = useConfirm();
  return async (doc: StoryDoc, pointId: string): Promise<boolean> => {
    const point = doc.points?.find((p) => p.id === pointId); if (!point) return false;
    const usage = pointUsage(doc, pointId);
    // 감상 수는 서버가 센다. 못 세면 수 없이 알린다
    const check = await checkStorySpace(workId).catch(() => null);
    const comments = check && 'ok' in check ? check.comments[pointId] ?? 0 : null;
    const left = (doc.tour?.steps.length ?? 0) - 1;
    const items: [string, string, string][] = [
      ...(usage.blockIds.length ? [['blocks', t('Blocks with this scene: {n}', { n: usage.blockIds.length }),
        t('This scene leaves “{names}”. The blocks and their text stay.', { names: doc.blocks.filter((b) => usage.blockIds.includes(b.id)).map((b) => blockTitle(t, b)).join(', ') })] as [string, string, string]] : []),
      ...(usage.tourStep ? [['tour', t('Scene {n} of the viewing order', { n: usage.tourStep }),
        !doc.tour?.enabled ? t('The order keeps {n} scenes.', { n: left }) : left >= 2 ? t('The tour keeps showing with {n} scenes.', { n: left }) : t('The tour button is hidden because fewer than 2 scenes are left.')] as [string, string, string]] : []),
      ...(comments !== 0 ? [['comments', comments === null ? t('Thoughts on this scene') : t('Thoughts on this scene: {n}', { n: comments }), t('Visitors no longer see them.')] as [string, string, string]] : []),
    ];
    return confirm({
      title: t('Delete the scene “{name}”?', { name: sceneName(t, point) }),
      description: published ? t('Check what changes first. The published work stays the same until you publish again.') : t('Check what changes first.'),
      confirmLabel: t('Delete scene'),
      content: items.length ? <ul className="lf-s3d__impact" data-testid="delete-impact">{items.map(([k, head, body]) => <li key={k}><b>{head}</b><span className="lf-caption">{body}</span></li>)}</ul> : undefined,
    });
  };
}
