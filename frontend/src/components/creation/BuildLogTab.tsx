import { Link } from '@/components/Link';
import { ButtonLink, EmptyState } from '@lefa/ui';
import { Loading } from '@/components/Loading';
import { useApi } from '@/lib/api';
import { fmtDate } from '@/lib/labels';
import type { BuildLogEntry, CreationDetail } from '@/lib/types';

/** Dated build diary (COM-08). Text is rendered as plain text. */
export function BuildLogTab({ detail }: { detail: CreationDetail }) {
  const c = detail.creation;
  const r = useApi<{ items: BuildLogEntry[] }>(`/creations/${c.id}/build-log`);
  const add = detail.viewer.canEdit && (
    <ButtonLink as={Link} href={`/studio/${c.id}#build-log`} variant="secondary" size="sm">Studio에서 추가</ButtonLink>
  );
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="제작일지를 불러오지 못했어요">{r.error.message}</EmptyState>;
  if (r.data.items.length === 0) return <EmptyState title="제작일지가 없어요" action={add || undefined}>창작자가 남긴 제작 과정이 이곳에 표시됩니다.</EmptyState>;
  return (
    <div className="lefa-stack">
      {add && <div>{add}</div>}
      <ol className="timeline">
        {r.data.items.map((e) => (
          <li key={e.id} className="timeline__item">
            <time dateTime={e.happenedAt} className="timeline__date">{fmtDate(e.happenedAt)}</time>
            <div className="timeline__body">
              <h3>{e.title}</h3>
              {e.body && <p className="plain-text">{e.body}</p>}
              {e.imageUrl && <img src={e.imageUrl} alt={`${e.title} 제작 사진`} loading="lazy" width={1600} height={1200} />}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
