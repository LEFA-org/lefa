import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button, Dialog } from 'ultima-ds';
import { useT } from '@/lib/i18n';

export type Ask = string | { title: string; description?: string; confirmLabel?: string; cancelLabel?: string; tone?: 'danger' | 'primary';
  /** 설명 아래에 덧붙일 것 (연결된 것의 목록 같은). 있으면 창이 조금 넓어진다 */ content?: ReactNode };
type Pending = { title: string; description?: string; confirmLabel?: string; cancelLabel?: string; tone: 'danger' | 'primary'; content?: ReactNode };

// 브라우저 기본 confirm 대신 앱 안 대화상자로 확인을 받는다 — `if (!(await confirm('…'))) return;`
const Ctx = createContext<(ask: Ask) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(Ctx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [q, setQ] = useState<Pending | null>(null);
  const resolve = useRef<((ok: boolean) => void) | null>(null);
  const ask = useCallback((a: Ask) => new Promise<boolean>((done) => {
    resolve.current?.(false); // 이미 열려 있으면 앞의 물음은 취소로 닫는다
    resolve.current = done;
    setQ(typeof a === 'string' ? { title: a, tone: 'danger' } : { ...a, tone: a.tone ?? 'danger' });
  }), []);
  const close = (ok: boolean) => { resolve.current?.(ok); resolve.current = null; setQ(null); };
  return (
    <Ctx.Provider value={ask}>
      {children}
      {/* 지우기 같은 되돌릴 수 없는 일이라 바깥 클릭으로는 닫지 않는다 (Esc · 취소는 된다) */}
      <Dialog open={!!q} onOpenChange={(o) => { if (!o) close(false); }} size={q?.content ? 'md' : 'sm'} dismissible={false} className="lf-confirm" title={q?.title ?? ''} description={q?.description}
        footer={<><Button variant="ghost" onClick={() => close(false)}>{q?.cancelLabel ?? t('Cancel')}</Button><Button variant={q?.tone === 'primary' ? 'primary' : 'danger'} onClick={() => close(true)}>{q?.confirmLabel ?? t('Continue')}</Button></>}>
        {q?.content ?? null}
      </Dialog>
    </Ctx.Provider>
  );
}
