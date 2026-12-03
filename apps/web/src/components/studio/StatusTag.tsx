import { Tag } from '@/ui';
import { useT } from '@/lib/i18n';

// 공개 상태. 링크 공개로 공개한 것은 옆에 "Link-only"를 붙인다 (S1)
export function StatusTag({ status, visibility }: { status: string; visibility?: string }) {
  const t = useT();
  const m: Record<string, [string, 'success' | 'neutral' | 'warning' | 'info']> = { published: ['Published', 'success'], draft: ['Draft', 'neutral'], private: ['Private', 'info'], archived: ['Archived', 'neutral'] };
  const [l, c] = m[status] ?? [status, 'neutral'];
  return <><Tag color={c} dot>{t(l)}</Tag>{status === 'published' && visibility === 'unlisted' && <Tag color="info" dot={false}>{t('Link-only')}</Tag>}</>;
}
