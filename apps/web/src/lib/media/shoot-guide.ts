// "How to shoot" 안내의 내용 (실물 창작자 D19): 사진 템플릿 여섯 개마다 체크리스트 · 그림 · 표(Timelapse) 또는 샷 목록. 앱에 들어가는 정적 파일이다 — DB · 서버 저장 · 카메라 권한이 없다.
// 영어 문장이 번역 키다 (i18n/{ko,ja}/media-physical-howto.ts). 숫자는 문장의 {자리표시}로 비워 두고 값은 media-physical-howto-config (TBD)에서 채운다.
// 샷 목록의 한 줄은 "제목 — 설명" 한 키다 (번역도 같은 " — "로 나눈다 — splitShot)
import { HOWTO_CONFIG as H, keptHeightInSlotPct, keptWidthPct, photosForVideo, safeZonePct, slotCoveredPct, type Range } from '@api/lib/media-physical-howto-config';
import { PHOTO_TEMPLATE_SLUGS, type PhotoTemplateSlug } from '@api/lib/media-scene/photo-templates';

export type ShootSlug = PhotoTemplateSlug;
export const SHOOT_SLUGS: readonly ShootSlug[] = PHOTO_TEMPLATE_SLUGS;
export const isShootSlug = (v: unknown): v is ShootSlug => (SHOOT_SLUGS as readonly unknown[]).includes(v);

type Vars = Readonly<Record<string, string | number>>;
export type Line = { readonly key: string; readonly vars?: Vars };
export type Extra =
  | { kind: 'table'; title: Line; rows: readonly { left: Line; right: Line }[]; note: Line }
  | { kind: 'shots'; title: Line; rows: readonly Line[] };
export type ShootGuideEntry = {
  slug: ShootSlug;
  /** 그림 아래 한 줄 (그림의 대체 글이기도 하다) */
  caption: Line;
  /** 체크리스트 — 그림의 번호와 같은 번호 */
  tips: readonly Line[];
  extra: Extra;
};

const L = (key: string, vars?: Vars): Line => (vars ? { key, vars } : { key });
const R = ([from, to]: Range): Vars => ({ from, to });
/** 9:16 영상에 사진을 채웠을 때 사진 폭이 남는 %: 세로 사진 · 가로 4:3 · 가로 16:9 (앱의 coverRect로 잰다) */
const landscapeKept = (): Vars => ({ a: keptWidthPct(H.shapes.landscape[0]!), b: keptWidthPct(H.shapes.landscape[1]!) });
const widthKept = (): Vars => ({ p: keptWidthPct(H.shapes.portrait), ...landscapeKept() });
/** Technique Tutorial 안내가 말하는 두 비율: 사진 칸이 세로 사진을 가장 많이 자르는 곳 · 아래가 앱 단추에 들어가는 곳 */
const TUT = { crop: '4:5', reels: '9:16' } as const;
const bottomPct = (): Vars => ({ bottom: safeZonePct().bottom });

export const SHOOT_COMMON = {
  title: L('How to shoot'), checklist: L('Shoot this'), hint: L('These are tips, not rules. Any photo works.'),
  tip: L('Keep the phone still, use soft light, and leave space around the model.'),
  see: L('See how to shoot'), hide: L('Hide this tip'), button: L('Shooting tips'), done: L('Got it'),
} as const;

const SHOTS = L('Shot list');

export const SHOOT_GUIDE: Record<ShootSlug, ShootGuideEntry> = {
  'build-timelapse': {
    slug: 'build-timelapse',
    caption: L('Same spot every time. The finished model fits the orange box.'),
    tips: [
      L('Put your phone on a stand and leave it there between photos.'),
      L('Mark the spot with tape: under the stand’s feet and under the model’s base.'),
      L('Frame the finished model from the very first photo. Keep it in the upper middle and leave the bottom {bottom}% empty. In 9:16 videos, buttons and captions cover that part.', bottomPct()),
      L('Hold the phone upright. In a 9:16 video, a vertical photo keeps about {p}% of its width, but a landscape photo keeps only about {a}% (4:3) or {b}% (16:9).', widthKept()),
      L('Use soft, steady light and a plain background. Turn the flash off.'),
      L('Tap and hold on the model to lock focus and exposure.'),
      L('Take a photo each time you finish a part, or every {from}–{to} minutes.', R(H.timelapse.everyMin)),
      L('Aim for {from}–{to} photos. Keep your hands out of the shot.', R(H.timelapse.totalPhotos)),
    ],
    extra: {
      kind: 'table', title: L('How many photos'), note: L('At Medium speed. The numbers can change.'),
      rows: [
        { left: L('A {from}–{to} hour build', R(H.timelapse.table.longBuildHours)), right: L('Every {from}–{to} min', R(H.timelapse.table.longBuildEveryMin)) },
        { left: L('A build over days'), right: L('{from}–{to} per session', R(H.timelapse.table.perSession)) },
        ...H.timelapse.table.videoSeconds.map((s) => ({ left: L('{s} s video', { s }), right: L('About {n} photos', { n: photosForVideo(s) }) })),
      ],
    },
  },
  'before-after': {
    slug: 'before-after',
    caption: L('Same spot, same light. Only the model changes.'),
    tips: [
      L('Take Before and After from exactly the same spot. Use tape marks and the grid.'),
      L('Same light, same background, same distance. Only the model should change.'),
      L('Show the whole model in both photos, at the same size and in the same place. LEFA doesn’t line them up for you.'),
      L('Take the Before photo at the start. You can’t shoot it later.'),
      L('Keep the model in the upper middle of the frame and leave the bottom {bottom}% empty. 9:16 videos cover that part with buttons.', bottomPct()),
      L('Turn on your camera grid and put the base at the same place on the grid in both photos.'),
      L('Hold the phone upright. In a 9:16 video, a landscape photo keeps only about {a}% (4:3) or {b}% (16:9) of its width, and a vertical one about {p}%.', widthKept()),
    ],
    extra: {
      kind: 'shots', title: SHOTS,
      rows: [
        L('Before — The start: a base, a sketch or the original set.'),
        L('After — The finished model, from the same spot.'),
        L('Middle (optional) — One more photo lets it work as a timelapse too.'),
      ],
    },
  },
  'detail-reveal': {
    slug: 'detail-reveal',
    caption: L('LEFA zooms into one photo. Keep it sharp and leave space around.'),
    tips: [
      L('Take one sharp, well-lit photo of the whole model. LEFA zooms into this photo.'),
      L('Use your phone’s full resolution. Don’t use digital zoom or crop first.'),
      L('Tap the most detailed area before you shoot, so it is in focus.'),
      L('Zoom in to 100% and check the small parts: no blur, no glare.'),
      L('Pick {from}–{to} details: your hardest technique, a texture, a hidden feature.', R(H.detail.points)),
      L('Keep the model away from the edges, so every detail can be centered.'),
      L('Hold the phone upright. A landscape photo fills only about {a}% (4:3) or {b}% (16:9) of the width of a 9:16 video, and the rest is empty background.', landscapeKept()),
    ],
    extra: {
      kind: 'shots', title: SHOTS,
      rows: [
        L('Whole model — 3/4 view, about {pct}% of the height, space above.', { pct: H.detail.modelPct }),
        L('Your best detail — A face, a front or a cockpit.'),
        L('Texture or color — Plants, a brick pattern, something shiny.'),
        L('Hidden feature — Inside, the back, a moving part or lights.'),
      ],
    },
  },
  'final-brick': {
    slug: 'final-brick',
    caption: L('Hold the phone upright. The last brick lands near the middle.'),
    tips: [
      L('Film the last brick going on. Hold the phone upright and keep it still.'),
      L('Start the clip {from}–{to} seconds before the last piece. Keep going for {after} seconds after.', { ...R(H.finalBrick.beforeS), after: H.finalBrick.afterS }),
      L('Put the spot for the last piece in the upper middle of the screen, not at the bottom.'),
      L('A clip of {from}–{to} seconds works well. LEFA can speed it up, for example {slow}–{fast}×.', { ...R(H.finalBrick.clipS), slow: H.finalBrick.speedX[0], fast: H.finalBrick.speedX[1] }),
      L('Take {from}–{to} photos of the last steps from the same angle as your earlier photos.', R(H.finalBrick.lastPhotos)),
      L('End with one clean photo: three-quarter view, plain background, model centered.'),
      L('Leave the sound on if the click is nice. LEFA keeps it at normal speed only.'),
    ],
    extra: {
      kind: 'shots', title: SHOTS,
      rows: [
        L('Last photos — {from}–{to} photos of the final steps, same angle.', R(H.finalBrick.lastPhotos)),
        L('The clip — Portrait, {from}–{to} s, the last brick near the middle.', R(H.finalBrick.clipS)),
        L('Hero photo — Three-quarter view, plain background, centered.'),
        L('Turntable (optional) — A slow turn, {from}–{to} s.', R(H.finalBrick.turntableS)),
      ],
    },
  },
  'technique-tutorial': {
    slug: 'technique-tutorial',
    caption: L('Same angle for every step. Text goes on top, the photo below.'),
    tips: [
      L('Start with a parts photo: lay all the pieces in a row on a plain background.'),
      L('Take one photo per step, from the same angle, with the same light and background.'),
      L('Leave space above and below the model. At {aspect}, the photo area shows only about {pct}% of a vertical photo’s height.', { aspect: TUT.crop, pct: keptHeightInSlotPct(H.shapes.portrait, TUT.crop) }),
      L('In {aspect}, the bottom {covered}% of the photo area is under the app’s buttons. Keep the model in the upper middle of the photo.', { aspect: TUT.reels, covered: slotCoveredPct(TUT.reels) }),
      L('Show the result of the step, not your hand. A hand hides the part you teach.'),
      L('Make new parts easy to spot: place them last, or use a contrasting color.'),
      L('Keep the model in the same place in every photo, unless a step needs a turn.'),
      L('Technique Tutorial uses up to {max} steps, one photo each. The parts photo, close-ups and result count too, so plan your steps to fit.', { max: H.tutorial.maxPhotos }),
    ],
    extra: {
      kind: 'shots', title: SHOTS,
      rows: [
        L('Parts photo — All pieces in a row on a plain background.'),
        L('Step photos — One for each step. Same angle, same spot.'),
        L('Close-up — Only where a small connection is hard to see.'),
        L('Result — The finished model, as your last photo. It also opens the video.'),
      ],
    },
  },
  'photo-carousel': {
    slug: 'photo-carousel',
    caption: L('Same distance for every slide. The title goes above the photo.'),
    tips: [
      L('Shoot the cover first: three-quarter view, model centered, with space above and below. The title goes above the photo.'),
      L('Take every slide from the same distance on the same background, so swiping feels smooth.'),
      L('Use {a} or {b} and keep the model in the middle. Instagram’s grid crops the edges.', { a: H.carousel.aspects[0], b: H.carousel.aspects[1] }),
      L('The photo area shows only about {a}% ({ra}) or {b}% ({rb}) of a vertical photo’s height. Keep the model smaller, with space above and below.', { ra: H.carousel.aspects[0], rb: H.carousel.aspects[1], a: keptHeightInSlotPct(H.shapes.portrait, H.carousel.aspects[0]), b: keptHeightInSlotPct(H.shapes.portrait, H.carousel.aspects[1]) }),
      L('Slide 2 is the whole model from another side. Then add {from}–{to} close-ups.', R(H.carousel.closeUps)),
      L('Add one photo for scale: a minifigure, your hand or a coin next to the model.'),
      L('Keep faces and hands off the cover.'),
      L('Put your best photo first. It becomes the thumbnail.'),
    ],
    extra: {
      kind: 'shots', title: SHOTS,
      rows: [
        L('Cover — A hero photo with space above and below the model. The title goes above the photo.'),
        L('Other side — The back or the opposite side.'),
        L('Close-ups — {from}–{to} photos of details.', R(H.carousel.closeUps)),
        L('Scale — A minifigure, a hand or a coin next to it.'),
      ],
    },
  },
};

/** 그림 안의 글자 (번역하는 것) — 숫자 · "Aa" · "4:5" 같은 표시는 번역하지 않는다 */
export const SHOOT_DIAGRAM_TEXT = { base: 'Same distance, same base', parts: 'Parts', step: 'Step' } as const;

/** "제목 — 설명" 한 줄을 둘로. 구분자가 없으면 제목만 */
export function splitShot(text: string): { title: string; desc: string } {
  const i = text.indexOf(' — ');
  return i < 0 ? { title: text, desc: '' } : { title: text.slice(0, i), desc: text.slice(i + 3) };
}

const keysOf = (l: Line) => l.key;
/** 안내가 쓰는 영어 키 전부 (번역 완전성 검사용) — 공통 · 템플릿 여섯 개 · 그림 안의 글자 */
export function shootGuideKeys(): string[] {
  const out = new Set<string>(Object.values(SHOOT_COMMON).map(keysOf));
  for (const g of Object.values(SHOOT_GUIDE)) {
    out.add(g.caption.key); g.tips.forEach((l) => out.add(l.key)); out.add(g.extra.title.key);
    if (g.extra.kind === 'table') { out.add(g.extra.note.key); g.extra.rows.forEach((r) => { out.add(r.left.key); out.add(r.right.key); }); } else g.extra.rows.forEach((l) => out.add(l.key));
  }
  Object.values(SHOOT_DIAGRAM_TEXT).forEach((k) => out.add(k));
  return [...out];
}

/** 템플릿 이름 칩의 글 (기존 번역 키 — ko · ja도 영어 그대로) */
export const SHOOT_NAMES: Record<ShootSlug, string> = {
  'build-timelapse': 'Build Timelapse', 'before-after': 'Before & After', 'detail-reveal': 'Detail Reveal',
  'final-brick': 'Final Brick', 'technique-tutorial': 'Technique Tutorial', 'photo-carousel': 'Photo carousel',
};

/** localStorage에 적어 둔 마지막 템플릿 → 안내 칩. 모르는 값이면 null */
export const parseLastGuide = (stored: string | null | undefined): ShootSlug | null => (isShootSlug(stored) ? stored : null);
