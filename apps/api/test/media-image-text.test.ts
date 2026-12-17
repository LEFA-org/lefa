// 이미지 모드 글자 패널 (D25, 순수 · DB 없음): 캔버스와 Layers 목록이 쓰는 선택 하나 · 글꼴 · 글자 색 · 스타일 조각 · 미리보기와 내보내기가 읽는 칸
import { describe, expect, it } from 'vitest';
import {
  STILL_FRAME, brandColours, canvasFont, drawWeight, evaluate, fontOf, fontStack, parseHexColour, pickedTextId, presetColour, resizePatch, restylePatch, scriptsLabel, selectedTextClip, shownHex,
  stillNormalize, stillSnapshot, textPick, updateClip, validateSnapshot, withColour, withFont, type OpResult, type PickSelection, type ProjectSnapshot, type TextStyle,
} from '../src/lib/media-scene';
import { setShown } from '../src/lib/media-quick';
import { DEFAULT_FONT_ID, IMAGE_TEXT_PANEL, TEXT_FONTS } from '../src/lib/media-text-style-config';
import { TEXT_EDIT_CONFIG } from '../src/lib/media-editor-text-config';
import { contrastRatio } from '../src/lib/media-scene/quality';

const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const base = (): ProjectSnapshot => stillNormalize(take(setShown(take(setShown(stillSnapshot({ aspect: '4:5', photoAssetId: 'p1', title: 'Red Castle', creator: 'Ada' }), 'title', true)), 'creator', true)));
const clips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => ({ c, t })));

describe('선택 하나 (캔버스 ↔ Layers 목록)', () => {
  it('캔버스에서 글자를 누르면 그 클립과 줄이 편집기의 고른 것이 되고, 풀면 첫 장면(이미지 전체)이다', () => {
    const s = base(); const first = clips(s)[0]!;
    const sel = textPick(s, first.c.id);
    expect(sel).toEqual({ kind: 'clip', id: first.c.id, trackId: first.t.id });
    expect(textPick(s, null)).toEqual({ kind: 'scene', id: s.scenes[0]!.id });
    // 없는 글자를 가리키면 이미지 전체로 (캔버스에 남은 글자 id가 이미 지워졌을 때)
    expect(textPick(s, 'gone')).toEqual({ kind: 'scene', id: s.scenes[0]!.id });
  });
  it('Layers 목록에서 고른 것(같은 모양)도 캔버스가 읽는 고른 글자와 오른쪽 칸이 읽는 클립이 같다', () => {
    const s = base(); const [a, b] = clips(s);
    const fromLayers: PickSelection = { kind: 'clip', id: b!.c.id, trackId: b!.t.id };
    expect(pickedTextId(s, fromLayers)).toBe(b!.c.id);
    expect(selectedTextClip(s, fromLayers)?.clip.id).toBe(b!.c.id);
    expect(selectedTextClip(s, textPick(s, a!.c.id))?.clip.id).toBe(a!.c.id);
    // 캔버스에서 고른 것을 Layers가 읽어도 같다 (Layers는 sel.kind === 'clip' && sel.id === c.id)
    const sel = textPick(s, a!.c.id); expect(sel?.kind === 'clip' && sel.id === a!.c.id).toBe(true);
  });
  it('글자가 아닌 것(사진 장면 · 로고)이나 사라진 글자를 고르면 글자 패널이 열리지 않는다 — 오른쪽 칸은 지금 그대로', () => {
    const s = base(); const first = clips(s)[0]!;
    expect(selectedTextClip(s, null)).toBeNull();
    expect(selectedTextClip(s, { kind: 'scene', id: s.scenes[0]!.id })).toBeNull();
    expect(pickedTextId(s, { kind: 'scene', id: s.scenes[0]!.id })).toBeNull();
    expect(selectedTextClip(s, { kind: 'clip', id: 'gone', trackId: first.t.id })).toBeNull();
    // 글자를 지우면 (Words 스위치를 끄면) 고른 것이 가리키던 클립이 없어 패널이 닫힌다
    const off = take(setShown(s, 'title', false));
    expect(selectedTextClip(off, { kind: 'clip', id: first.c.id, trackId: first.t.id })).toBeNull();
    // 글자 줄이 아닌 줄(로고가 얹힌 overlay 줄)의 클립은 글자가 아니다
    const fake: ProjectSnapshot = { ...s, tracks: [...s.tracks, { id: 'ov', type: 'overlay', name: 'Logo', zIndex: 5, locked: false, hidden: false, clips: [{ ...first.c, id: 'logo1', text: null, textStyle: null }] }] };
    expect(selectedTextClip(fake, { kind: 'clip', id: 'logo1', trackId: 'ov' })).toBeNull();
  });
});

describe('글꼴', () => {
  const st: TextStyle = { size: 72, weight: 700, color: '#ffffff', align: 'left' };
  it('기본 글꼴로 돌아가면 family를 비우고, 다른 글꼴이면 그 id를 둔다 (영상 Fine-tune과 같은 규칙)', () => {
    const serif = withFont(st, 'noto-serif');
    expect(serif.family).toBe('noto-serif');
    expect(serif).toMatchObject({ size: 72, weight: 700, color: '#ffffff' });
    const back = withFont(serif, DEFAULT_FONT_ID);
    expect('family' in back).toBe(false);
    expect(fontOf(back).id).toBe(DEFAULT_FONT_ID);
  });
  it('글꼴 목록은 기본 외 추가 글꼴 한도 안, 모두 OFL-1.1이고 덮는 글이 한 줄 이름 키로 나온다', () => {
    expect(TEXT_FONTS.map((f) => f.license.id)).toEqual(TEXT_FONTS.map(() => 'OFL-1.1'));
    expect(TEXT_FONTS.length - 1).toBeLessThanOrEqual(4);
    expect(TEXT_FONTS.map(scriptsLabel)).toEqual(['Korean · English', 'Korean · English · Japanese', 'Korean · English', 'Korean · English · Japanese', 'Korean · English']);
  });
  it('모르는 글꼴 id는 기본 글꼴로 읽고, 고른 글꼴은 미리보기 · 내보내기가 같이 읽는 fontStack · canvasFont에 앞에 온다', () => {
    expect(fontOf({ family: 'nope' }).id).toBe(DEFAULT_FONT_ID);
    const stack = fontStack('noto-serif');
    expect(stack.startsWith('"Noto Serif KR", "Noto Serif JP"')).toBe(true);
    expect(canvasFont({ family: 'noto-serif', weight: 700 }, 40)).toBe(`700 40px ${stack}`);
    // 글꼴에 없는 굵기는 가장 가까운 것으로 (Black Han Sans는 400뿐)
    expect(drawWeight({ family: 'black-han-sans', weight: 700 })).toBe(400);
    expect(IMAGE_TEXT_PANEL.fontSampleWeight).toBe(700);
  });
});

describe('글자 색', () => {
  it('색 번호 칸: #rrggbb(#는 없어도, 대 · 소문자)만 받고 소문자로 맞춘다. 덜 친 값 · 8자리 · 글자가 섞인 값은 거절', () => {
    expect(parseHexColour('#8BD17C')).toBe('#8bd17c');
    expect(parseHexColour('8bd17c')).toBe('#8bd17c');
    expect(parseHexColour('  #F2C94C ')).toBe('#f2c94c');
    for (const bad of ['', '#', '#8bd17', '#8bd17cc', '#8bd17g', 'red', '#fff']) expect(parseHexColour(bad), bad).toBeNull();
    expect(shownHex('#8bd17c')).toBe('#8BD17C');
  });
  it('견본 여섯 개와 직접 고른 색을 가른다 (대 · 소문자 무시)', () => {
    expect(TEXT_EDIT_CONFIG.colours).toHaveLength(6);
    expect(presetColour('#FFFFFF')?.name).toBe('White');
    expect(presetColour('#e5674f')?.name).toBe('Brick red');
    expect(presetColour('#8bd17c')).toBeNull();
  });
  it('색을 바꾸면 다른 칸은 그대로 두고 소문자 #rrggbb로 저장한다', () => {
    const st: TextStyle = { size: 72, weight: 700, color: '#ffffff', align: 'center', stroke: { width: 3, color: '#000000' } };
    expect(withColour(st, '#8BD17C')).toEqual({ ...st, color: '#8bd17c' });
  });
  it('브랜드 색 줄은 이 프로젝트에 적용한 브랜드가 먼저, 없으면 내 첫 프리셋, 둘 다 없으면 줄을 그리지 않는다 (최대 3개 · 중복 없음)', () => {
    const presets = [{ data: { colors: ['#D32F2F', '#FFD54F', '#1E3A8A', '#abcdef'] } }, { data: { colors: ['#000000'] } }];
    expect(brandColours({ brand: null }, presets)).toEqual(['#d32f2f', '#ffd54f', '#1e3a8a']);
    expect(brandColours({ brand: null }, [])).toEqual([]);
    const applied = { presetId: null, name: 'X', data: { colors: ['#112233', '#112233', '#445566'], font: 'wanted-sans', titleWeight: 700, bodyWeight: 500, align: 'left', handle: null, outro: null }, logoAssetId: null } as unknown as ProjectSnapshot['brand'];
    expect(brandColours({ brand: applied }, presets)).toEqual(['#112233', '#445566']);
  });
});

describe('스타일 적용 → 장면 → 미리보기 · 내보내기가 읽는 값', () => {
  it('update-clip 한 번으로 글꼴과 글자 색이 저장되고, 이미지 규칙(프레임 0 · 한 장면)은 그대로이며 검증을 통과한다', () => {
    const s = base(); const { c } = clips(s)[0]!;
    const style = c.textStyle!;
    const next = stillNormalize(take(updateClip(s, c.id, { textStyle: withColour(withFont(style, 'noto-serif'), '#8bd17c') })));
    const got = clips(next).find((x) => x.c.id === c.id)!.c;
    expect(got.textStyle).toMatchObject({ family: 'noto-serif', color: '#8bd17c', size: style.size });
    expect(validateSnapshot(next).ok).toBe(true);
    expect(next.scenes).toHaveLength(1);
    expect(got.startFrame).toBe(0);
    // 미리보기와 내보내기는 같은 evaluate()를 읽는다: 그 글자의 그릴 모양이 새 글꼴 · 새 색
    const o = evaluate(next, STILL_FRAME)!.overlays.find((x) => x.clipId === c.id)!;
    expect(o.textStyle).toMatchObject({ family: 'noto-serif', color: '#8bd17c' });
    expect(o.opacity).toBe(1);
    // 다른 글자는 그대로
    const other = clips(next).find((x) => x.c.id !== c.id)!.c;
    expect(other.textStyle).toEqual(clips(s).find((x) => x.c.id === other.id)!.c.textStyle);
  });
  it('글자 크기를 바꾸면 글자 상자 높이가 줄 수에 맞춰 같이 바뀐다 (영상 Fine-tune과 같은 함수)', () => {
    const s = base(); const { c } = clips(s)[0]!; const style = c.textStyle!;
    const p = resizePatch('4:5', c.box!, style, style.size * 2);
    expect(p.textStyle!.size).toBe(style.size * 2);
    expect(p.box!.h).toBeGreaterThan(c.box!.h);
    expect(p.box!.w).toBe(c.box!.w);
  });
  it('배경 상자를 새로 켜는 편집만 상자 높이를 손본다 (그 밖의 모양 편집은 글자 모양만)', () => {
    const s = base(); const { c } = clips(s)[0]!; const style = c.textStyle!;
    expect(Object.keys(restylePatch('4:5', c.box!, 'Red Castle', style, { ...style, color: '#161616' }))).toEqual(['textStyle']);
    const boxed = restylePatch('4:5', c.box!, 'Red Castle', style, { ...style, background: { color: '#ffffff', opacity: 0.94, corners: 'round' } });
    expect(boxed.textStyle?.background).toBeTruthy();
  });
});

describe('대비 판정은 영상 글자 패널의 것을 그대로 쓴다', () => {
  it('#161616 글자는 Studio dark 배경에서 1.1 : 1이라 안내가 뜨고, 흰색은 뜨지 않는다 (같은 contrastRatio)', () => {
    expect(contrastRatio('#161616', '#0c0c0e')!).toBeLessThan(1.2);
    expect(contrastRatio('#ffffff', '#0c0c0e')!).toBeGreaterThan(15);
  });
});
