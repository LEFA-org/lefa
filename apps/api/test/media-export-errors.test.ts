// Media Lab 오류 문구 (PRD 4.4 · MLST · MLS06c) — 모든 코드, 비밀 · 링크 없음
import { describe, expect, it } from 'vitest';
import { MEDIA_ERROR_CODES, codeFromError, fillCopy, safeText, userMessage } from '../src/lib/media-export';

const all = (m: ReturnType<typeof userMessage>) => [m.title, m.safe, m.help].map((s) => fillCopy(s, m.params)).join(' ');

describe('media error messages', () => {
  it('every PRD code has what happened, what is safe and what to do, plus a retry flag', () => {
    expect(MEDIA_ERROR_CODES).toHaveLength(11);
    for (const code of MEDIA_ERROR_CODES) {
      const m = userMessage(code);
      expect(m.code).toBe(code);
      for (const s of [m.title, m.safe, m.help]) { expect(s.length).toBeGreaterThan(5); expect(s).not.toMatch(/\{\w+\}/); }
      expect(typeof m.retryable).toBe('boolean');
      // 코드 이름(대문자 · 밑줄)을 문장에 그대로 쓰지 않는다 — 화면이 "Error code: …"로 따로 보인다
      expect(all(m)).not.toMatch(/[A-Z]{3,}_[A-Z]/);
    }
  });

  it('retryable split: transient failures yes, input / permission problems no', () => {
    const r = Object.fromEntries(MEDIA_ERROR_CODES.map((c) => [c, userMessage(c).retryable]));
    expect(r).toEqual({
      INVALID_FORMAT: false, ASSET_TOO_LARGE: false, UNSUPPORTED_CODEC: false, MISSING_PARTS: false, RENDER_OOM: true, GPU_UNAVAILABLE: true,
      QUOTA_EXCEEDED: false, REVISION_CONFLICT: false, FORBIDDEN: false, EXPIRED_ASSET: true, PUBLISH_AUTH_REQUIRED: true,
    });
  });

  it('matches the design copy (MLS06c · MLST)', () => {
    const oom = userMessage('RENDER_OOM', { frame: 412, frames: 600 });
    expect(fillCopy(oom.title, oom.params)).toBe('Your browser ran out of memory');
    expect(fillCopy(oom.safe, oom.params)).toBe('The video stopped at frame 412 of 600. Nothing was saved and this doesn’t count toward your limit.');
    expect(oom.help).toBe('Choose 720p, close other tabs, or try Chrome or Edge on a computer. Longer videos need more memory.');
    expect(oom.next).toBe('lower_quality');
    expect(fillCopy(userMessage('QUOTA_EXCEEDED', { limit: 5 }).title, { limit: 5 })).toBe('You’ve used all 5 videos this month');
    expect(userMessage('QUOTA_EXCEEDED', { kind: 'image' }).title).toBe('You’ve used all your images this month');
    expect(userMessage('REVISION_CONFLICT').title).toBe('This project changed somewhere else');
    expect(userMessage('FORBIDDEN').safe).toMatch(/can only be opened by their owner/);
    expect(userMessage('INVALID_FORMAT').help).toBe('Save it again from LDraw or BrickLink Studio and upload it again.');
  });

  it('never puts tokens or signed links in the message, even when the context carries them', () => {
    const evil = 'https://files.lefa.pics/media/abc/clip.mp4?X-Amz-Signature=0123456789abcdefABCDEF0123456789&X-Amz-Credential=AKIA1234567890EXAMPLE';
    for (const code of MEDIA_ERROR_CODES) {
      const m = userMessage(code, { name: evil, frame: 1, frames: 2, limit: 3, maxMB: 50 });
      const s = all(m);
      expect(s).not.toMatch(/https?:\/\/|X-Amz|Signature|Credential|AKIA/);
    }
    expect(safeText(evil)).toBe('clip.mp4');
    expect(safeText('lefa_AbCdEf123456_token for you')).toBe('… for you');
    expect(safeText('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl')).toBe('…');
    expect(safeText('Steampunk_Elephant_Reel_Final_Version.mp4')).toBe('Steampunk_Elephant_Reel_Final_Version.mp4');
    expect(safeText('x'.repeat(200)).length).toBeLessThanOrEqual(80);
  });

  it('unknown codes fall back to a generic message, never the raw text', () => {
    const m = userMessage('Error: token=lefa_abcdef123456 at https://x');
    expect(m.code).toBe('UNKNOWN');
    expect(all(m)).not.toMatch(/token|https/);
    expect(m.retryable).toBe(true);
  });

  it('browser error text maps to codes the same way the runner reads memory errors', () => {
    expect(codeFromError(new Error('Array buffer allocation failed'))).toBe('RENDER_OOM');
    expect(codeFromError('This device ran out of memory while saving the file.')).toBe('RENDER_OOM');
    expect(codeFromError('WebGL context lost')).toBe('GPU_UNAVAILABLE');
    expect(codeFromError('NotSupportedError: Unsupported codec')).toBe('UNSUPPORTED_CODEC');
    expect(codeFromError('This browser can’t make videos. Try a recent Chrome, Edge or Safari, or make an image instead.')).toBe('UNSUPPORTED_CODEC');
    expect(codeFromError('Network down')).toBeNull();
    expect(codeFromError(undefined)).toBeNull();
  });
});
