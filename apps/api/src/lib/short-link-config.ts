// 짧은 주소 /r/<slug> (ML-106)의 숫자 · 낱말 — 여기 한 곳에만 둔다. 모두 TBD (사람이 정한다)

export const SHORT_LINKS = {
  /** 쓰는 글자: 소문자 · 숫자에서 헷갈리는 0 · o · 1 · l을 뺀 32자 (영상에서 눈으로 읽고 손으로 친다) */
  alphabet: 'abcdefghijkmnpqrstuvwxyz23456789',
  /** 처음 길이. 32^6 ≈ 10억 */
  length: 6, // TBD
  /** 겹치면 다시 뽑는다: 이 횟수까지는 처음 길이, 그 뒤로는 longLength */
  shortTries: 4, // TBD
  /** 처음 길이로 계속 겹칠 때의 길이 */
  longLength: 7, // TBD
  /** 모두 몇 번까지 뽑아 보는가 — 다 겹치면 이번에는 주소 줄 없이 (다음에 열 때 다시) */
  maxTries: 8, // TBD
  /** 통째로 쓰지 않는 slug: 사이트 주소처럼 보이거나 Lefa · 운영을 사칭할 수 있는 것 (o · l이 든 낱말은 애초에 나오지 않아 적지 않는다) */
  reserved: ['admin', 'assets', 'checks', 'faq', 'media', 'parts', 'privacy', 'search', 'signup', 'staff', 'static', 'terms', 'verify', 'wanted', 'www'], // TBD
  /** 어디에 들어 있어도 쓰지 않는 낱말 (욕설 · 혐오 — 이 글자들로 만들 수 있는 것만) */
  blocked: ['anus', 'cum', 'cunt', 'dick', 'fag', 'fuck', 'jizz', 'kkk', 'nazi', 'nigg', 'penis', 'piss', 'rape', 'sex', 'shit', 'tits', 'twat', 'vagina', 'wank',
    'ssib', 'sibar', 'gaesae', 'kusa'], // TBD
} as const;
