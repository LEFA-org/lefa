// 영상 프리셋 3종 (시안 7-10 ~ 7-13): 전시 상영 · 이야기 · 제작 다큐. 3D 없이 작품 사진으로 만든다.
// 결과는 여느 템플릿과 같은 ProjectSnapshot — 미리보기 · 내보내기가 같은 evaluate()를 쓰고, 편집기에서 그대로 고칠 수 있다.
// 장면 id = film-<조각>, 글자 클립 id = film-<조각>-<자리>. 화면의 고치기(이름 · 자막 · 날짜 · 켜고 끄기)는 그 id를 고친다. 순수 (서버 전용 import 금지)
import { FILM_CONFIG, type FilmSlug } from '../media-film-config';
import { MEDIA_CONFIG, type MediaAspect } from '../media-config';
import { createClip, createScene, createTrack, EMPTY_WORK } from './ops';
import { CREDIT_SIZE, ENV } from './photo-templates';
import { isDateOrdered } from './photo-sequence';
import { wrappedLineCount } from './text-measure';
import { DEFAULT_FPS, SCENE_SCHEMA_VERSION, secondsToFrames, sortedScenes, type AssetRef, type Box, type Clip, type ProjectSnapshot, type Scene, type Track } from './schema';
import { safeZoneRect } from './text';
import { lineHeightFrac } from './text-edit';
import { SLOT_STYLE } from './title-slot';
import type { FilmState } from './film-state';

export type FilmFocus = { x: number; y: number; zoom: number };
export type FilmShot = { asset: string | null; focus?: FilmFocus | null };
export type FilmInput = {
  aspect?: MediaAspect; fps?: number; locale?: FilmState['locale'];
  title?: string | null; creator?: string | null; year?: number | null;
  /** 작품 전체 사진 (첫 장이 전경) */
  photos: string[];
  /** 전시 상영의 디테일 · 이야기의 장면 (전시 구성에서 — 없으면 남은 사진) */
  scenes?: (FilmShot & { heading?: string; line?: string })[];
  /** 작가의 말 (이야기의 의도) */
  intent?: string;
  /** 제작 다큐의 기록 (일지 순서 그대로) */
  records?: { label: string; asset: string | null; date: string | null; caption: string }[];
  /** 영상에 들어가는 고정 문구 (화면 언어로) */
  words?: { byline?: string; why?: string };
};

export const FILM_TRACKS = { title: 'film-text-title', sub: 'film-text-sub', caption: 'film-text-caption', kicker: 'film-text-kicker', date: 'film-text-date', creator: 'film-text-creator', link: 'film-text-link', mark: 'film-mark' } as const;
type Slot = 'title' | 'sub' | 'caption' | 'kicker' | 'date' | 'creator' | 'link' | 'quote';
const INK = '#ffffff';
const SHADOW = { color: '#000000', blur: 24, dx: 0, dy: 2 };

/** 화면비에 따라 고정인 자리: 날짜(왼쪽 위) · 워터마크(오른쪽 아래). 나머지 글자는 fitBoxes가 글 길이에 맞춰 잡는다 */
export function filmBoxes(aspect: MediaAspect): { date: Box; mark: Box } {
  const z = safeZoneRect(aspect); const [W, H] = MEDIA_CONFIG.image.size[aspect]; const k = Math.min(W, H) / 1080;
  const mw = (FILM_CONFIG.markPx * k) / W, mh = (FILM_CONFIG.markPx * k) / H;
  return {
    date: { x: z.x, y: z.y, w: Math.min(z.w, 0.6), h: lineHeightFrac(aspect, CREDIT_SIZE) },
    mark: { x: z.x + z.w - mw, y: z.y + z.h - mh, w: mw, h: mh },
  };
}

/** 2026-08-02 → "2026. 8. 2." (ko) · "2026/8/2" (ja) · "Aug 2, 2026" */
export function filmDate(day: string, locale: FilmState['locale'] = 'en'): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  if (locale === 'ko') return `${y}. ${m}. ${d}.`;
  if (locale === 'ja') return `${y}/${m}/${d}`;
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${d}, ${y}`;
}

/** 아래에서 위로 쌓는 차례와 자리마다 가장 많은 줄 수 */
const STACK = ['link', 'sub', 'creator', 'caption', 'title', 'kicker'];
const MAX_LINES: Record<string, number> = { link: 1, sub: 1, creator: 1, caption: 3, title: 3, kicker: 1, quote: 7 };
const slotOf = (id: string) => id.slice(id.lastIndexOf('-') + 1);

/** 장면마다 글 길이에 맞춰 자리를 잡는다 (자리 높이 = 줄 수 — 그리는 쪽이 넘는 줄을 자른다). only = 그 장면만. 오른쪽 아래 워터마크 자리는 비운다 */
function fitBoxes(s: ProjectSnapshot, only?: string): ProjectSnapshot {
  const z = safeZoneRect(s.aspect); const [W, H] = MEDIA_CONFIG.image.size[s.aspect]; const k = Math.min(W, H) / 1080;
  const w = z.w - (FILM_CONFIG.markPx * k * 1.25) / W;
  const boxes = new Map<string, Box>();
  const all = s.tracks.flatMap((t) => t.clips).filter((c) => c.text && c.textStyle);
  for (const sc of s.scenes) {
    if (only && sc.id !== only) continue;
    const mine = all.filter((c) => c.id === `${sc.id}-${slotOf(c.id)}`);
    const height = (c: Clip) => {
      const text = c.text!.binding === 'custom' ? c.text!.content : textOf(s, c);
      const lines = text.trim() ? wrappedLineCount(text.trim(), w * W, c.textStyle!.size * k, c.textStyle!.weight) : 1;
      return Math.min(MAX_LINES[slotOf(c.id)] ?? 1, Math.max(1, lines)) * lineHeightFrac(s.aspect, c.textStyle!.size);
    };
    const quote = mine.find((c) => slotOf(c.id) === 'quote');
    if (quote) {
      const h = height(quote); const y = z.y + Math.max(0, (z.h - h) / 2);
      boxes.set(quote.id, { x: z.x, y, w: z.w, h });
      const kicker = mine.find((c) => slotOf(c.id) === 'kicker');
      if (kicker) { const kh = height(kicker); boxes.set(kicker.id, { x: z.x, y: Math.max(z.y, y - kh * 1.5), w: z.w, h: kh }); }
      continue;
    }
    let bottom = z.y + z.h;
    for (const c of mine.filter((x) => STACK.includes(slotOf(x.id))).sort((a, b) => STACK.indexOf(slotOf(a.id)) - STACK.indexOf(slotOf(b.id)))) {
      const h = height(c); bottom -= h;
      boxes.set(c.id, { x: z.x, y: Math.max(0, bottom), w, h });
    }
  }
  return { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (boxes.has(c.id) ? { ...c, box: boxes.get(c.id)!, boxes: undefined } : c)) })) };
}

type Part = { key: string; name: string; seconds: number; shot: FilmShot; fit: 'fill' | 'fit'; motion: Scene['mediaMotion']; texts: { slot: Slot; binding?: 'title' | 'creator' | 'work-link'; content?: string }[] };
const SIZE: Record<Slot, { size: number; weight: 500 | 700 }> = { title: { size: SLOT_STYLE.title.size, weight: 700 }, sub: { size: SLOT_STYLE.sub.size, weight: 500 }, creator: { size: SLOT_STYLE.sub.size, weight: 500 },
  caption: { size: SLOT_STYLE.sub.size, weight: 500 }, kicker: { size: CREDIT_SIZE, weight: 500 }, date: { size: CREDIT_SIZE, weight: 700 }, link: { size: CREDIT_SIZE, weight: 500 }, quote: { size: SLOT_STYLE.title.size * 0.75, weight: 700 } };
const TRACK_OF: Record<Slot, { id: string; name: string; z: number }> = {
  title: { id: FILM_TRACKS.title, name: 'Title', z: 10 }, quote: { id: FILM_TRACKS.title, name: 'Title', z: 10 }, sub: { id: FILM_TRACKS.sub, name: 'Second line', z: 11 },
  caption: { id: FILM_TRACKS.caption, name: 'Captions', z: 12 }, kicker: { id: FILM_TRACKS.kicker, name: 'Small line', z: 13 }, date: { id: FILM_TRACKS.date, name: 'Date', z: 14 },
  creator: { id: FILM_TRACKS.creator, name: 'Creator name', z: 15 }, link: { id: FILM_TRACKS.link, name: 'Short address', z: 16 },
};
const zoomIn = (from: number, to: number): Scene['mediaMotion'] => ({ zoomFrom: from, zoomTo: to, easing: 'ease-in-out' });
/** 디테일: 그 점을 가까이 보며 옆으로 흐른다 */
const pan = (f: FilmFocus | null | undefined, i: number): Scene['mediaMotion'] => {
  const p = f ?? { x: i % 2 ? 0.68 : 0.32, y: 0.5, zoom: 1.8 };
  const z = Math.max(1.2, Math.min(3, p.zoom));
  return { zoomFrom: z, zoomTo: z, easing: 'ease-in-out', focus: { from: { x: Math.max(0, p.x - 0.07), y: p.y }, to: { x: Math.min(1, p.x + 0.07), y: p.y } } };
};

function partsOf(slug: FilmSlug, o: FilmInput, aspect: MediaAspect): Part[] {
  const hero = o.photos[0] ?? null; const title = o.title?.trim() || ''; const creator = o.creator?.trim() || '';
  const whole: 'fill' | 'fit' = aspect === '16:9' ? 'fill' : 'fit';
  const shot = (i: number): FilmShot => o.scenes?.[i] ?? { asset: o.photos[(i + 1) % Math.max(1, o.photos.length)] ?? hero };
  if (slug === 'exhibition-film') {
    const C = FILM_CONFIG.exhibition; const heroLine = [creator, o.year].filter(Boolean).join(' · ');
    return [
      { key: 'hero', name: 'Whole work', seconds: C.hero, shot: { asset: hero }, fit: whole, motion: zoomIn(1, 1.12), texts: [{ slot: 'title', binding: 'title' }, { slot: 'creator', content: heroLine }] },
      ...Array.from({ length: C.details }, (_, i): Part => ({ key: `detail-${i + 1}`, name: 'Detail', seconds: C.detail, shot: shot(i), fit: 'fill', motion: pan(shot(i).focus, i), texts: [{ slot: 'caption', content: o.scenes?.[i]?.heading ?? '' }] })),
      { key: 'end', name: 'Creator name', seconds: C.end, shot: { asset: null }, fit: 'fit', motion: null, texts: [{ slot: 'kicker', binding: 'title' }, { slot: 'title', binding: 'creator' }, { slot: 'link', binding: 'work-link' }] },
      // 반복: 첫 장면의 첫 화면과 같은 모습으로 돌아온다
      { key: 'back', name: 'Back to the start', seconds: C.back, shot: { asset: hero }, fit: whole, motion: null, texts: [{ slot: 'title', binding: 'title' }, { slot: 'creator', content: heroLine }] },
    ];
  }
  if (slug === 'story-cinematic') {
    const C = FILM_CONFIG.story; const main = o.scenes?.[0];
    return [
      { key: 'intro', name: 'Introduction', seconds: C.intro, shot: { asset: hero }, fit: 'fit', motion: zoomIn(1, 1.06), texts: [{ slot: 'kicker', content: o.words?.byline ?? '' }, { slot: 'title', binding: 'title' }] },
      { key: 'scene', name: 'Scene', seconds: C.scene, shot: shot(0), fit: 'fill', motion: pan(main?.focus, 0), texts: [{ slot: 'title', content: main?.heading ?? '' }, { slot: 'caption', content: main?.line ?? '' }] },
      { key: 'intent', name: 'Intent', seconds: C.intent, shot: { asset: null }, fit: 'fit', motion: null, texts: [{ slot: 'kicker', content: o.words?.why ?? '' }, { slot: 'quote', content: o.intent ?? '' }] },
      { key: 'outro', name: 'Ending', seconds: C.outro, shot: { asset: hero }, fit: 'fit', motion: zoomIn(1.06, 1), texts: [{ slot: 'title', binding: 'creator' }, { slot: 'link', binding: 'work-link' }] },
    ];
  }
  const C = FILM_CONFIG.documentary;
  const records = (o.records ?? []).slice(0, C.entries); const sign = [title, creator].filter(Boolean).join(' · ');
  return records.map((r, i): Part => ({ key: `entry-${i + 1}`, name: r.label || 'Record', seconds: C.entry, shot: { asset: r.asset }, fit: 'fill', motion: zoomIn(1, 1.1),
    texts: [{ slot: 'date', content: r.date ? filmDate(r.date, o.locale) : '' }, { slot: 'title', content: r.caption },
      ...(i === records.length - 1 && creator ? [{ slot: 'creator' as const, content: sign }] : [])] }));
}

/** 프리셋 → 편집할 수 있는 스냅샷 */
export function buildFilm(slug: FilmSlug, o: FilmInput): ProjectSnapshot {
  const conf = slug === 'exhibition-film' ? FILM_CONFIG.exhibition : slug === 'story-cinematic' ? FILM_CONFIG.story : FILM_CONFIG.documentary;
  const aspect = o.aspect ?? conf.aspect; const fps = o.fps ?? DEFAULT_FPS; const boxes = filmBoxes(aspect);
  const parts = partsOf(slug, o, aspect);
  if (!parts.length) parts.push({ key: 'entry-1', name: 'Record', seconds: FILM_CONFIG.documentary.entry, shot: { asset: o.photos[0] ?? null }, fit: 'fill', motion: null, texts: [] });
  const assets: AssetRef[] = [...new Set(parts.map((p) => p.shot.asset).concat(o.photos).filter((a): a is string => !!a))].map((id) => ({ id, kind: 'image' }));
  const clips = new Map<string, { track: (typeof TRACK_OF)[Slot]; list: Clip[] }>();
  const scenes: Scene[] = []; let at = 0;
  const cross = secondsToFrames(FILM_CONFIG.dissolveS, fps);
  parts.forEach((p, i) => {
    const dur = secondsToFrames(p.seconds, fps);
    scenes.push(createScene({ id: `film-${p.key}`, name: p.name, order: i, startFrame: at, durationFrames: dur, kind: 'media', assetRefs: p.shot.asset ? [p.shot.asset] : [], environment: ENV('studio_dark'),
      cameraTrack: { preset: null, options: createScene({ id: 'x', durationFrames: 1 }).cameraTrack.options, keyframes: [] }, mediaMotion: p.motion, mediaClip: { fit: p.fit, inFrame: 0, outFrame: null, end: 'hold', muted: true },
      transition: i ? { type: 'cross-dissolve', durationFrames: cross } : { type: 'cut', durationFrames: 0 } }));
    for (const tx of p.texts) {
      if (!tx.binding && !tx.content?.trim() && tx.slot === 'link') continue;
      // 작가 이름이 든 줄은 모두 한 줄(track)에 — "작가명 표시"를 끄면 함께 숨는다
      const named = tx.binding === 'creator' || (!!o.creator?.trim() && !!tx.content?.includes(o.creator.trim()));
      const tr = named ? TRACK_OF.creator : TRACK_OF[tx.slot]; const s = SIZE[tx.slot];
      const entry = clips.get(tr.id) ?? { track: tr, list: [] as Clip[] }; clips.set(tr.id, entry);
      entry.list.push(createClip({ id: `film-${p.key}-${tx.slot}`, type: 'text', startFrame: at, durationFrames: dur, fadeInFrames: i ? Math.min(cross, Math.floor(dur / 3)) : 0, box: tx.slot === 'date' ? boxes.date : safeZoneRect(aspect),
        text: { binding: tx.binding ?? 'custom', content: tx.binding ? '' : tx.content ?? '' },
        textStyle: { size: slug === 'build-documentary' && tx.slot === 'title' ? FILM_CONFIG.documentaryCaptionPx : s.size, weight: s.weight, color: INK, align: 'left', shadow: SHADOW, ...(tx.slot === 'date' ? { background: { color: '#000000', opacity: 0.55, corners: 'round' as const } } : {}) } }));
    }
    at += dur;
  });
  const tracks: Track[] = [...clips.values()].map((e) => createTrack({ id: e.track.id, type: 'text', name: e.track.name, zIndex: e.track.z, clips: e.list }));
  tracks.push(createTrack({ id: FILM_TRACKS.mark, type: 'overlay', name: 'Lefa watermark', zIndex: 45, clips: [createClip({ id: 'film-mark-1', type: 'overlay', startFrame: 0, durationFrames: at, box: boxes.mark, shape: 'lefa-mark', opacity: 0.7,
    textStyle: { size: CREDIT_SIZE, weight: 700, color: INK, align: 'center' } })] }));
  const film: FilmState = { locale: o.locale ?? 'en', ...(slug === 'build-documentary' ? { dates: Object.fromEntries((o.records ?? []).slice(0, FILM_CONFIG.documentary.entries).map((r, i) => [`entry-${i + 1}`, { source: r.date, value: r.date }])) } : {}) };
  return fitBoxes({ schemaVersion: SCENE_SCHEMA_VERSION, aspect, fps, durationFrames: at, work: { ...EMPTY_WORK, title: o.title?.trim() || null, creator: o.creator?.trim() || null }, assets, scenes, tracks, templateSlug: slug, film });
}

// ── 읽기 · 고치기 (결과 화면) ──
export type FilmField = { slot: string; clipId: string; value: string };
export type FilmPart = { key: string; name: string; startS: number; endS: number; frame: number; asset: string | null; fields: FilmField[]; caption: string };
const textOf = (s: ProjectSnapshot, c: Clip): string => (c.text?.binding === 'title' ? s.work.title ?? '' : c.text?.binding === 'creator' ? s.work.creator ?? '' : c.text?.binding === 'work-link' ? '' : c.text?.content ?? '');
const clipsOf = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips.map((c) => ({ t, c })));

/** 조각(장면) 목록. 반복의 이음 장면은 마지막 조각에 합친다 */
export function filmParts(s: ProjectSnapshot): FilmPart[] {
  const all = clipsOf(s);
  const out: FilmPart[] = sortedScenes(s.scenes).map((sc) => {
    const key = sc.id.replace(/^film-/, '');
    const fields = all.filter(({ c }) => c.text && c.id.startsWith(`${sc.id}-`) && c.text.binding !== 'work-link').map(({ c }) => ({ slot: c.id.slice(sc.id.length + 1), clipId: c.id, value: textOf(s, c) }));
    // 대표 장면의 그림은 글자가 다 나온 때
    return { key, name: sc.name, startS: Math.round(sc.startFrame / s.fps), endS: Math.round((sc.startFrame + sc.durationFrames) / s.fps), frame: sc.startFrame + Math.floor(sc.durationFrames * 0.6), asset: sc.assetRefs[0] ?? null, fields,
      caption: fields.filter((f) => f.slot !== 'date' && f.slot !== 'creator').map((f) => f.value.trim()).filter(Boolean).join(' / ') };
  });
  const back = out.findIndex((p) => p.key === 'back');
  if (back > 0) { out[back - 1]!.endS = out[back]!.endS; out.splice(back, 1); }
  return out;
}
export const unconfirmedParts = (s: ProjectSnapshot): string[] => (s.templateSlug !== 'story-cinematic' ? [] : filmParts(s).filter((p) => s.film?.confirmed?.[p.key] !== p.caption).map((p) => p.key));
export function confirmPart(s: ProjectSnapshot, key: string, on: boolean): ProjectSnapshot {
  const part = filmParts(s).find((p) => p.key === key); if (!part) return s;
  const confirmed = { ...(s.film?.confirmed ?? {}) };
  if (on) confirmed[key] = part.caption; else delete confirmed[key];
  return { ...s, film: { ...s.film, confirmed } };
}

const mapClips = (s: ProjectSnapshot, f: (c: Clip, t: Track) => Clip): ProjectSnapshot => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => f(c, t)) })) });
/** 자막 한 줄 고치기: 작품 이름 · 만든 이에 묶인 줄도 그 줄만 따로 쓴다 */
export const setFilmText = (s: ProjectSnapshot, clipId: string, value: string): ProjectSnapshot =>
  fitBoxes(mapClips(s, (c) => (c.id === clipId && c.text ? { ...c, text: { binding: 'custom', content: value } } : c)), clipId.slice(0, clipId.lastIndexOf('-')));
/** 작품명 · 작가명 (전시 상영): 묶인 글자는 저절로 따라오고, 첫 장면의 "작가 · 연도" 줄은 여기서 다시 쓴다 */
export function setFilmNames(s: ProjectSnapshot, title: string, creator: string): ProjectSnapshot {
  const was = s.work.creator ?? '';
  const next = mapClips(s, (c) => (/^film-(hero|back)-creator$/.test(c.id) && c.text?.binding === 'custom'
    ? { ...c, text: { ...c.text, content: was && c.text.content.startsWith(was) ? `${creator}${c.text.content.slice(was.length)}`.replace(/^ · /, '') : [creator, c.text.content].filter(Boolean).join(' · ') } } : c));
  return fitBoxes({ ...next, work: { ...next.work, title: title || null, creator: creator || null } });
}

export type FilmToggle = 'sound' | 'loop' | 'captions' | 'creator' | 'mark';
const trackShown = (s: ProjectSnapshot, id: string) => s.tracks.some((t) => t.id === id && !t.hidden);
/** 켜짐 상태. sound = "소리 없음"이 켜져 있다 */
export function filmToggles(s: ProjectSnapshot): Record<FilmToggle, boolean> {
  return {
    sound: s.tracks.filter((t) => t.type === 'audio').every((t) => t.hidden || t.clips.every((c) => c.muted)),
    loop: !!s.scenes.find((x) => x.id === 'film-back')?.assetRefs.length,
    captions: trackShown(s, FILM_TRACKS.caption), creator: trackShown(s, FILM_TRACKS.creator), mark: trackShown(s, FILM_TRACKS.mark),
  };
}
export function setFilmToggle(s: ProjectSnapshot, which: FilmToggle, on: boolean): ProjectSnapshot {
  if (which === 'sound') return { ...s, tracks: s.tracks.map((t) => (t.type === 'audio' ? { ...t, clips: t.clips.map((c) => ({ ...c, muted: on })) } : t)) };
  if (which === 'loop') {
    // 길이는 그대로: 켜면 마지막 1초가 첫 화면, 끄면 작가 이름 화면이 이어진다
    const hero = s.scenes.find((x) => x.id === 'film-hero')?.assetRefs ?? [];
    const next = { ...s, scenes: s.scenes.map((x) => (x.id === 'film-back' ? { ...x, assetRefs: on ? hero : [] } : x)) };
    return mapClips(next, (c) => (c.id.startsWith('film-back-') ? { ...c, opacity: on ? 1 : 0 } : c));
  }
  const id = FILM_TRACKS[which === 'captions' ? 'caption' : which];
  return { ...s, tracks: s.tracks.map((t) => (t.id === id ? { ...t, hidden: !on } : t)) };
}

/** 화면 비율: 글자 · 워터마크 자리와 전체 사진의 놓는 법을 새 비율로 */
export function setFilmAspect(s: ProjectSnapshot, aspect: MediaAspect): ProjectSnapshot {
  const boxes = filmBoxes(aspect);
  const next = mapClips(s, (c) => {
    const slot = c.id === 'film-mark-1' ? 'mark' : /-date$/.test(c.id) ? 'date' : null;
    return slot ? { ...c, box: boxes[slot], boxes: undefined } : c;
  });
  const fit = aspect === '16:9' ? 'fill' as const : 'fit' as const;
  return fitBoxes({ ...next, aspect, scenes: next.scenes.map((x) => (s.templateSlug === 'exhibition-film' && (x.id === 'film-hero' || x.id === 'film-back') && x.mediaClip ? { ...x, mediaClip: { ...x.mediaClip, fit } } : x)) });
}

/** 영상 속 날짜만 고친다 (일지는 그대로). 순서는 바꾸지 않는다 */
export function setFilmDate(s: ProjectSnapshot, key: string, value: string | null): ProjectSnapshot {
  const d = s.film?.dates?.[key]; if (!d || (value !== null && !/^\d{4}-\d{2}-\d{2}$/.test(value))) return s;
  const next = mapClips(s, (c) => (c.id === `film-${key}-date` && c.text ? { ...c, text: { binding: 'custom', content: value ? filmDate(value, s.film?.locale) : '' } } : c));
  return { ...next, film: { ...s.film, dates: { ...s.film!.dates, [key]: { ...d, value } } } };
}
export const resetFilmDates = (s: ProjectSnapshot): ProjectSnapshot => Object.entries(s.film?.dates ?? {}).reduce((x, [key, d]) => setFilmDate(x, key, d.source), s);
/** 보이는 순서대로의 날짜가 날짜순인지 (아니면 안내만) */
export function filmDatesOrdered(s: ProjectSnapshot): boolean {
  const days = filmParts(s).map((p) => s.film?.dates?.[p.key]?.value).filter((v): v is string => !!v);
  return days.length < 2 || isDateOrdered(days);
}
