import type { Config } from '@react-router/dev/config';

// 공개 화면은 서버에서 그리고(loader), 로그인한 사람만 보는 화면은 브라우저에서 읽는다(clientLoader)
// LEFA_TARGET=cloudflare: Workers 빌드. 결과는 build-cf/에 두어 Node 빌드(build/)와 섞이지 않고,
// 기본 서버 진입점을 renderToReadableStream 쪽(entry.server.web)으로 바꾼다 — Node 빌드는 renderToPipeableStream 그대로
const cloudflare = process.env.LEFA_TARGET === 'cloudflare';
export default {
  appDirectory: 'src',
  ssr: true,
  ...(cloudflare ? { buildDirectory: 'build-cf', future: { unstable_enableNodeReadableStream: true } } : {}),
} satisfies Config;
