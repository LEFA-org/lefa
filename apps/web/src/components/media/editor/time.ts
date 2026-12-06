// 편집기 시간 표시: 프레임 → "0:06" · "7.0 s" (프레임이 기준, 초는 보여 주기만)
export const clock = (frame: number, fps: number) => {
  const s = Math.floor(frame / fps);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const seconds = (frames: number, fps: number) => (frames / fps).toFixed(1);
