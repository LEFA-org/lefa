import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import { Button, Dialog } from 'ultima-ds';
import { useT } from '@/lib/i18n';

/**
 * 저장 안 한 바뀐 것이 있을 때 (04-04): 창을 닫거나 새로고침하면 브라우저가 묻고, 앱 안에서 다른 화면으로 가면 이 대화상자가 묻는다.
 * 같은 화면 안의 이동(탭 · ?쿼리)은 막지 않는다. 저장 버튼을 누를 때는 markSaving()으로 그 뒤의 이동(저장 후 이동)을 막지 않게 한다
 */
export function useUnsavedGuard(dirty: boolean, flush?: () => Promise<boolean>) {
  const saving = useRef(false); const t = useT();
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn);
  }, [dirty]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saving.current && currentLocation.pathname !== nextLocation.pathname);
  // 자동 저장 화면: 나가기 전에 밀린 것을 먼저 보내고, 다 저장되면 묻지 않고 간다
  const [flushing, setFlushing] = useState(false);
  useEffect(() => {
    if (blocker.state !== 'blocked' || !flush) return;
    setFlushing(true);
    void flush().then((ok) => { setFlushing(false); if (ok) blocker.proceed(); });
  }, [blocker.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const dialog = (
    <Dialog open={blocker.state === 'blocked' && !flushing} onOpenChange={(open) => { if (!open && blocker.state === 'blocked') blocker.reset(); }}
      title={t('Leave without saving?')} description={t('Your changes on this page haven’t been saved.')}
      footer={<>
        <Button variant="ghost" onClick={() => blocker.state === 'blocked' && blocker.reset()}>{t('Keep editing')}</Button>
        <Button variant="danger" onClick={() => blocker.state === 'blocked' && blocker.proceed()}>{t('Leave')}</Button>
      </>} />
  );
  return {
    dialog,
    /** 저장을 시작할 때. 실패해서 돌아오면 done()으로 다시 막는다 */
    markSaving: () => { saving.current = true; },
    done: () => { saving.current = false; },
  };
}
