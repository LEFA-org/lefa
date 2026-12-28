// 피드백에 붙일 최근 오류 기록 (이 탭 안에만, 저장하지 않는다). 사용자가 "기술 정보 보내기"에 동의할 때만 보낸다.
// 담기 전에 메일 · 토큰 · 주소의 검색어를 지운다 (redactLog) — 서버가 한 번 더 지운다
import { FEEDBACK_LIMITS, redactLog } from '@api/lib/user-feedback-config';

const lines: string[] = [];
let lastCode = '';

export function noteError(message: string, code?: string) {
  lines.push(redactLog(`${new Date().toISOString().slice(11, 19)} ${message}`));
  if (lines.length > FEEDBACK_LIMITS.logLines) lines.shift();
  if (code) lastCode = redactLog(code);
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => { if (e.message) noteError(`${e.message}${e.filename ? ` @ ${e.filename}:${e.lineno}` : ''}`, e.error?.name); });
  window.addEventListener('unhandledrejection', (e) => noteError(`unhandled: ${String((e.reason as Error)?.message ?? e.reason)}`, (e.reason as Error)?.name));
}

/** 다른 계정으로 바뀌면 앞 사람의 기록을 버린다 */
export function clearLog() { lines.length = 0; lastCode = ''; }

export const diagnostics = () => ({ userAgent: navigator.userAgent, viewport: `${window.innerWidth}x${window.innerHeight}`, language: navigator.language, errorCode: lastCode || undefined, logs: [...lines] });
