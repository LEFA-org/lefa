// 편집기 위 막대의 이름 바꾸기 · 내보내기 메뉴 (D4 MLE01: 제목 옆 연필 · Export).
// 이름 바꾸기는 저장과 같은 revision 규칙: 먼저 저장을 끝내고(flush) 그 revision으로 바꾼 뒤, 돌아온 revision으로 편집기 기준을 옮긴다(rebase) — 다음 저장이 충돌하지 않는다
import { ChevronDown, Film, Image as ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, DropdownMenu, Field, IconButton, Input, MenuItem } from '@/ui';
import { useT } from '@/lib/i18n';
import { TITLE_MAX } from '@api/lib/media-project-config';

export function RenameDialog({ title, onClose, onSave }: { title: string; onClose: () => void; onSave: (name: string) => Promise<boolean> }) {
  const t = useT();
  const [v, setV] = useState(title); const [busy, setBusy] = useState(false);
  const name = v.replace(/\s+/g, ' ').trim();
  const save = async () => { if (!name || busy) return; setBusy(true); try { if (await onSave(name)) onClose(); } finally { setBusy(false); } };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('Rename project')} closeLabel={t('Close')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" loading={busy} disabled={!name || name === title} onClick={() => void save()}>{t('Save')}</Button></>}>
      <Field label={t('Project name')}><Input value={v} maxLength={TITLE_MAX} autoFocus onChange={(e) => setV(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }} /></Field>
    </Dialog>
  );
}

/** Export 옆 작은 메뉴: 영상 · 지금 재생 헤드의 한 장면(스틸) */
export function ExportMenu({ onVideo, onFrame, frameLabel }: { onVideo: () => void; onFrame: () => void; frameLabel: string }) {
  const t = useT();
  return (
    <DropdownMenu aria-label={t('Export options')} trigger={<IconButton size="sm" variant="secondary" aria-label={t('More ways to export')} icon={<ChevronDown size={16} />} data-testid="export-menu" />}>
      <MenuItem onClick={onVideo}><span className="lf-mle-scn-menu"><Film size={16} aria-hidden />{t('Export video')}</span></MenuItem>
      <MenuItem onClick={onFrame}><span className="lf-mle-scn-menu"><ImageIcon size={16} aria-hidden /><span className="lf-stack" style={{ gap: 0 }}>{t('Export this frame')}<span className="lf-caption">{frameLabel}</span></span></span></MenuItem>
    </DropdownMenu>
  );
}
