// Studio IA v2 · S3: 가져오기 완료 화면의 주 단추 (작품 하나 → 그 작품의 사진·3D, 여럿 → 초안 목록, 게시물만 → Posts)
import { describe, expect, it } from 'vitest';
import { importOutcome } from '../../web/src/lib/import-outcome';

const g = (mode: string, over: Partial<{ status: string; projectId: string | null; targetProjectId: string | null; postId: string | null }> = {}) =>
  ({ status: 'done', mode, projectId: null, targetProjectId: null, postId: null, ...over });

describe('import complete: where the main button goes', () => {
  it('one work → that work’s Showcase tab', () => {
    expect(importOutcome([g('project', { projectId: 'w1' })])).toEqual({ label: 'Organize photos', href: '/studio/projects/w1?tab=showcase' });
    // 작품 하나 + 그 작품의 Build Log 게시물도 작품 하나다
    expect(importOutcome([g('project', { projectId: 'w1' }), g('post', { postId: 'p1' })]).href).toBe('/studio/projects/w1?tab=showcase');
    // 기존 작품에 사진만 더했다 (projectId가 아직 없으면 targetProjectId)
    expect(importOutcome([g('existing', { targetProjectId: 'w9' })]).href).toBe('/studio/projects/w9?tab=showcase');
    // 같은 작품에 두 묶음을 더해도 작품은 하나
    expect(importOutcome([g('existing', { projectId: 'w9' }), g('existing', { projectId: 'w9' })]).label).toBe('Organize photos');
  });

  it('several works → the drafts list', () => {
    expect(importOutcome([g('project', { projectId: 'w1' }), g('project', { projectId: 'w2' })])).toEqual({ label: 'See drafts', href: '/studio/projects?status=draft' });
  });

  it('posts only → Posts', () => {
    expect(importOutcome([g('post', { postId: 'p1' }), g('post', { postId: 'p2' })])).toEqual({ label: 'See posts', href: '/studio/posts' });
  });

  it('failed and unfinished groups do not count; nothing made → the drafts list as before', () => {
    expect(importOutcome([g('project', { projectId: 'w1' }), g('project', { status: 'failed', projectId: null })]).href).toBe('/studio/projects/w1?tab=showcase');
    expect(importOutcome([g('project', { status: 'failed' }), g('post', { status: 'pending' })])).toEqual({ label: 'See drafts', href: '/studio/projects?status=draft' });
    expect(importOutcome([]).label).toBe('See drafts');
  });
});
