import { useState, type ReactNode } from 'react';
import { Button, Dialog, Radio } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import type { CreatorVisibility } from '@lefa/db';

// 시리즈 · 전시의 공개 범위와 공개 확인: 방문자에게 무엇이 보이는지 읽고 고른다

export const VISIBILITY_LABEL: Record<CreatorVisibility, string> = { public: 'Public', unlisted: 'Link-only', private: 'Private' };
export const VISIBILITY_HINT: Record<CreatorVisibility, string> = {
  public: 'Anyone can open it, and search engines can find it.',
  unlisted: 'Only people with the link. Not listed or indexed.',
  private: 'Only you.',
};

export function VisibilityDialog({ title, value, summary, onClose, onConfirm }: { title: string; value: CreatorVisibility; summary: ReactNode; onClose: () => void; onConfirm: (v: CreatorVisibility) => void }) {
  const t = useT(); const [picked, setPicked] = useState<CreatorVisibility>(value === 'private' ? 'public' : value);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} size="md" title={title}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" onClick={() => onConfirm(picked)}>{picked === 'private' ? t('Keep it private') : t('Make it visible')}</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        <div className="lf-cs-summary">{summary}</div>
        <fieldset className="lf-cs-vis">
          <legend className="lf-caption">{t('Who can see it')}</legend>
          {(['public', 'unlisted', 'private'] as const).map((v) => (
            <div key={v}>
              <Radio name="creator-visibility" value={v} label={t(VISIBILITY_LABEL[v])} checked={picked === v} onChange={() => setPicked(v)} />
              <span className="lf-caption">{t(VISIBILITY_HINT[v])}</span>
            </div>
          ))}
        </fieldset>
      </div>
    </Dialog>
  );
}
