// 대기 신청 버튼: 누르면 지금 화면 위에 신청 창 (휴대폰은 아래에서 올라오는 시트). 닫으면 그 화면 · 그 자리로. entry는 어느 화면에서 열었는지
import { useCallback, useEffect, useState } from 'react';
import { Button, Dialog, type ButtonProps } from 'ultima-ds';
import { firstUtm } from '@/lib/events';
import { useT } from '@/lib/i18n';
import { WaitlistForm, type WaitlistEntry, type WaitlistView } from './WaitlistForm';

export function WaitlistButton({ entry, children, ...button }: { entry: WaitlistEntry } & Omit<ButtonProps, 'onClick'>) {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => { firstUtm(); }, []); // 창을 열기 전에 화면을 옮겨 다녀도 처음 유입이 남게
  return (
    <>
      <Button variant="primary" {...button} onClick={() => setOpen(true)}>{children ?? t('Get the open alert')}</Button>
      <WaitlistDialog entry={entry} open={open} onOpenChange={setOpen} />
    </>
  );
}

const BACK: Record<WaitlistEntry, string> = { work: 'Back to the work you were viewing', creator: 'Back to the gallery', home: 'Back to the page', direct: 'Back to the page' };

export function WaitlistDialog({ entry, open, onOpenChange }: { entry: WaitlistEntry; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const [view, setView] = useState<WaitlistView>('loading');
  const change = useCallback((v: WaitlistView) => setView(v), []);
  const form = view === 'form' || view === 'loading';
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="md" className="lf-wldialog"
      title={form ? t('Open Beta alert') : <span className="lf-visually-hidden">{t('Open Beta alert')}</span>}
      description={form ? t('We’ll email you when the Open Beta opens.') : undefined}>
      <WaitlistForm entry={entry} onViewChange={change} done={<Button variant="primary" size="lg" fullWidth onClick={() => onOpenChange(false)}>{t(BACK[entry])}</Button>} />
    </Dialog>
  );
}
