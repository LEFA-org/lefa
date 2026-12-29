// 부적절한 말 검사 (lib/content-filter): 막아야 하는 글 표, 통과해야 하는 멀쩡한 글 표 (Scunthorpe 문제), en · ko · ja 우회 표현, 이름용 엄격 검사, 목록 데이터의 형식
import { describe, expect, it } from 'vitest';
import { ALLOW, WORDS } from '../src/lib/content-filter-words';
import { assertClean, changed, checkText, ContentError, contentError, INAPPROPRIATE, nameError } from '../src/lib/content-filter';

// 심한 낱말을 테스트 이름에 적지 않으려고 조각으로 나눠 쓴다
const sh = ['sh', 'it'].join(''); const fk = ['fu', 'ck'].join(''); const bt = ['bi', 'tch'].join(''); const as = ['a', 'ss'].join(''); const pn = ['po', 'rn'].join('');
const blocked = (t: string, name = false) => expect(checkText(t, { name }).ok, `should block: ${t}`).toBe(false);
const clean = (t: string, name = false) => expect(checkText(t, { name }).ok, `should pass: ${t}`).toBe(true);

describe('content filter · English', () => {
  it('blocks plain words, inflections and sentences', () => {
    for (const t of [sh, sh.toUpperCase(), `Oh ${sh}!`, `you ${bt}`, `${bt}es`, `${fk}ing great`, `${fk}er`, `what an ${as}`, `${as}es`, `big ${as}`, `shut the ${fk} up`, `${pn}`, `${pn}ography`, 'kill yourself', 'KYS', 'you should go die', 'retarded', 'she was raped', 'stfu'])
      blocked(t);
  });
  it('catches case, width forms, repeated letters and separators', () => {
    for (const t of [`${fk[0]!.toUpperCase()}${fk.slice(1)}`, 'ｆｕｃｋ', 'ＦＵＣＫ', 'fuuuuuck', `shiiiiit`, 'biiiiitch', 'f u c k', 'f.u.c.k', 'f_u_c_k', 'f-u-c-k', 'f . u . c . k', 's h i t', 'a s s', 'fu.ck', 'sh_it', 'this.shit', 'this_shit_here'])
      blocked(t);
  });
  it('catches zero-width characters, leetspeak and look-alike symbols', () => {
    for (const t of [`fu​ck`, `s­hit`, `sh⁠it`, 'sh1t', 'sh!t', 'b!tch', 'b1tch', '@sshole', 'a$$', 'a$$hole', '$h1t', 'fuck4life', 'shit2000', 'sh1t5', 'shіt' /* 키릴 і */, 'fυck' /* 그리스 υ */, 'ⓕⓤⓒⓚ', '𝐬𝐡𝐢𝐭', 'fúck', 'shít', 'sh*t', 'f*ck', 'f**k', 'f***', 'b*tch', 'b**ch', 'f*cking', 'sh*tty', '@$$'])
      blocked(t);
  });
  it('lets innocent words that merely contain a bad substring through (the Scunthorpe problem)', () => {
    for (const t of ['Classic', 'classic car', 'assassin', 'Assassin’s Creed', 'Scunthorpe', 'grass', 'Bass guitar', 'bassist', 'Dickens', 'Cockpit', 'cocktail', 'hancock', 'therapist', 'analysis', 'analyst', 'Hello', 'shell', 'Mississippi', 'Essex', 'Sussex', 'title', 'Shiitake', 'shitake mushrooms', 'Shih Tzu', 'Pakistan', 'spicy', 'spices', 'Spicer', 'retardant', 'grape', 'drape', 'scrape', 'rapeseed', 'pen is mighty', 'passion', 'compass', 'Class 5', 'Assembly line', 'assault walker', 'assistant', 'assemble', 'Maine Coon', 'raccoon', 'pussy cat', 'Dick Grayson', 'Moby Dick', 'peacock', 'cumulus', 'document', 'sextant', 'Japan', 'Japanese', 'cornucopia', 'as soon as', 'Is that so', 'a b c', 'I a m', 'R&B tunes', '**bold text**', '5*5', 'x**2', 'wi-fi', 'Kitty cats rule', 'Technic crane 42100', 'Millennium Falcon', 'Hogwarts Castle', 'The shiny brick', 'passing grade', 'classy', 'glass house', 'brass band', 'embassy', 'bypass', 'cassette', 'massive', 'mass effect', 'lass', 'sass', 'asymmetric', 'Wessex', 'Middlesex', 'dickinson'])
      clean(t);
  });
  it('reads a run of digits as a number, not as leetspeak (set numbers, piece counts, timestamps)', () => {
    for (const t of ['455', 'Set 455', '8008 pieces', 'MOC-455', '#455!', '455번 세트', 'Outro reel 1798528669455']) clean(t);
    clean('builder_455', true);
  });
  it('treats empty and non-string input as clean', () => {
    for (const t of ['', '   ', null, undefined]) expect(checkText(t as never).ok).toBe(true);
  });
});

describe('content filter · 한국어', () => {
  it('blocks common profanity, initial-consonant abbreviations, split jamo and separators', () => {
    for (const t of ['시발', '씨발', '씨발 진짜', '이 병신아', '개새끼', '개새끼야', '지랄하네', '존나 웃기네', 'ㅅㅂ', 'ㅆㅂ', 'ㅂㅅ', 'ㅄ', 'ㅈㄹ', 'ㅅㅣ발', 'ㅅㅣㅂㅏㄹ', 'ㅅ발', '시ㅂ', 'ㅅ ㅂ', '시.발', '시 발', '시_발', '시1발', '시~발', '씨   발', '시​발', '병 신', '병.신', '시ㅂ놈'])
      blocked(t);
  });
  it('lets harmless Korean through', () => {
    for (const t of ['시발점', '시발역에서 만나요', '병신년', '시바견', '보지 마세요', '자지 않아요', '새끼 고양이', '새끼손가락', '개발자', '출시 발표', '멋진 작품이에요', '레고 성 모형', '불이 꺼져 있어요', '위기가 닥쳐 왔어요', '5개년 계획', '안녕하세요', '좋은 하루', '씨앗', '발표 자료', 'ㅋㅋㅋ', 'ㅎㅎ', 'ㅇㅇ', 'ㄱㅅ', 'ㄱㄱ', 'ㅇㄷ', 'ㅅㄱ'])
      clean(t);
  });
});

describe('content filter · 日本語', () => {
  it('blocks common profanity in hiragana, katakana, half-width and spaced forms', () => {
    for (const t of ['死ね', 'しね', 'シネ', 'ｼﾈ', 'し ね', 'し.ね', 'し_ね', '氏ね', 'クソ', 'くそ', 'クッソ', '糞野郎', 'お前なんて死ねよ', 'ちんぽ', 'チンポ', 'ﾁﾝﾎﾟ', 'ち ん ぽ', 'まんこ', 'セックス', 'せっくす', 'レイプ', 'ﾚｲﾌﾟ', 'ぶっ殺す', '殺すぞ', 'ビッチ', 'キチガイ', 'きちがい', 'し​ね'])
      blocked(t);
  });
  it('lets harmless Japanese through', () => {
    for (const t of ['シネマ', 'ありがとう', 'すごい作品ですね', 'かっこいいお城', 'レゴで作りました', '服装', 'ふくそう', 'こんにちは', '楽しい', '作品を見てください', 'ブロック', '今日は晴れ', 'ばか', 'おはよう'])
      clean(t);
  });
});

describe('content filter · mixed text', () => {
  it('finds a bad word anywhere in a long mixed-language text', () => {
    const long = `${'A very nice build, thank you for sharing. '.repeat(100)}${'좋은 작품이에요. '.repeat(20)}ㅅㅂ ${'いい作品ですね。'.repeat(20)}`;
    blocked(long);
    clean(long.replace('ㅅㅂ', 'ㅋㅋ'));
  });
  it('treats punctuation and emoji around a clean sentence as clean', () => {
    clean('Love it!!! 😍😍 (v2) — #technic #moc ... 100% great');
  });
});

describe('content filter · names (stricter)', () => {
  it('also rejects a bad word glued into a name or split by camel case', () => {
    for (const t of ['BigAss', `x${fk}x`, `${sh}head`, `lefa_${fk}_fan`, `The${bt}`, `xX_${as}_Xx`, `${pn}king`, `s.h.i.t`, 'ㅅㅣ발러', '씨발놈', 'クソ野郎', `SH1T`]) blocked(t, true);
  });
  it('keeps real names and allowlisted words working', () => {
    for (const t of ['Dickens', 'Scunthorpe Bricks', 'Bassist99', 'classic_builder', 'Assistant Tom', 'Jessica', 'Hancock', 'Cassandra', 'Mia Lee', '민수', '김철수', '田中さん', 'lego_fan_42', 'Technic Lover', 'Shiitake', 'Therapist']) clean(t, true);
  });
});

describe('content filter · helpers', () => {
  it('contentError and nameError return the user-facing sentence', () => {
    expect(contentError('hello', 'a nice brick')).toBeNull();
    expect(contentError('hello', sh)).toBe(INAPPROPRIATE);
    expect(contentError(null, undefined, '')).toBeNull();
    expect(nameError('Tom')).toBeNull();
    expect(nameError(`x${fk}x`)).toBe(INAPPROPRIATE);
    expect(INAPPROPRIATE).toBe('Please don’t use inappropriate words here.');
  });
  it('assertClean throws a ContentError', () => {
    expect(() => assertClean('fine', 'also fine')).not.toThrow();
    expect(() => assertClean(sh)).toThrow(ContentError);
  });
  it('changed() returns null for an unchanged field so old text still saves', () => {
    expect(changed('same', 'same')).toBeNull();
    expect(changed('new', 'old')).toBe('new');
    expect(contentError(changed(sh, sh))).toBeNull();
  });
});

describe('content filter · word lists', () => {
  const clip = (w: string) => w.replace(/\*+$/, '').trim();
  it('are plain, de-duplicated and small enough to maintain', () => {
    for (const k of ['en', 'ko', 'ja'] as const) {
      expect(WORDS[k].length, `${k} size`).toBeGreaterThan(10);
      expect(WORDS[k].length, `${k} size`).toBeLessThanOrEqual(400);
      expect(new Set(WORDS[k]).size, `${k} duplicates`).toBe(WORDS[k].length);
      for (const w of WORDS[k]) expect(w.trim() === w && w.length > 0, `${k}: ${JSON.stringify(w)}`).toBe(true);
    }
  });
  it('every listed word is itself caught (so a typo in the list shows up here)', () => {
    for (const k of ['en', 'ko', 'ja'] as const) {
      const miss = WORDS[k].filter((w) => checkText(clip(w)).ok);
      expect(miss.length, `${k}: ${miss.length} listed word(s) are not caught — see the list`).toBe(0);
    }
  });
  it('allowlisted words are not blocked by themselves', () => {
    for (const k of ['en', 'ko', 'ja'] as const) for (const a of ALLOW[k]) expect(checkText(a).ok, `${k}: ${a}`).toBe(true);
  });
});
