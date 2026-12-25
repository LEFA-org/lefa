import './env';
import { read } from '@lefa/pipeline/storage';
export * from '@lefa/pipeline/storage';

/** read()의 Buffer 판 — sharp · 영상 메타 지우기처럼 Buffer를 받는 라이브러리용 (복사 없이 같은 바이트를 본다) */
export const readBuffer = async (key: string): Promise<Buffer> => { const b = await read(key); return Buffer.from(b.buffer, b.byteOffset, b.byteLength); };
