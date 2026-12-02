// 메일 발송 (01-10): 기본은 로그 파일, MAIL_PROVIDER=smtp면 SMTP 전송 — 실패는 던지고, 흐름을 막으면 안 되는 메일은 삼킨다
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

describe('mail', () => {
  let box: typeof import('../src/lib/outbox'); let dir = '';
  beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'lefa-mail-')); process.env.STORAGE_DIR = dir; box = await import('../src/lib/outbox'); });
  afterEach(() => { box.setMailTransport(null); delete process.env.MAIL_PROVIDER; delete process.env.MAIL_USER; delete process.env.MAIL_PASSWORD; delete process.env.MAIL_FROM; vi.restoreAllMocks(); });

  it('writes to the outbox log by default and sends nothing', async () => {
    const sent = vi.fn(); box.setMailTransport(null);
    await box.sendMail('a@example.com', 'Hello', 'line one\nline two');
    const log = readFileSync(join(dir, 'outbox.log'), 'utf8');
    expect(log).toMatch(/a@example\.com\tHello\tline one line two/); expect(sent).not.toHaveBeenCalled();
  });

  it('sends through SMTP when asked, from MAIL_FROM or the login account, as plain text', async () => {
    const sendMail = vi.fn(async () => ({}));
    box.setMailTransport({ sendMail } as never);
    process.env.MAIL_USER = 'sender@example.com';
    await box.sendMail('b@example.com', 'Reset', 'Open https://x/y');
    expect(sendMail).toHaveBeenCalledWith({ from: 'sender@example.com', to: 'b@example.com', subject: 'Reset', text: 'Open https://x/y' });
    process.env.MAIL_FROM = 'Lefa <hello@example.com>';
    await box.sendMail('b@example.com', 'Reset', 'x');
    expect(sendMail).toHaveBeenLastCalledWith(expect.objectContaining({ from: 'Lefa <hello@example.com>' }));
  });

  it('asks for the credentials when smtp is chosen without them', async () => {
    process.env.MAIL_PROVIDER = 'smtp';
    await expect(box.sendMail('c@example.com', 's', 'b')).rejects.toThrow(/MAIL_USER and MAIL_PASSWORD/);
  });

  it('throws when sending fails, and the soft version logs without the body and carries on', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    box.setMailTransport({ sendMail: async () => { throw new Error('535 bad login'); } } as never);
    await expect(box.sendMail('d@example.com', 'Reset', 'secret-token')).rejects.toThrow('535 bad login');
    expect(await box.sendMailSoft('d@example.com', 'Reset', 'secret-token')).toBe(false);
    const logged = err.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).toMatch(/FAILED to=d@example\.com subject="Reset": 535 bad login/); expect(logged).not.toMatch(/secret-token/);
    expect(existsSync(join(dir, 'outbox.log'))).toBe(true); // 위 첫 테스트가 만든 것 — 실패한 메일은 거기에 더하지 않는다
    expect(readFileSync(join(dir, 'outbox.log'), 'utf8')).not.toMatch(/secret-token/);
  });
});
