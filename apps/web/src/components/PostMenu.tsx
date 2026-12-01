import { Flag, Link2, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ReportDialog } from '@/components/ReportDialog';
import { useRouter } from '@/lib/navigation';
import { DropdownMenu, IconButton, MenuItem, MenuSeparator, useToast } from 'ultima-ds';
import { useT } from '@/lib/i18n';

export function PostMenu({ postId, mine, author }: { postId: string; mine: boolean; author?: { id: string; displayName: string } }) {
  const { toast } = useToast(); const router = useRouter(); const [reporting, setReporting] = useState(false); const t = useT();
  const copy = async () => { await navigator.clipboard.writeText(new URL(`/posts/${postId}`, location.origin).toString()); toast({ title: t('Link copied'), tone: 'success' }); };
  return (
    <>
    <DropdownMenu aria-label={t('Post actions')} width={200} trigger={<IconButton icon={<MoreHorizontal size={16} />} aria-label={t('More')} size="sm" />}>
      <MenuItem icon={<Link2 size={16} />} onClick={copy}>{t('Copy link')}</MenuItem>
      {mine ? (
        <>
          <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(`/studio/posts/${postId}`)}>{t('Edit post')}</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Trash2 size={16} />} onClick={() => router.push(`/studio/posts/${postId}?delete=1`)}>{t('Delete post')}</MenuItem>
        </>
      ) : (
        <MenuItem icon={<Flag size={16} />} onClick={() => setReporting(true)}>{t('Report post')}</MenuItem>
      )}
    </DropdownMenu>
    {!mine && <ReportDialog kind="post" targetId={postId} userId={author?.id} name={author?.displayName} open={reporting} onOpenChange={setReporting} />}
    </>
  );
}
