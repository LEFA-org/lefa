// 개발 · E2E용 가짜 AI (AI_PROVIDER=fake): 밖으로 아무것도 보내지 않고 규칙으로 대답을 흉내 낸다
import { firstLine, hashtags, isLego, suggestGroups } from '../import/group';
import type { AiProvider } from './provider';

export const fakeProvider: AiProvider = {
  name: 'fake',
  async classify(posts) {
    return posts.map((p) => {
      const lego = isLego(p.caption) || /castle|moc|build|wip|brick/i.test(p.caption);
      const unsure = /market|haul|maybe/i.test(p.caption);
      return { ref: p.ref, lego, confidence: unsure ? 0.5 : lego ? 0.9 : 0.95, stage: !lego ? 'other' : /wip|progress/i.test(p.caption) ? 'wip' : 'finished' };
    });
  },
  async organize(posts) {
    const groups = suggestGroups(posts.map((p) => ({ id: p.ref, caption: p.caption, takenAt: p.date })));
    return groups.map((g) => ({
      refs: g.items.map((i) => i.id), title: g.title, tags: g.tags,
      description: firstLine(posts.find((p) => p.ref === g.items.find((i) => i.role === 'cover')?.id)?.caption ?? ''),
      confidence: g.items.length > 1 || hashtags(posts.find((p) => p.ref === g.items[0]!.id)!.caption).length ? 0.85 : 0.5,
      cover: g.items.find((i) => i.role === 'cover')?.id, buildLog: g.items.filter((i) => i.role === 'build_log').map((i) => i.id),
    }));
  },
};
