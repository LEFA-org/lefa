'use client';
import { Flag, Link2, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { DropdownMenu, IconButton, MenuItem, MenuSeparator, useToast } from 'ultima-ds';

export function PostMenu({ postId, mine }: { postId: string; mine: boolean }) {
  const { toast } = useToast(); const router = useRouter();
  const copy = async () => { await navigator.clipboard.writeText(new URL(`/posts/${postId}`, location.origin).toString()); toast({ title: 'Link copied', tone: 'success' }); };
  return (
    <DropdownMenu aria-label="Post actions" width={200} trigger={<IconButton icon={<MoreHorizontal size={16} />} aria-label="More" size="sm" />}>
      <MenuItem icon={<Link2 size={16} />} onClick={copy}>Copy link</MenuItem>
      {mine ? (
        <>
          <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(`/studio/posts/${postId}`)}>Edit post</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Trash2 size={16} />} onClick={() => router.push(`/studio/posts/${postId}?delete=1`)}>Delete post</MenuItem>
        </>
      ) : (
        <MenuItem icon={<Flag size={16} />} onClick={() => router.push(`/report?post=${postId}`)}>Report post</MenuItem>
      )}
    </DropdownMenu>
  );
}
