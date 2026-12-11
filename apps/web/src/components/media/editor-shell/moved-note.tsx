// 옛 프로젝트 안내 (템플릿 통합 A · 설계 TPL06): 지운 템플릿(Satisfying Build · Technical Showcase Light)으로 만든 프로젝트를 열면 모델 카드 아래에 한 번만.
// 저장된 장면은 그대로 열리고, 목록에서는 옮겨 간 템플릿이 골라져 있다. "Got it" · X 둘 다 닫기 = users.dismissed_hints의 media_template_moved (다시 보이지 않는다)
import { Info, X } from 'lucide-react';
import { Button, IconButton } from '@/ui';
import { useShellContext } from './useShell';
import '@/styles/media-tplmerge.css';

export function MovedNote() {
  const { t, moved, dismissMoved } = useShellContext();
  if (!moved) return null;
  const body = moved.removed
    ? t('That template was removed. It opens in {name}. Your scenes, words and highlights are exactly as you left them.', { name: t(moved.to) })
    : t('That template is now part of {name}, so it opens there. Your scenes, words and camera are exactly as you left them.', { name: t(moved.to) });
  return (
    <section className="lf-tm-note" role="status" aria-labelledby="lf-tm-note-t" data-testid="template-moved">
      <Info size={18} aria-hidden className="lf-tm-note__icon" />
      <div className="lf-tm-note__body">
        <h3 id="lf-tm-note-t" className="lf-tm-note__t">{t('This project used {name}', { name: t(moved.from) })}</h3>
        <p className="lf-tm-note__p">{body}</p>
        <Button size="sm" variant="ghost" onClick={dismissMoved} data-testid="template-moved-ok">{t('Got it')}</Button>
      </div>
      <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Close')} onClick={dismissMoved} className="lf-tm-note__x" />
    </section>
  );
}
