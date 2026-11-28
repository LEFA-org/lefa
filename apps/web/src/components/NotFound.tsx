import { Compass } from 'lucide-react';
import { EmptyState } from '@/ui';
import { LinkButton } from './LinkButton';

/** 없는 주소 · 지워졌거나 볼 수 없는 것 */
export function NotFound() {
  return (
    <main className="lf-page lf-notfound">
      <EmptyState icon={<Compass size={20} />} title="Page not found"
        description="It may have been removed, made private, or the link is wrong."
        actions={<LinkButton href="/explore" variant="primary">Go to Explore</LinkButton>} />
    </main>
  );
}
