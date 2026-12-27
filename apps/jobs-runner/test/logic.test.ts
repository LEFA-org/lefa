import { describe, expect, it, vi } from 'vitest';
import { containerEnv, isBusy, onQueue, onScheduled, type Wake } from '../src/logic';

describe('lefa-jobs-runner', () => {
  it('Queue 배치는 메시지가 몇 개든 컨테이너를 한 번만 깨우고 ack한다', async () => {
    const wake = vi.fn<Wake>().mockResolvedValue();
    const batch = { ackAll: vi.fn(), retryAll: vi.fn() };
    await onQueue(batch, wake);
    expect(wake).toHaveBeenCalledTimes(1);
    expect(wake).toHaveBeenCalledWith('/wake');
    expect(batch.ackAll).toHaveBeenCalled();
    expect(batch.retryAll).not.toHaveBeenCalled();
  });

  it('깨우지 못하면 ack하지 않고 다시 시도하게 한다', async () => {
    const batch = { ackAll: vi.fn(), retryAll: vi.fn() };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await onQueue(batch, async () => { throw new Error('container down'); });
    expect(batch.ackAll).not.toHaveBeenCalled();
    expect(batch.retryAll).toHaveBeenCalledWith({ delaySeconds: 10 });
  });

  it('Cron은 컨테이너를 깨워 청소 + 메일 + 훑기를 시킨다', async () => {
    const wake = vi.fn<Wake>().mockResolvedValue();
    await onScheduled(wake);
    expect(wake).toHaveBeenCalledWith('/tick', { tasks: ['sweep', 'mail'], drain: true });
  });

  it('JOBS_RUNNER_CRON_TASKS가 있으면 그 작업만 시키고 훑기는 그대로 한다', async () => {
    const wake = vi.fn<Wake>().mockResolvedValue();
    await onScheduled(wake, 'mail');
    expect(wake).toHaveBeenCalledWith('/tick', { tasks: ['mail'], drain: true });
  });

  it('Cron이 깨우지 못하면 던진다 (실패로 기록된다)', async () => {
    await expect(onScheduled(async () => { throw new Error('x'); })).rejects.toThrow('x');
  });

  it('문자열 바인딩만 컨테이너 환경 변수로 넘기고 JOBS_RUNNER_*는 빼둔다', () => {
    const env = { DATABASE_URL: 'postgres://x', S3_BUCKET: 'b', JOBS_RUNNER_DEV_ROUTES: '1', JOBS_CONTAINER: {}, JOBS_QUEUE: { send() {} }, N: 5 };
    expect(containerEnv(env)).toEqual({ DATABASE_URL: 'postgres://x', S3_BUCKET: 'b' });
  });

  it('/health의 busy만 보고 재울지 정한다', () => {
    expect(isBusy({ ok: true, busy: true })).toBe(true);
    expect(isBusy({ ok: true, busy: false })).toBe(false);
    expect(isBusy(null)).toBe(false);
    expect(isBusy('x')).toBe(false);
  });
});
