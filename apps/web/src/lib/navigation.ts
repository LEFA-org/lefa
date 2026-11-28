// Next의 next/navigation과 같은 모양 — 컴포넌트 코드는 그대로 두고 React Router로 움직인다
import { useMemo } from 'react';
import { useLocation, useNavigate, useParams, useRevalidator, useSearchParams as useRRSearchParams } from 'react-router';

type Opts = { scroll?: boolean };
export function useRouter() {
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  return useMemo(() => ({
    push: (href: string, o?: Opts) => { void navigate(href, { preventScrollReset: o?.scroll === false }); },
    replace: (href: string, o?: Opts) => { void navigate(href, { replace: true, preventScrollReset: o?.scroll === false }); },
    refresh: () => { void revalidate(); },
    back: () => { void navigate(-1); },
    forward: () => { void navigate(1); },
    prefetch: (_href: string) => {},
  }), [navigate, revalidate]);
}

export const usePathname = () => useLocation().pathname;
export const useSearchParams = () => useRRSearchParams()[0];
export { useParams };
