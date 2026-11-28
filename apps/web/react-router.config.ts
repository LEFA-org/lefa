import type { Config } from '@react-router/dev/config';

// 공개 화면은 서버에서 그리고(loader), 로그인한 사람만 보는 화면은 브라우저에서 읽는다(clientLoader)
export default { appDirectory: 'src', ssr: true } satisfies Config;
