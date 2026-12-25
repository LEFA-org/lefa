// 실제 BrickLink Store API와 같은 { meta: { code, message, description }, data } 꼴
export const meta = (code: number, description: string) => ({
  meta: {
    code,
    message: code === 200 ? 'Request processed successfully' : code === 401 ? 'Unauthorized' : code === 404 ? 'Not Found' : code === 400 ? 'Bad Request' : code === 405 ? 'Method Not Allowed' : 'Service Unavailable',
    description,
  },
});
export const NOT_FOUND_BODY = () => meta(404, 'Item not found');

/** 서비스 계층의 답 — Worker가 Response로 바꾼다 */
export type Reply = { status: number; body: unknown; headers: Record<string, string> };
export const reply = (status: number, body: unknown, headers: Record<string, string> = {}): Reply => ({ status, body, headers });
