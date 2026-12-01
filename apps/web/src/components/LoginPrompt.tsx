import { usePathname, useSearchParams } from '@/lib/navigation';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Dialog } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { LinkButton } from './LinkButton';

// 로그인이 필요한 동작(좋아요 · 저장 · 팔로우 · 댓글)을 누르면 뜨는 안내. 로그인하면 이 페이지로 돌아온다
const Ctx = createContext<(what: string) => void>(() => {});
export const useLoginPrompt = () => useContext(Ctx);

export function LoginPromptProvider({ children }: { children: ReactNode }) {
  const [what, setWhat] = useState<string | null>(null);
  const path = usePathname(); const sp = useSearchParams(); const t = useT();
  const next = encodeURIComponent(path + (sp.size ? `?${sp}` : ''));
  const open = useCallback((w: string) => setWhat(w), []);
  return (
    <Ctx.Provider value={open}>
      {children}
      <Dialog open={!!what} onOpenChange={(o) => !o && setWhat(null)} size="sm" title={t(`Log in to ${what ?? 'continue'}`)}
        description={t('Join Lefa to like, save and comment on builds. We’ll bring you back here.')}
        footer={<><LinkButton href={`/signup?next=${next}`}>{t('Sign up')}</LinkButton><LinkButton href={`/login?next=${next}`} variant="primary">{t('Log in')}</LinkButton></>}>
        {null}
      </Dialog>
    </Ctx.Provider>
  );
}
