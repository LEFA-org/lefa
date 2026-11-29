import { describe, expect, it } from 'vitest';
import { envProblems, lefaEnv, redact, seedAllowed } from '../src/lib/env';

const prod = { NODE_ENV: 'production', LEFA_ENV: 'production', DATABASE_URL: 'postgres://u:p@db/lefa', APP_URL: 'https://lefa.example', API_ORIGIN: 'http://127.0.0.1:3100', STORAGE_DIR: '/srv/lefa' };

describe('environments', () => {
  it('reads LEFA_ENV, falling back on NODE_ENV', () => {
    expect(lefaEnv({})).toBe('development');
    expect(lefaEnv({ NODE_ENV: 'production' })).toBe('production');
    expect(lefaEnv({ NODE_ENV: 'production', LEFA_ENV: 'staging' })).toBe('staging');
    expect(lefaEnv({ NODE_ENV: 'test' })).toBe('test');
  });

  it('refuses seeding where people have accounts, unless asked outright', () => {
    expect(seedAllowed({})).toBe(true);
    expect(seedAllowed({ LEFA_ENV: 'staging' })).toBe(false);
    expect(seedAllowed({ NODE_ENV: 'production' })).toBe(false);
    expect(seedAllowed({ NODE_ENV: 'production', LEFA_ALLOW_SEED: '1' })).toBe(true);
  });

  it('lists what a deployed environment is missing', () => {
    expect(envProblems(prod)).toEqual([]);
    expect(envProblems({ ...prod, APP_URL: 'http://lefa.example', STORAGE_DIR: '' })).toEqual([
      'STORAGE_DIR is required in production.', 'APP_URL must be https in production (session cookies are Secure).',
    ]);
    expect(envProblems({ ...prod, LEFA_ENV: 'staging', NODE_ENV: 'development', DATABASE_URL: 'postgres://x/lefa_test' })).toEqual([
      'NODE_ENV must be production in staging.', 'DATABASE_URL points at a test database in staging.',
    ]);
    expect(envProblems({})).toEqual([]); // 개발은 비어 있어도 된다
  });

  it('keeps real payments to production and wants keys in whole sets', () => {
    expect(envProblems({ ...prod, LEFA_ENV: 'staging', COMMERCE_LIVE: '1' })).toContain('COMMERCE_LIVE=1 takes real payments, so it only runs in production (this is staging).');
    expect(envProblems({ ...prod, COMMERCE_LIVE: '1' })).toEqual([]);
    expect(envProblems({ GOOGLE_CLIENT_ID: 'id' })).toEqual(['Set all of GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET or none (missing GOOGLE_CLIENT_SECRET).']);
    expect(envProblems({ LEFA_ENV: 'prod' })[0]).toMatch(/LEFA_ENV must be one of/);
  });

  it('masks secrets before they reach a log', () => {
    expect(redact('postgres://lefa:s3cret@db:5432/lefa')).toBe('postgres://lefa:***@db:5432/lefa');
    expect(redact('Authorization: Bearer lefa_abcdef123456')).toBe('Authorization: Bearer ***');
    expect(redact('token lefa_abcdef123456 used')).toBe('token lefa_*** used');
    expect(redact('/callback?code=xyz&state=s&code_verifier=v')).toBe('/callback?code=***&state=s&code_verifier=***');
    expect(redact('nothing secret here')).toBe('nothing secret here');
  });
});
