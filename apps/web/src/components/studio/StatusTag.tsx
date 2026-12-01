import { Tag } from '@/ui';
import { useT } from '@/lib/i18n';

export function StatusTag({ status }: { status: string }) {
  const t = useT();
  const m: Record<string, [string, 'success' | 'neutral' | 'warning' | 'info']> = { published: ['Published', 'success'], draft: ['Draft', 'neutral'], private: ['Private', 'info'], archived: ['Archived', 'neutral'] };
  const [l, c] = m[status] ?? [status, 'neutral'];
  return <Tag color={c} dot>{t(l)}</Tag>;
}
