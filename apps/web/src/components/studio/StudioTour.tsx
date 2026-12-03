import { Box, FileText, FolderOpen, Rocket } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { dismissHint } from '@/actions/settings';
import { useT } from '@/lib/i18n';
import { Button, Dialog } from '@/ui';

/** 30초 소개 — 다시 보기용 창(첫 방문의 소개는 시작하기 카드 안에 있다). 닫으면 "봤다"를 남긴다 */
export function StudioTour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT(); const [i, setI] = useState(0);
  const pages: { icon: ReactNode; title: string; body: string }[] = [
    { icon: <FolderOpen size={28} />, title: t('Projects are the home of a build'), body: t('One project holds the photos, the 3D model and its versions, the parts, the instructions and the feedback people pin on it.') },
    { icon: <FileText size={28} />, title: t('Posts are updates'), body: t('Share a work in progress, a finished shot or a question. A post can point to a project, and shows up in the feed.') },
    { icon: <Box size={28} />, title: t('Versions keep your model safe'), body: t('Each time you upload the model it becomes a new version. Older versions stay as they were, so comments on them never get lost.') },
    { icon: <Rocket size={28} />, title: t('Drafts are private'), body: t('Nothing is shown to anyone until you publish. Publish when you’re happy — and unpublish any time.') },
  ];
  const last = i === pages.length - 1;
  const close = () => { void dismissHint('studio_tour'); setI(0); onClose(); };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }} size="md" title={t('Studio in 30 seconds')} description={`${i + 1} / ${pages.length}`}
      footer={<><Button variant="ghost" onClick={close}>{t('Close')}</Button>{i > 0 && <Button variant="secondary" onClick={() => setI(i - 1)}>{t('Back')}</Button>}<Button variant="primary" onClick={() => (last ? close() : setI(i + 1))}>{last ? t('Done') : t('Next')}</Button></>}>
      <div className="lf-stack lf-tour" style={{ gap: 12 }}>
        <span className="lf-tour__icon" aria-hidden>{pages[i]!.icon}</span>
        <h3 className="lf-h2" style={{ fontSize: 18 }}>{pages[i]!.title}</h3>
        <p>{pages[i]!.body}</p>
      </div>
    </Dialog>
  );
}
