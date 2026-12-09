// 부적절한 말 목록 — 언어마다 평범한 문자열 목록 하나. 주인이 여기에 줄을 더하거나 빼면 된다 (코드는 건드리지 않는다).
// 잘 알려진 욕설 · 비하 표현 · 노골적인 성적 표현 · 폭력적인 괴롭힘 말만 둔다. 이 목록을 로그나 오류 문구에 싣지 않는다.
//
// 쓰는 법 (en)
// - 소문자 낱말 하나 = "낱말로 있을 때만" 막는다. 앞뒤가 글자가 아니어야 하고 s · ed · er · ing 같은 어미는 붙어도 된다. (Classic · assassin · grass 는 ass 에 걸리지 않는다)
// - 끝에 * 가 붙으면 = 다른 글자에 붙어 있어도 막는다 (합성어 · 붙여 쓴 말). 낱말 안에 들어가도 괜찮은 긴 말에만 붙인다.
// - 띄어 쓴 구절도 된다 ("kill yourself"). 같은 글자를 여러 번 쓴 것(fuuuck), 글자 사이의 점 · 밑줄 · 공백, 숫자 · 기호 바꿔치기(sh1t, f@ck)는 코드가 알아서 잡는다.
// 쓰는 법 (ko · ja)
// - 낱말이 문장 안 어디에 있어도 막는다 (한국어 · 일본어에는 띄어쓰기 경계가 믿을 만하지 않다). 두 음절 이상의 한국어 낱말은 글자 하나를 초성이나 쪼갠 자모로 바꿔 쓴 것(ㅅ발, 시ㅂ, ㅅㅣ발)도 잡는다. 전부 초성인 줄임말(ㅅㅂ)은 흔한 줄임말(ㄱㄱ, ㅇㄷ)과 겹칠 수 있어 목록에 따로 적는다.
// - ja는 가타카나 · 히라가나를 구분하지 않고 비교한다 (목록에는 어느 쪽으로 써도 된다).
// 오탐(문제없는 말이 걸리는 경우)은 ALLOW 에 그 낱말을 넣는다 — 검사 전에 지워진다.

export const WORDS: { en: string[]; ko: string[]; ja: string[] } = {
  en: [
    // 욕설
    'fuck*', 'fuk', 'fuq', 'fck', 'fvck', 'fucc', 'phuck', 'phuk', 'fuc',
    'shit*', 'shite', 'shyt', 'sht', 'sh1t', 'bullcrap',
    'bitch*', 'biatch', 'beatch', 'btch', 'bytch',
    'bastard', 'asshole*', 'arsehole*', 'ass', 'arse', 'asswipe*', 'asshat*', 'assface*', 'asslick*', 'assclown*', 'jackass', 'dumbass', 'smartass', 'fatass', 'dipshit*',
    'dick', 'dickhead*', 'dik', 'dck', 'cunt*', 'kunt', 'twat', 'wanker*', 'wank', 'tosser', 'bollocks', 'bellend', 'knobhead', 'dickwad', 'cockhead*', 'cocksuck*', 'cockface*',
    'pussy', 'whore*', 'slut', 'slutty', 'skank', 'thot', 'titties*', 'douche', 'douchebag*', 'piss', 'motherfuck*', 'mofo', 'stfu', 'gtfo',
    // 성적 표현
    'porn*', 'hentai*', 'blowjob*', 'blow job', 'handjob*', 'hand job', 'rimjob*', 'cumshot*', 'cum shot', 'jizz*', 'creampie*', 'dildo*', 'gangbang*', 'bukkake*', 'milf', 'horny', 'boner',
    'masturbat*', 'fap', 'clit', 'orgy', 'incest', 'rapist', 'rape', 'molester', 'pedo', 'pedophil*', 'paedophil*', 'paedo', 'child porn', 'shemale', 'tranny',
    // 비하 · 혐오
    'nigger*', 'nigga*', 'niger', 'faggot*', 'fag', 'retard', 'spick', 'chink', 'kike', 'gook', 'wetback', 'beaner', 'paki', 'raghead', 'towelhead', 'coon', 'jap', 'zipperhead', 'slant eye', 'slanteye',
    'sand nigger', 'spastic', 'mongoloid',
    // 괴롭힘 · 폭력
    'kys', 'kill yourself', 'kill urself', 'killyourself', 'hang yourself', 'neck yourself', 'drink bleach', 'die in a fire', 'hope you die', 'hope u die', 'go die', 'i will kill you', 'i hope you get raped',
    // 한국어 · 일본어 로마자 표기
    'ssibal*', 'sibal*', 'shibal*', 'gaesaekki*', 'gaesaeki*', 'byeongsin', 'byungshin', 'chinko', 'chinpo', 'manko',
  ],
  ko: [
    // 욕설
    '시발', '씨발', '씨바', '시빨', '씨빨', '씨팔', '시팔', '씨벌', '시벌', '씹새', '씹년', '씹창', '씹물', '씹할', '씹쌔', '병신', '븅신', '빙신', '병쉰', '지랄', '좆', '좃', '존나', '존니', '존내',
    '개새끼', '개새키', '개색기', '개색끼', '개세끼', '개쌔끼', '새끼야', '썅', '쌍년', '쌍놈', '엿먹', '엿이나', '아가리', '개놈', '잡년', '잡놈', '미친놈', '미친년', '미친새끼', '미친새키', '염병할', '옘병', '지랄염병',
    '니미럴', '느금마', '느그애비', '느그엄마', '니애미', '니애비', '애미뒤', '애비뒤', '엠창', '앰창', '패드립', 'ㅄ', 'ㅅㅂ', 'ㅆㅂ', 'ㅂㅅ', 'ㅈㄹ', 'ㅈㄴ',
    // 성적 표현
    '창녀', '창년', '화냥년', '갈보', '걸레년', '섹스', '섹드립', '야동', '야설', '포르노', '딸딸이', '딸쳐', '딸치', '보빨', '강간', '윤간', '자위행', '변태새끼', '섹파', '조건만남', '조건녀',
    // 비하 · 혐오
    '한남충', '김치녀', '된장녀', '맘충', '틀딱', '급식충', '쪽발이', '쪽바리', '짱깨', '짱께', '똥남아', '깜둥이', '장애새끼', '애자새끼', '지체새끼',
    // 괴롭힘 · 폭력
    '죽어버려', '뒈져', '뒈지', '뒤질래', '디질래', '자살해', '죽여버', '죽일놈', '죽일년', '뒈져라',
  ],
  ja: [
    // 욕설 · 폭력
    '死ね', 'しね', '氏ね', 'くたばれ', '殺すぞ', 'ころすぞ', 'ぶっ殺す', 'ぶっころす', 'ぶち殺', '糞', 'くそ', 'くっそ', '糞野郎', 'くそやろう', 'くそがき', 'くそばばあ', 'くそじじい', 'かす野郎',
    '消えろ', 'うせろ', '失せろ', '死んでしまえ', 'しんでしまえ', 'しんでくれ', '自殺しろ', 'じさつしろ', '首吊れ', 'くびつれ',
    // 성적 표현
    'ちんこ', 'ちんぽ', 'まんこ', 'おまんこ', 'セックス', 'せっくす', '中出し', 'なかだし', 'フェラ', 'ふぇら', '手コキ', 'オナニー', 'おなにー', 'オナホ', 'レイプ', 'れいぷ', '強姦', '輪姦', 'ロリコン', 'ろりこん', '援交', '援助交際',
    'ヤリマン', 'やりまん', 'ビッチ', '売女', '無修正', 'エロ動画', 'エロ画像', 'エロ漫画', 'エロ画', 'ポルノ', 'ぽるの', 'アダルト動画', 'ちんぽこ', 'ザーメン', 'ざーめん', 'パイパン', '痴女', 'ぱいぱん', 'フェラチオ',
    // 비하 · 혐오
    'チョン公', 'ちょんこう', '支那人', '支那', 'ジャップ', 'じゃっぷ', 'ニガー', 'にがー', 'ニグロ', 'ガイジ', 'がいじ', '池沼', 'キチガイ', 'きちがい', '気違い', '基地外', '穢多', 'ぶらくみん', '部落民',
  ],
};

// 오탐 방지 — 이 낱말은 검사 전에 지워진다 (낱말 · 구절 그대로, en은 소문자)
export const ALLOW: { en: string[]; ko: string[]; ja: string[] } = {
  en: ['scunthorpe', 'shitake', 'shiitake', 'shiitakes', 'shitzu', 'shittim', 'niggard', 'niggardly', 'pussy cat', 'pussy willow', 'pussy cats', 'maine coon', 'dick grayson', 'moby dick', 'dick van dyke', 'dick tracy'],
  ko: ['시발점', '시발역', '시발택시', '시발자동차', '병신년', '개시발', '출시발', '착시발', '정시발', '초시발', '시발표'],
  ja: ['しねま', 'しねら', 'しねん', 'くそう', 'シネマ', 'シネラ'],
};
