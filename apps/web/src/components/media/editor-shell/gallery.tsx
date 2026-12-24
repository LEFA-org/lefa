// Media Lab 편집기 D5 — 템플릿 갤러리 (ED01 · ED04 · ED11b · EDM01 · 템플릿 통합 TPL01): 사람의 모델로 그린 카드 (MEDIA_TEMPLATES 순서) (데스크톱 2열 · 폰 가로 띠).
// 누르면 확인창 없이 바로 적용하고 되돌리기 토스트를 띄운다 (결정 1 — 적용 · 토스트는 껍데기 useShell의 pick).
// 못 쓰는 템플릿(Assembly Preview 규칙 — template-state templateAvailability)은 초점은 갈 수 있고 이유 한 줄을 읽는다.
// 그림은 lib/media/thumbs (renderTemplateThumb — 미리보기 · 내보내기와 같은 그리기): 보이는 카드부터 그리고, 다시 그리는 동안에는 지난 그림이 남는다 (깜빡임 없이)
import { Box, Lock } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from 'react';
import { pinThumb, renderTemplateThumb, subscribeThumbs, templateThumbKey, thumbState, thumbUrlAlive, type ThumbState, type TemplateThumbInput } from '@/lib/media/thumbs';
import { styleOf } from '@api/lib/media-scene/style';
import { buildStepsOf, hiddenByAssembly, listedTemplates, findTemplate, isPhotoTemplate, projectPhotoIds, resolveTemplateSlug, templateAvailability, type MediaTemplateSlug, type ProjectSnapshot } from '@api/lib/media-scene';
import { P3_CONFIG } from '@api/lib/media-physical-p3-config';
import { ChoosePhotosDialog, PhotoCardShot } from './photo-parts';
import type { Shell } from './useShell';
import { galleryV3 } from './tplv3';
import { GalleryV3 } from './gallery-v3';
import '@/styles/media-d5-gallery.css';

/** 카드의 새 한 줄 (옛 tagline과 달라요 — 갤러리용. ko · ja는 media-d5-gallery 카탈로그) */
export const DESCS: Partial<Record<MediaTemplateSlug, string>> = {
  'cinematic-reveal': 'Open, build, reveal.',
  'exploded-assembly': 'Parts spread out, then gather into place.', 'dynamic-assembly': 'Each scene builds a different way.', assembly: 'Pick how your model comes together.', // Exploded Assembly · Dynamic Assembly (3D 모델만)
  'hero-reveal': 'Whole model, close-ups, other side.', // 모델 투어 (템플릿 통합 B · TPL01)
  'assembly-preview': 'Builds the way you actually built it.',
  'infinite-loop': 'A short clip that repeats forever.', // 루프 (템플릿 개편 S4)
  cinematic: 'A premium product film in 18 seconds.', // 템플릿 개편 S9
  'build-timelapse': 'Your photos, fast-forwarded', 'before-after': 'The first photo, then the finish', // 사진 템플릿 (실물 창작자 P1)
  'detail-reveal': 'The whole photo, then close-ups', 'final-brick': 'The last bricks, then the finish', // 사진 템플릿 (실물 창작자 P2)
  'technique-tutorial': 'Step photos with short captions', 'photo-carousel': 'Step slides to post as images', // 사진 템플릿 (실물 창작자 P3)
  'exploded-view': 'Parts pull apart, then snap back.', // 템플릿 개편 S3 (MEDIA_TEMPLATES_V3 뒤)
  'satisfying-build-v2': 'Bricks snap together, faster and faster.', // 템플릿 개편 S10 (MEDIA_TEMPLATES_V3 뒤)
  'build-story': 'Your real build, one step at a time.', // 템플릿 개편 S14 (MEDIA_TEMPLATES_V3 뒤)
  'detail-edit': 'Quick close-ups, cut to the beat.', // 템플릿 개편 S12 (MEDIA_TEMPLATES_V3 뒤)
};

/** 템플릿 카드의 그림 입력 (사람의 모델 · 지금 비율 · 작품 글 · 연출 · 스타일로 그린다). 준비된 3D 모델이 없으면 null */
export function thumbInputOf(sh: Shell, slug: MediaTemplateSlug): TemplateThumbInput | null {
  const { s, p, files } = sh;
  const model = Object.values(files).find((f) => f.kind === 'model' && f.revisionId);
  if (!model?.revisionId) return null;
  return {
    slug, model: { revisionId: model.revisionId, credit: p.model?.credit ?? null }, aspect: s.aspect,
    work: { title: s.work.title ?? p.model?.title ?? null, creator: s.work.creator, partCount: s.work.partCount ?? p.model?.parts ?? null,
      frontYawDeg: s.direction?.frontYawDeg ?? null, style: styleOf(s), hasSteps: buildStepsOf(p.model) },
  };
}

/** 그 키의 그림 상태 (thumbs의 상태 보기 + 그리기 시작). 실패는 상태로 본다 */
export function useThumb(input: TemplateThumbInput, on: boolean): ThumbState | null {
  const key = templateThumbKey(input);
  const st = useSyncExternalStore(subscribeThumbs, () => thumbState(key), () => null);
  // 보이는 동안은 캐시가 이 그림을 버리지 않는다 (다른 그림이 쌓여 밀려나 revoke되면 카드가 깨진 그림을 든다)
  useEffect(() => (on ? pinThumb(key) : undefined), [key, on]);
  // st가 null이 되면(밀려났다) 다시 그린다
  useEffect(() => {
    if (!on) return;
    void renderTemplateThumb(input).catch(() => { /* 실패 — 상태(failed)로 본다 */ });
  }, [key, on, st === null]); // eslint-disable-line react-hooks/exhaustive-deps -- input의 바뀜은 key에 담긴다
  return st;
}

/** 화면에 보이면 그린다 (보이는 카드부터 — 갤러리 8장을 한 번에 그리지 않게) */
export function useInView<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((es) => setOn(es.some((e) => e.isIntersecting)), { rootMargin: '80px' });
    io.observe(el); return () => io.disconnect();
  }, []);
  return [ref, on];
}

/** 카드의 그림: 준비되면 그림, 다시 그리는 동안에는 지난 그림(깜빡임 없이), 없으면 스켈레톤, 실패하면 중립 타일. 잠긴 카드는 잠금 표시 */
function CardThumb({ sh, slug, on }: { sh: Shell; slug: MediaTemplateSlug; on: boolean }) {
  const { s } = sh;
  const input = thumbInputOf(sh, slug);
  const [ref, seen] = useInView<HTMLSpanElement>();
  const keep = useRef<string | null>(null);
  const st = useThumb(input ?? { slug, model: { revisionId: 'none' }, aspect: s.aspect }, on && !!input && seen);
  if (st?.state === 'ready' && st.url) keep.current = st.url;
  const url = st?.state === 'ready' ? st.url : thumbUrlAlive(keep.current) ? keep.current : null; // 지난 그림이 이미 revoke됐으면 쓰지 않는다
  const ghost = !url ? <span className="lf-c5-card__ghost" aria-hidden>{st?.state === 'failed' ? <Box size={20} /> : null}</span> : null;
  return (
    <span ref={ref} className="lf-c5-card__shot" style={input ? { aspectRatio: s.aspect.replace(':', ' / ') as CSSProperties['aspectRatio'] } : undefined}
      data-state={input ? st?.state ?? 'idle' : 'empty'}>
      {url && <img src={url} alt="" loading="lazy" />}
      {ghost}
      <Lock className="lf-c5-card__lock" size={14} aria-hidden data-testid="tpl-lock" />
    </span>
  );
}

/**
 * 갤러리에 보일 템플릿 (실물 창작자 P1): 3D 모델이 없는 프로젝트는 사진 템플릿이 맨 앞이고 3D만 되는 카드(Model Tour · Assembly Preview)는 뺀다.
 * 모델이 있는 프로젝트는 사진 템플릿을 띄우지 않는다 (주인 2026-12-24: 3D로 영상을 만들 땐 사진을 고르게 하지 않는다). 지금 쓰고 있는 사진 템플릿만 남긴다
 */
export function galleryTemplates(sh: Pick<Shell, 's' | 'p' | 'd'>) {
  const { s, p } = sh;
  // 템플릿 개편(MEDIA_TEMPLATES_V3)이 꺼져 있으면 개편 전의 카드뿐이다 (열린 프로젝트의 현재 템플릿은 목록에 없어도 열려 있다)
  // 조립 재설계(MEDIA_ASSEMBLY_V1)가 켜지면 3D 프로젝트의 새 선택은 조립 · 모델 투어뿐 (옛 3D 카드는 숨기기만 — 지금 쓰고 있는 템플릿의 카드는 남아 고른 채로 보인다). 사진만인 프로젝트는 그대로 (쇼케이스가 기본 템플릿)
  const asm = !!sh.d.assemblyV1;
  const listed = listedTemplates({ v3: !!sh.d.templatesV3, asm });
  if (p.model) { const cur = resolveTemplateSlug(s.templateSlug); return listed.filter((tpl) => (!tpl.photoFirst || tpl.slug === cur) && !(asm && hiddenByAssembly(tpl.slug) && tpl.slug !== cur)); }
  const flat = listed.filter((tpl) => tpl.slug !== 'assembly' && tpl.slug !== 'hero-reveal' && tpl.slug !== 'assembly-preview' && tpl.slug !== 'exploded-view' && tpl.slug !== 'cinematic' && tpl.slug !== 'satisfying-build-v2' && tpl.slug !== 'detail-edit' && tpl.slug !== 'exploded-assembly' && tpl.slug !== 'dynamic-assembly' && tpl.slug !== 'build-story');
  return [...flat.filter((tpl) => tpl.photoFirst), ...flat.filter((tpl) => !tpl.photoFirst)];
}

/** 지금 템플릿의 메모 한 줄 (엔진이 계산해 둔 것 — 사진만 · 단계 없음 · 디테일 건너뜀 · 비어 있음). 표시할 것이 없으면 null */
export function templateMemo(s: ProjectSnapshot): string | null {
  if (isPhotoTemplate(s.templateSlug)) return null; // 사진 템플릿은 사진으로 만드는 것이 본모습이다 (실물 창작자 P1)
  const tpl = findTemplate(s.templateSlug ?? '');
  const modelScene = s.scenes.some((sc) => sc.kind === 'model' && s.assets.some((a) => a.id === sc.assetRefs[0]));
  if (!modelScene) return s.assets.some((a) => a.kind === 'image' || a.kind === 'video')
    ? 'Made from your photos: each photo gets its own scene.' : 'Nothing is in the video yet. Add a 3D model or photos.';
  // 짧은 컷이 단계가 없어서 나온 것일 때만 (쇼케이스에서 "Build the model first"를 일부러 끈 것은 고른 대로라 말하지 않는다)
  if (s.scenes.some((sc) => sc.name === 'Exterior') && s.direction?.buildFirst !== false)
    return 'Your file has no build steps, so this part shows the outside of the model instead of a made-up build.';
  // 보여주기용 조립 (쇼케이스 "Build the model first" — 단계가 없는 파일의 기본): 순서는 진짜가 아니라고 말한다
  if (s.scenes.some((sc) => sc.animationTracks.some((a) => a.kind === 'assemble' && a.order === 'bottom-up')))
    return 'Your file has no build steps, so this shows the look, not the real order.';
  if (tpl?.director && !(s.direction?.poi?.length))
    return 'Your file has no submodels or build steps to pick details from, so the detail cuts are skipped.';
  return null;
}

/** 방향키로 목록의 카드 사이를 옮긴다 (라디오 그룹 — 세로 리스트라 네 방향 모두 한 칸). Enter · Space는 버튼으로 적용 */
function galleryKey(e: KeyboardEvent) {
  const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
  if (!d || e.altKey || e.metaKey || e.ctrlKey) return;
  const cards = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  const at = cards.indexOf(document.activeElement as HTMLButtonElement); if (at < 0) return;
  e.preventDefault(); e.stopPropagation();
  cards[Math.max(0, Math.min(cards.length - 1, at + d))]?.focus();
}

/**
 * 갤러리의 내용 하나: 데스크톱 왼쪽 칸(TemplateGallery)과 폰의 시트가 같이 쓴다 (세로 리스트).
 * 편집은 껍데기의 pick (바로 적용 + Undo 토스트) — 잠긴 카드는 누르지 않고 이유를 aria-describedby로 읽는다
 */
export function TemplateGalleryContent({ sh }: { sh: Shell }) {
  if (galleryV3(sh)) return <GalleryV3 sh={sh} />; // 템플릿 개편 플래그가 켜진 영상 프로젝트: 3D / 사진 구역 · 목적 칩 · 움직이는 카드 (gallery-v3.tsx)
  return <LegacyGalleryContent sh={sh} />;
}
function LegacyGalleryContent({ sh }: { sh: Shell }) {
  const { t, s, p, pick, pendingTemplate } = sh;
  const converting = p.model?.state === 'converting';
  const memo = templateMemo(s);
  const current = resolveTemplateSlug(s.templateSlug); // 지운 템플릿으로 만든 옛 프로젝트는 옮겨 간 템플릿이 고른 카드 (템플릿 통합 A)
  const list = galleryTemplates(sh);
  const photos = projectPhotoIds(s).length;
  return (
    <div role="radiogroup" aria-label={t('Templates')} className="lf-c5-gal" onKeyDown={galleryKey}>
      {list.map((tpl) => {
        const on = current === tpl.slug;
        const st = p.model?.state; const state: 'converting' | 'ready' | 'failed' | null = st === 'ready' || st === 'converting' || st === 'failed' ? st : null;
        const av = templateAvailability(tpl.slug, { hasSteps: buildStepsOf(p.model), modelState: state, hasModel: !!p.model, stepCount: p.model?.stepCountEarly ?? null, photos });
        const locked = !av.ok;
        const why = `lf-c5-why-${tpl.slug}`;
        const waiting = pendingTemplate === tpl.slug; // 모델 정보를 기다리는 중 — 준비되면 이 템플릿 그대로 적용한다 (useShell pick)
        return (
          <button key={tpl.slug} type="button" role="radio" aria-checked={on} aria-disabled={locked || undefined} aria-describedby={locked ? why : undefined}
            tabIndex={on ? 0 : -1} // Tab 정지점은 하나: 고른 카드. 고른 카드가 없으면(templateSlug 없음 = 빈 프로젝트) 아래 Blank 카드가 받는다 — 여기서 "첫 카드에 0"을 주면 정지점이 둘이 된다
            className="lf-c5-card" data-slug={tpl.slug} data-locked={locked || undefined} data-pending={waiting || undefined} aria-busy={waiting || undefined} data-testid={`tpl-card-${tpl.slug}`}
            onClick={() => { if (!locked) pick(tpl.slug); }}
            onKeyDown={galleryKey}>
            {isPhotoTemplate(tpl.slug) ? <span className="lf-c5-card__shot" data-state="ready" style={{ aspectRatio: '1 / 1' }}><PhotoCardShot slug={tpl.slug} /><Lock className="lf-c5-card__lock" size={14} aria-hidden data-testid="tpl-lock" /></span> : <CardThumb sh={sh} slug={tpl.slug} on />}
            <span className="lf-c5-card__body">
              <b className="lf-c5-card__name">{t(tpl.name)}</b>
              <span className="lf-c5-card__desc">{converting ? t('Render comes when your model is ready.') : t(DESCS[tpl.slug] ?? tpl.tagline)}</span>
              <span className="lf-c5-card__meta">{tpl.slug === 'photo-carousel' ? t('Images only · up to {n}', { n: P3_CONFIG.carousel.maxSlides }) : <>{tpl.durationMaxS ? t('{a}–{b} s', { a: tpl.durationS, b: tpl.durationMaxS }) : t('{n} s', { n: tpl.durationS })} · {tpl.scenesMax ? t('{a}–{b} scenes', { a: tpl.scenes.length, b: tpl.scenesMax }) : tpl.scenes.length === 1 ? t('1 scene') : t('{n} scenes', { n: tpl.scenes.length })}</>}</span>
              {converting && <span className="lf-c5-card__note">{t('Render comes when your model is ready.')}</span>}
              {waiting && <span className="lf-c5-card__note" aria-hidden data-testid="tpl-pending">{t('Your model is still loading. This template applies as soon as it’s ready.')}</span>}
              {locked && <span className="lf-c5-card__why" id={why}>{t(av.reason, av.params)}{av.note ? ` ${t(av.note.key, av.note.params)}` : ''}</span>}
              {on && memo && <span className="lf-c5-card__memo" data-testid="tpl-memo">{t(memo)}</span>}
            </span>
            {on && <span className="lf-c5-card__check" aria-hidden>✓</span>}
          </button>
        );
      })}
      {sh.stepChoice && <ChoosePhotosDialog current={[]} cap={P3_CONFIG.steps.max} onClose={() => sh.setStepChoice(null)} onDone={(ids, fresh) => sh.applyStepChoice(ids, fresh)} />}
      {/* 새 프로젝트는 템플릿을 묻지 않으니 빈 프로젝트로 가는 길은 여기다 (한 장면만 남는다 — 글 · 음악 · 사진은 그대로) */}
      <button type="button" role="radio" aria-checked={!s.templateSlug} tabIndex={!s.templateSlug ? 0 : -1} className="lf-c5-card" data-slug="blank" data-testid="tpl-card-blank"
        onClick={() => pick('blank')} onKeyDown={galleryKey}>
        <span className="lf-c5-card__shot" data-state="blank"><span className="lf-c5-card__ghost" aria-hidden><Box size={20} /></span></span>
        <span className="lf-c5-card__body">
          <b className="lf-c5-card__name">{t('Blank')}</b>
          <span className="lf-c5-card__desc">{t('Start empty')}</span>
        </span>
        {!s.templateSlug && <span className="lf-c5-card__check" aria-hidden>✓</span>}
      </button>
    </div>
  );
}
