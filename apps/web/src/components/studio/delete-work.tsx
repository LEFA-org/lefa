// 작품 삭제 확인 (PRD v3.1 4절 · 시안 11 ③): 이 작품을 쓰는 Media Lab 작업과 공개한 결과가 있으면 무엇이 달라지는지 보여 주고 묻는다. 없으면 늘 하던 물음 그대로
import { Globe, Image as ImageIcon, Info, Video } from 'lucide-react';
import { Alert, Tag } from 'ultima-ds';
import { workDeleteInfo } from '@/actions/studio';
import type { Ask } from '@/components/Confirm';
import { useT, type T } from '@/lib/i18n';
import type { WorkDeleteLinks } from '@api/lib/media-projects';
import '@/styles/media-save.css';

/** 창에 늘어놓는 작업 수 (나머지는 "외 n개") */
const SHOWN = 4;

function Linked({ links, t }: { links: WorkDeleteLinks; t: T }) {
  const today = new Date().toDateString();
  const more = links.projects.length - SHOWN;
  return (
    <div className="lf-stack lf-links" data-testid="delete-links">
      <ul className="lf-links__list">
        {links.projects.slice(0, SHOWN).map((p) => {
          const status = p.status === 'archived' ? t('Archived') : t('Draft');
          return (
            <li key={p.id} className="lf-links__item">
              {p.kind === 'image' ? <ImageIcon size={20} aria-hidden /> : <Video size={20} aria-hidden />}
              <span className="lf-links__text"><b className="lf-clamp1">{p.title}</b><span className="lf-caption">{new Date(p.updatedAt).toDateString() === today ? t('{status} · edited today', { status }) : t('{status} · edited {date}', { status, date: t.date(p.updatedAt, { month: 'short', day: 'numeric' }) })}</span></span>
              <Tag color="neutral">{status}</Tag>
            </li>
          );
        })}
        {links.publicResults > 0 && (
          <li className="lf-links__item">
            <Globe size={20} aria-hidden />
            <span className="lf-links__text"><b>{t('Results made in Media Lab')}</b><span className="lf-caption">{t('On the work page: {n}', { n: links.publicResults })}</span></span>
            <Tag color="success">{t.ctx('Published', 'delete-links')}</Tag>
          </li>
        )}
      </ul>
      {more > 0 && <p className="lf-caption">{t('And {n} more', { n: more })}</p>}
      {links.publicResults > 0 && (
        <Alert tone="info" icon={<Info size={16} aria-hidden />} title={t('Deleting the work also takes them down')}>{t('They disappear with the work page. Files people already downloaded can’t be taken back.')}</Alert>
      )}
    </div>
  );
}

/** 확인 창에 넘길 물음을 만든다 (연결된 것을 먼저 읽는다 — 못 읽으면 늘 하던 물음) */
export function useDeleteWorkAsk() {
  const t = useT();
  return async (work: { id: string; title: string }): Promise<Ask> => {
    const links = await workDeleteInfo(work.id).catch(() => null);
    if (!links || (!links.projects.length && !links.publicResults)) return { title: t('Delete this work?'), description: t('“{title}” will be deleted. This can’t be undone.', { title: work.title }), confirmLabel: t('Delete') };
    return {
      title: t('Delete the work “{title}”?', { title: work.title }),
      description: links.projects.length ? t('This work is used elsewhere. If you delete it, drafts that use its 3D model can’t make files any more. Photos stay.') : t('“{title}” will be deleted. This can’t be undone.', { title: work.title }),
      confirmLabel: t('Delete work'),
      content: <Linked links={links} t={t} />,
    };
  };
}
