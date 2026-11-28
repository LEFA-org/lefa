import { Tag } from '@/ui';

export function StatusTag({ status }: { status: string }) {
  const m: Record<string, [string, 'success' | 'neutral' | 'warning' | 'info']> = { published: ['Published', 'success'], draft: ['Draft', 'neutral'], private: ['Private', 'info'], archived: ['Archived', 'neutral'] };
  const [l, c] = m[status] ?? [status, 'neutral'];
  return <Tag color={c} dot>{l}</Tag>;
}
