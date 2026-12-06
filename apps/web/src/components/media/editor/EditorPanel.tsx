// 오른쪽 패널 한 칸 (MLE01 Inspector 탭 · MLM03 시트). EDITOR_PANELS에 패널이 있으면 그것을, 없으면 비어 있다는 것을 분명히 보인다 (가짜 설정을 그리지 않는다)
import { PanelRightOpen } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { EDITOR_PANELS, PANEL_LABEL, type EditorPanelProps, type PanelTab } from './panels';

export function EditorPanel({ tab, ...props }: EditorPanelProps & { tab: PanelTab }) {
  const t = useT();
  const Panel = EDITOR_PANELS[tab];
  if (Panel) return <Panel {...props} />;
  return (
    <div className="lf-mle-empty" data-testid={`panel-${tab}`} data-empty>
      <PanelRightOpen size={20} aria-hidden />
      <b>{t('{panel} settings aren’t here yet', { panel: t(PANEL_LABEL[tab]) })}</b>
      <span className="lf-caption">{t('This part of the editor is still being built. You can arrange scenes and change their length on the timeline.')}</span>
    </div>
  );
}
