// Workers: 받은편지함 파일이 없다 — 받는 사람 · 제목은 outbox.ts가 서버 로그에 남긴다 (본문에는 재설정 · 확인 링크(토큰)가 있어 남기지 않는다)
export async function appendMailLog(_line: string): Promise<void> {}
