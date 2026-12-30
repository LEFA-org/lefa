import { useState } from 'react';
import { Alert, Button, useToast } from 'ultima-ds';
import { releaseHold, releaseProfileHold } from '@/actions/publication';
import { useConfirm } from '@/components/Confirm';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { Approval } from '@api/lib/publication-state';
import '@/styles/publication.css';

/** 공개 보류를 푼다 (확인 창 → "누구에게나 공개하기" · "프로필 전체 공개"). projectId가 없으면 프로필 */
export function useReleaseHold() {
  const t = useT(); const router = useRouter(); const confirm = useConfirm(); const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const release = async (projectId: string | null, reveals?: NonNullable<Approval['reveals']>) => {
    const items = !reveals ? [] : [t('Photos: {n}', { n: reveals.photos }), ...(reveals.videos ? [t('Videos: {n}', { n: reveals.videos })] : []),
      ...(reveals.blocks ? [t.ctx('Story blocks: {n}', 'count', { n: reveals.blocks })] : []), ...(reveals.viewer ? [t('3D viewer')] : []), ...(reveals.scenes ? [t('3D scenes: {n}', { n: reveals.scenes })] : [])];
    if (!(await confirm({
      title: t(projectId ? 'Make this public to everyone?' : 'Make your whole profile public?'),
      description: t(projectId ? 'Everyone will see the whole work, not only the items an operator approved.' : 'Your gallery, posts and lists show to everyone again, not only the approved items.'),
      content: items.length ? <ul className="lf-pset__reveals">{items.map((i) => <li key={i}>{i}</li>)}</ul> : undefined,
      confirmLabel: t(projectId ? 'Make it public' : 'Make the profile public'), tone: 'primary',
    }))) return;
    setBusy(true);
    try {
      const r = await (projectId ? releaseHold(projectId) : releaseProfileHold());
      toast('ok' in r ? { title: t('It’s public to everyone now'), tone: 'success' } : { title: t(r.error), tone: 'danger' });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : t('Could not save'), tone: 'danger' });
    } finally { setBusy(false); router.refresh(); }
  };
  return { release, busy };
}

/** 작품 화면 · 게시 확인 위의 공개 승인 안내: 지금 누가 보는가 + 공개 설정으로 가는 입구 + 보류 해제 */
export function ApprovalNotice({ projectId, approval: a }: { projectId: string; approval: Approval }) {
  const t = useT(); const { release, busy } = useReleaseHold();
  const [tone, title, body] = a.held
    ? ['warning', 'This work is on public hold', a.gated ? 'After the open beta starts, you can make it public to everyone here.' : 'It was published during the closed beta, so visitors see only what was approved.'] as const
    : a.pending ? ['info', 'Waiting for a review', 'It isn’t public while we review it.'] as const
    : a.approved ? ['success', 'An approved version is public', 'Visitors see only what an operator approved.'] as const
    : a.gated ? ['info', 'Only you can see this work', 'During the closed beta, an operator checks it before it goes public.'] as const
    : ['info', 'This work has approval records', 'Choose what to show, then ask an operator to review it.'] as const;
  return (
    <Alert tone={tone} title={t(title)} data-testid="approval-notice" actions={
      <>
        <LinkButton href={`/studio/projects/${projectId}/public`} size="sm">{t('Visibility settings')}</LinkButton>
        {a.held && !a.gated && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void release(projectId, a.reveals ?? undefined)}>{t('Make it public to everyone')}</Button>}
      </>
    }>
      {t(body)}{a.gated && <> {t('Even after the open beta starts, only approved items show until you make it public yourself.')}</>}
    </Alert>
  );
}
