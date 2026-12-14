// Quick "Camera" 도크의 한 번만 보이는 조작 안내 (D15 옵션 C): 첫 끌기 · 스크롤 · 핀치, 또는 ×로 닫으면 다시 안 나온다.
// 기억은 이 브라우저의 localStorage에만 (계정 데이터가 아니다) — 읽고 쓸 때 try/catch (비공개 모드 등에서는 기억하지 않을 뿐 동작은 그대로)
import { useCallback, useState } from 'react';
import { CAMERA_DOCK_CONFIG } from '@api/lib/media-direction-config';
import { CAMERA_TIP_DONE, cameraTipOn } from '@api/lib/media-scene';

const KEY = CAMERA_DOCK_CONFIG.tipStorageKey;
const read = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const write = () => { try { localStorage.setItem(KEY, CAMERA_TIP_DONE); } catch { /* 기억만 안 하는 것 */ } };

export type CameraTip = { on: boolean; dismiss: () => void };
/** 껍데기가 하나 가진다 — 끌기 층(첫 몸짓)과 도크(×)가 같은 것을 본다 */
export function useCameraTip(): CameraTip {
  const [on, setOn] = useState(() => cameraTipOn(read()));
  const dismiss = useCallback(() => { setOn((cur) => { if (cur) write(); return false; }); }, []);
  return { on, dismiss };
}
