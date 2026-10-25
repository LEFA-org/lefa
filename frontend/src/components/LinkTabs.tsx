import { Link } from '@/components/Link';
import type { ReactNode } from 'react';
import { type TabItem, Tabs } from '@lefa/ui';

/** URL-driven tabs (`?tab=`) so each tab is linkable and works without client state. */
export function LinkTabs(props: { items: TabItem[]; active: string; label: string; children?: ReactNode }) {
  return <Tabs {...props} linkAs={Link} />;
}
