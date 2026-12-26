// 메일 — HTTP 전송 (MAIL_PROVIDER=http): Workers에는 SMTP 소켓이 없다. 실제로 보내지 않는다 (fetch를 바꿔 끼운다)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('mail over HTTP', () => {
  let box: typeof import('../src/lib/outbox'); let env: typeof import('../src/lib/env');
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(async () => {
    box = await import('../src/lib/outbox'); env = await import('../src/lib/env');
    process.env.MAIL_PROVIDER = 'http'; process.env.MAIL_HTTP_KEY = 're_secret_key'; process.env.MAIL_FROM = 'Lefa <hello@example.com>';
    box.setMailTransport(null);
    fetchMock = vi.fn(async () => Response.json({ id: 'm_1' })); vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { for (const k of ['MAIL_PROVIDER', 'MAIL_HTTP_KEY', 'MAIL_HTTP_URL', 'MAIL_FROM']) delete process.env[k]; vi.unstubAllGlobals(); vi.restoreAllMocks(); box.setMailTransport(null); });

  it('POSTs { from, to, subject, text } as JSON with a Bearer key to the default Resend-shaped URL', async () => {
    await box.sendMail('a@example.com', 'Hello', 'line one\nline two');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails'); expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_secret_key');
    expect(JSON.parse(init.body as string)).toEqual({ from: 'Lefa <hello@example.com>', to: 'a@example.com', subject: 'Hello', text: 'line one\nline two' });
  });

  it('can point at another HTTP mail API (MAIL_HTTP_URL)', async () => {
    process.env.MAIL_HTTP_URL = 'https://api.cloudflare.com/client/v4/accounts/acc/email/sending/send';
    await box.sendMail('a@example.com', 'Hi', 'x');
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('https://api.cloudflare.com/client/v4/accounts/acc/email/sending/send');
  });

  it('throws on a non-2xx answer without putting the key or the mail body in the message; the soft version logs and carries on', async () => {
    fetchMock.mockImplementation(async () => new Response('{"message":"domain not verified"}', { status: 403 }));
    await expect(box.sendMail('b@example.com', 'Reset', 'secret-token')).rejects.toThrow(/Mail API answered 403: .*domain not verified/);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await box.sendMailSoft('b@example.com', 'Reset', 'secret-token')).toBe(false);
    const logged = err.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).toMatch(/FAILED to=b@example\.com subject="Reset"/); expect(logged).not.toMatch(/secret-token|re_secret_key/);
  });

  it('asks for the key / sender when they are missing, and the env check names them', async () => {
    delete process.env.MAIL_HTTP_KEY; box.setMailTransport(null);
    await expect(box.sendMail('c@example.com', 's', 'b')).rejects.toThrow(/MAIL_HTTP_KEY/);
    process.env.MAIL_HTTP_KEY = 'k'; delete process.env.MAIL_FROM; box.setMailTransport(null);
    await expect(box.sendMail('c@example.com', 's', 'b')).rejects.toThrow(/MAIL_FROM/);
    expect(env.envProblems({ MAIL_PROVIDER: 'http' } as never)).toEqual(expect.arrayContaining([expect.stringMatching(/MAIL_HTTP_KEY is required/), expect.stringMatching(/MAIL_FROM is required/)]));
    expect(env.envProblems({ MAIL_PROVIDER: 'http', MAIL_HTTP_KEY: 'k', MAIL_FROM: 'a@b.c' } as never)).toEqual([]);
  });
});
