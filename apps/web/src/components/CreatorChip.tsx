import Link from '@/components/Link';
import { Avatar } from '@/ui';
import { profileHref, type CreatorRef } from '@api/lib/view';

export function CreatorAvatar({ c, size = 'sm' }: { c: CreatorRef; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' }) {
  return <Avatar name={c.displayName} src={c.avatarUrl ?? undefined} size={size} tone={c.tone} />;
}

export function CreatorLink({ c, size = 'xs', className }: { c: CreatorRef; size?: 'xs' | 'sm' | 'md'; className?: string }) {
  return (
    <Link href={profileHref(c)} className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      <CreatorAvatar c={c} size={size} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.displayName}</span>
    </Link>
  );
}
