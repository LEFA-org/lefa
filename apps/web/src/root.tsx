import { useEffect, useState, type ReactNode } from 'react';
import { Links, Meta, Outlet, redirect, Scripts, ScrollRestoration, useNavigate, useRevalidator, useRouteLoaderData, type LoaderFunctionArgs } from 'react-router';
import 'wanted-sans/fonts/webfonts/variable/split/WantedSansVariable.css';
import 'ultima-ds/styles.css';
import './globals.css';
import './styles/discover.css';
import './styles/explore-home.css';
import './styles/project.css';
import './styles/post.css';
import './styles/studio.css';
import './styles/account.css';
import './styles/commerce.css';
import './styles/import.css';
import './styles/parts.css';
import './styles/guide.css';
import './styles/landing.css';
import './styles/for-creators.css';
import './styles/portfolio.css';
import './styles/founding.css';
import './styles/media.css';
import './styles/analytics.css';
import './styles/media-w1d.css'; // Media Lab v2 상태 · 움직임 줄이기 (W1D)
import './styles/media-w2a.css'; // Ops › Funnel · Media Lab (W2-1)
import './styles/touch.css'; // 휴대폰에서 누르는 곳 44px (맨 끝: 앞 파일의 크기보다 이긴다)
import './styles/studio-overflow.css'; // Studio 글 넘침 정리 (touch.css 뒤: 같은 무게일 때 이긴다)
import { preloadModule } from 'react-dom';
import localeChunks from 'virtual:locale-chunks';
import { Providers } from '@/components/Providers';
import { FeedbackProvider } from '@/components/feedback/Feedback';
import { setNav } from '@/lib/api';
import { apiFetch } from '@/lib/api.server';
import { guardMove, pageUrl } from '@/lib/site-guard';
import { title } from '@/lib/meta';
import type { RootData } from '@/lib/root';
import type { load as loadRoot } from '@api/loaders/root';
import { parseTheme, THEME_COOKIE, THEME_SCRIPT } from '@api/lib/theme';
import { LANG_COOKIE, pickLocale } from '@/lib/i18n';
import { useTruncationTitles } from '@/lib/truncation-title';
import { ErrorPage } from '@/components/ErrorPage';

export async function loader({ request }: LoaderFunctionArgs): Promise<RootData> {
  const cookie = request.headers.get('cookie') ?? '';
  const theme = parseTheme(cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`))?.[1]);
  const lang = pickLocale(cookie.match(new RegExp(`(?:^|; )${LANG_COOKIE}=([^;]*)`))?.[1], request.headers.get('accept-language'), request.headers.get('cf-ipcountry'));
  // now: 화면의 "얼마 전" 기준 (서버와 브라우저가 같은 글자를 그리게). origin: 공유 카드 · canonical의 절대 주소 (APP_URL, 없으면 요청 주소)
  const origin = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, '');
  const data = await apiFetch<Awaited<ReturnType<typeof loadRoot>>>('root', request);
  const move = guardMove(data, pageUrl(request.url), origin); // loader 없는 화면도 서비스 단계의 이동을 따른다 (lib/site-guard)
  if (move) throw redirect(move);
  return { ...data, theme, lang, now: Date.now(), origin };
}

export const meta = () => title(null);

export function Layout({ children }: { children: ReactNode }) {
  const data = useRouteLoaderData('root') as RootData | undefined;
  // 테마는 첫 HTML에만 그린다. 그 뒤로는 ThemeControls가 문서에 직접 쓴다 ('system'이면 THEME_SCRIPT가 기기 설정으로 고친다)
  const [pref] = useState(data?.theme ?? 'system');
  // 화면 언어의 번역 파일을 첫 HTML에서 미리 받게 한다 (주소는 서버에만 있다)
  const chunk = localeChunks[data?.lang ?? 'en'];
  if (chunk) preloadModule(chunk, { as: 'script' });
  return (
    <html lang={data?.lang ?? 'en'} data-theme={pref === 'light' ? 'light' : 'dark'} data-theme-pref={pref} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f4f4f4" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0a0a" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <Meta />
        <Links />
      </head>
      <body>
        <Providers locale={data?.lang ?? 'en'} now={data?.now ?? 0}>{children}</Providers>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

/** 액션(rpc)이 끝난 뒤 이동 · 다시 읽기를 할 수 있게 라우터를 넘겨 둔다 */
function NavBridge() {
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  useEffect(() => { setNav({ navigate, revalidate }); }, [navigate, revalidate]);
  useEffect(() => { document.documentElement.dataset.hydrated = '1'; }, []); // e2e가 누르기 전에 기다린다
  return null;
}

export default function App() {
  useTruncationTitles(); // 말줄임으로 잘린 글은 가리키면 전체가 title로 보인다
  return <FeedbackProvider><NavBridge /><Outlet /></FeedbackProvider>;
}

/** 오류 화면은 App을 대신하므로 피드백 창을 따로 건다 */
export function ErrorBoundary() {
  return <FeedbackProvider><ErrorPage /></FeedbackProvider>;
}
