import { Badge, StatusBadge } from '@lefa/ui';

/** StatusBadge + the S1 "archived" lifecycle state (not in the shared badge map). */
export function LifecycleBadge({ status }: { status: string }) {
  return status === 'archived' ? <Badge tone="neutral">보관됨</Badge> : <StatusBadge status={status} />;
}
