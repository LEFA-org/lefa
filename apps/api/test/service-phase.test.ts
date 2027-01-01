// 서비스 단계 판정 (CBT · OBT · RELEASE · 설정 오류 CLOSED), 도메인 판별, 대기 신청 개방 조건 — DB 없음
import { describe, expect, it } from 'vitest';
import { CBT_CONFIG, waitlistOpen } from '../src/lib/cbt-config';
import { gated, phaseState, SITE_HEADER, siteOf, type Phase } from '../src/lib/service-phase';
import { isListedProject } from '../src/lib/visibility';

const cbt = { SERVICE_PHASE: 'CBT', APP_URL: 'https://lefa.pics', BETA_URL: 'https://beta.lefa.pics' };

describe('service phase', () => {
  it('takes exactly CBT, OBT and RELEASE', () => {
    expect(phaseState(cbt)).toEqual({ phase: 'CBT', problem: null });
    // OBT · RELEASE는 BETA_URL이 없어도 된다 (이동이 없을 뿐)
    expect(phaseState({ SERVICE_PHASE: 'OBT' })).toEqual({ phase: 'OBT', problem: null });
    expect(phaseState({ SERVICE_PHASE: 'RELEASE' })).toEqual({ phase: 'RELEASE', problem: null });
  });

  it('closes on a missing or misspelled value', () => {
    for (const v of [undefined, '', 'cbt', 'Release', ' OBT', 'BETA', 'CLOSED']) {
      const s = phaseState({ ...cbt, SERVICE_PHASE: v });
      expect(s.phase, String(v)).toBe('CLOSED');
      expect(s.problem, String(v)).toMatch(/SERVICE_PHASE/);
    }
  });

  it('closes a CBT that has nowhere else to send testers', () => {
    const bad: Record<string, string | undefined>[] = [
      { BETA_URL: undefined }, { BETA_URL: '' }, { BETA_URL: 'beta.lefa.pics' }, { APP_URL: undefined }, { APP_URL: '' },
      { BETA_URL: 'https://lefa.pics' }, { BETA_URL: 'http://LEFA.pics/beta' },
    ];
    for (const patch of bad) {
      const s = phaseState({ ...cbt, ...patch });
      expect(s.phase, JSON.stringify(patch)).toBe('CLOSED');
      expect(s.problem, JSON.stringify(patch)).toMatch(/_URL/);
    }
    expect(phaseState({ SERVICE_PHASE: 'CBT', APP_URL: 'http://localhost:3000', BETA_URL: 'http://beta.localhost:3000' }).phase).toBe('CBT');
  });

  it('gates work routes in CBT and CLOSED only', () => {
    expect((['CBT', 'CLOSED', 'OBT', 'RELEASE'] as Phase[]).map((p) => gated(p))).toEqual([true, true, false, false]);
  });

  it('reads the site from the header the web layer writes, main when it is missing', () => {
    expect(siteOf(new Headers({ [SITE_HEADER]: 'beta' }))).toBe('beta');
    expect(siteOf(new Headers({ [SITE_HEADER]: 'main' }))).toBe('main');
    expect(siteOf(new Headers({ [SITE_HEADER]: 'BETA' }))).toBe('main');
    expect(siteOf(new Headers())).toBe('main');
    expect(siteOf(null)).toBe('main');
  });

  it('opens sign-ups only in CBT with a retention period and a contact', () => {
    const set = { retentionDays: 30, contact: 'support@lefa.pics' };
    expect(waitlistOpen('CBT', set)).toBe(true);
    for (const p of ['OBT', 'RELEASE', 'CLOSED'] as Phase[]) expect(waitlistOpen(p, set), p).toBe(false);
    expect(waitlistOpen('CBT', { ...set, retentionDays: null })).toBe(false);
    expect(waitlistOpen('CBT', { ...set, contact: ' ' })).toBe(false);
    // 주인이 정한 기본값: 180일 · support@lefa.pics — CBT에서 신청을 받는다
    expect(CBT_CONFIG).toMatchObject({ retentionDays: 180, contact: 'support@lefa.pics' });
    expect(waitlistOpen('CBT')).toBe(true);
  });

  it('does not call a held work listed', () => {
    expect(isListedProject('published', 'public', false)).toBe(true);
    expect(isListedProject('published', 'public', true)).toBe(false);
  });
});
