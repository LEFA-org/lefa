import { getViewer } from '@api/lib/auth';
import { foundingExample, myApplication, roundState } from '@api/lib/founding';

// /founding-creators (FND01 · 05, 공개 · SSR): 혜택 · 조건 · FAQ는 founding-config의 숫자로 화면이 그린다. 여기서는 라운드와 내 신청 상태 · 예시 카드
export async function load() {
  const v = await getViewer();
  const [round, mine, example] = await Promise.all([roundState(), v ? myApplication(v.id) : null, foundingExample()]);
  return {
    round: { closed: round.closed, round: round.round },
    viewer: v ? { status: mine?.app?.status ?? null, founding: !!mine?.founding, watching: !!mine?.watching, applyAgainAfter: mine?.app?.status === 'rejected' ? mine.app.applyAgainAfter : null } : null,
    example,
  };
}
