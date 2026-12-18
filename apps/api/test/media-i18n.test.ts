// Media Lab 번역 카탈로그 (apps/web/src/i18n — 영어 문장이 키). 웹에는 테스트 러너가 없어서 여기서 읽는다
import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { CATALOGS, type Catalog } from '../../web/src/i18n';
import { media as koMedia } from '../../web/src/i18n/ko/media';
import { mediaEditor as koEditor } from '../../web/src/i18n/ko/media-editor';
import { mediaEditorCamera as koCamera } from '../../web/src/i18n/ko/media-editor-camera';
import { mediaEditorScene as koScene } from '../../web/src/i18n/ko/media-editor-scene';
import { mediaEditorText as koText } from '../../web/src/i18n/ko/media-editor-text';
import { mediaAudio as koAudio } from '../../web/src/i18n/ko/media-audio';
import { mediaW1b as koW1b } from '../../web/src/i18n/ko/media-w1b';
import { mediaW1c as koW1c } from '../../web/src/i18n/ko/media-w1c';
import { mediaW1a as koW1a } from '../../web/src/i18n/ko/media-w1a';
import { mediaW1d as koW1d } from '../../web/src/i18n/ko/media-w1d';
import { mediaW2a as koW2a } from '../../web/src/i18n/ko/media-w2a';
import { mediaW2b as koW2b } from '../../web/src/i18n/ko/media-w2b';
import { mediaW2c as koW2c } from '../../web/src/i18n/ko/media-w2c';
import { mediaW2d as koW2d } from '../../web/src/i18n/ko/media-w2d';
import { mediaW3e as koW3e } from '../../web/src/i18n/ko/media-w3e';
import { mediaW3h as koW3h } from '../../web/src/i18n/ko/media-w3h';
import { mediaFrame as koFrame } from '../../web/src/i18n/ko/media-frame';
import { media as jaMedia } from '../../web/src/i18n/ja/media';
import { mediaEditor as jaEditor } from '../../web/src/i18n/ja/media-editor';
import { mediaEditorCamera as jaCamera } from '../../web/src/i18n/ja/media-editor-camera';
import { mediaEditorScene as jaScene } from '../../web/src/i18n/ja/media-editor-scene';
import { mediaEditorText as jaText } from '../../web/src/i18n/ja/media-editor-text';
import { mediaAudio as jaAudio } from '../../web/src/i18n/ja/media-audio';
import { mediaW1b as jaW1b } from '../../web/src/i18n/ja/media-w1b';
import { mediaW1c as jaW1c } from '../../web/src/i18n/ja/media-w1c';
import { mediaW1a as jaW1a } from '../../web/src/i18n/ja/media-w1a';
import { mediaW1d as jaW1d } from '../../web/src/i18n/ja/media-w1d';
import { mediaW2a as jaW2a } from '../../web/src/i18n/ja/media-w2a';
import { mediaW2b as jaW2b } from '../../web/src/i18n/ja/media-w2b';
import { mediaW2c as jaW2c } from '../../web/src/i18n/ja/media-w2c';
import { mediaW3a as koW3a } from '../../web/src/i18n/ko/media-w3a';
import { mediaW3a as jaW3a } from '../../web/src/i18n/ja/media-w3a';
import { mediaW2d as jaW2d } from '../../web/src/i18n/ja/media-w2d';
import { mediaW3e as jaW3e } from '../../web/src/i18n/ja/media-w3e';
import { mediaW3h as jaW3h } from '../../web/src/i18n/ja/media-w3h';
import { mediaFrame as jaFrame } from '../../web/src/i18n/ja/media-frame';
import { mediaDirection as koDirection } from '../../web/src/i18n/ko/media-direction';
import { mediaDirection as jaDirection } from '../../web/src/i18n/ja/media-direction';
import { mediaStyle as koStyle } from '../../web/src/i18n/ko/media-style';
import { mediaStyle as jaStyle } from '../../web/src/i18n/ja/media-style';
import { STYLES } from '../src/lib/media-scene/style';
import { mediaDirector as koDirector } from '../../web/src/i18n/ko/media-director';
import { mediaDirector as jaDirector } from '../../web/src/i18n/ja/media-director';
import { mediaCheck as koCheck } from '../../web/src/i18n/ko/media-check';
import { mediaCheck as jaCheck } from '../../web/src/i18n/ja/media-check';
import { mediaEnding as koEnding } from '../../web/src/i18n/ko/media-ending';
import { mediaEnding as jaEnding } from '../../web/src/i18n/ja/media-ending';
import { mediaSunny as koSunny } from '../../web/src/i18n/ko/media-sunny';
import { mediaSunny as jaSunny } from '../../web/src/i18n/ja/media-sunny';
import { mediaD5Engine as koD5Engine } from '../../web/src/i18n/ko/media-d5-engine';
import { mediaD5Engine as jaD5Engine } from '../../web/src/i18n/ja/media-d5-engine';
import { mediaD5Shell as koD5Shell } from '../../web/src/i18n/ko/media-d5-shell';
import { mediaD5Shell as jaD5Shell } from '../../web/src/i18n/ja/media-d5-shell';
import { mediaD5ExportPanel as koD5Export } from '../../web/src/i18n/ko/media-d5-exportpanel';
import { mediaD5ExportPanel as jaD5Export } from '../../web/src/i18n/ja/media-d5-exportpanel';
import { mediaD5Makeit as koD5Makeit } from '../../web/src/i18n/ko/media-d5-makeit';
import { mediaD5Makeit as jaD5Makeit } from '../../web/src/i18n/ja/media-d5-makeit';
import { mediaTour as koTour } from '../../web/src/i18n/ko/media-tour';
import { mediaTour as jaTour } from '../../web/src/i18n/ja/media-tour';
import { mediaD5Gallery as koD5Gallery } from '../../web/src/i18n/ko/media-d5-gallery';
import { mediaD5Gallery as jaD5Gallery } from '../../web/src/i18n/ja/media-d5-gallery';
import { mediaSubdir as koSubdir } from '../../web/src/i18n/ko/media-subdir';
import { mediaSubdir as jaSubdir } from '../../web/src/i18n/ja/media-subdir';
import { mediaFlow as koFlow } from '../../web/src/i18n/ko/media-flow';
import { mediaFlow as jaFlow } from '../../web/src/i18n/ja/media-flow';
import { mediaConform as koConform } from '../../web/src/i18n/ko/media-conform';
import { mediaConform as jaConform } from '../../web/src/i18n/ja/media-conform';
import { mediaWords as koWords } from '../../web/src/i18n/ko/media-words';
import { mediaWords as jaWords } from '../../web/src/i18n/ja/media-words';
import { mediaPerf as koPerf } from '../../web/src/i18n/ko/media-perf';
import { mediaPerf as jaPerf } from '../../web/src/i18n/ja/media-perf';
import { mediaFraming as koFraming } from '../../web/src/i18n/ko/media-framing';
import { mediaFraming as jaFraming } from '../../web/src/i18n/ja/media-framing';
import { mediaRefB as koRefB } from '../../web/src/i18n/ko/media-ref-b';
import { mediaRefB as jaRefB } from '../../web/src/i18n/ja/media-ref-b';
import { mediaUiB as koUiB } from '../../web/src/i18n/ko/media-ui-b';
import { mediaUiB as jaUiB } from '../../web/src/i18n/ja/media-ui-b';
import { mediaImage as koImage } from '../../web/src/i18n/ko/media-image';
import { mediaImage as jaImage } from '../../web/src/i18n/ja/media-image';
import { mediaImageText as koImageText } from '../../web/src/i18n/ko/media-image-text';
import { mediaImageText as jaImageText } from '../../web/src/i18n/ja/media-image-text';
import { mediaImageCamera as koImageCamera } from '../../web/src/i18n/ko/media-image-camera';
import { mediaImageCamera as jaImageCamera } from '../../web/src/i18n/ja/media-image-camera';
import { mediaRetouch as koRetouch } from '../../web/src/i18n/ko/media-retouch';
import { mediaRetouch as jaRetouch } from '../../web/src/i18n/ja/media-retouch';
import { DEVICE_720P_NOTE, runExportChecks } from '../src/lib/media-export';
import { AUDIO_FULL, AUDIO_NOTE, TEMPLATES } from '../src/lib/media-project-config';
import { MEDIA_TEMPLATES } from '../src/lib/media-scene';
import { plural } from '../src/lib/view';

// ko.ts · ja.ts가 한 객체로 펼쳐 합치는 Media Lab 파일들
import { mediaCamera as koCameraPath } from '../../web/src/i18n/ko/media-camera';
import { mediaCamera as jaCameraPath } from '../../web/src/i18n/ja/media-camera';
import { mediaCameraView as koCameraView } from '../../web/src/i18n/ko/media-cameraview';
import { mediaCameraView as jaCameraView } from '../../web/src/i18n/ja/media-cameraview';
import { mediaTextMove as koTextMove } from '../../web/src/i18n/ko/media-textmove';
import { mediaTextMove as jaTextMove } from '../../web/src/i18n/ja/media-textmove';
import { mediaTplMerge as koTplMerge } from '../../web/src/i18n/ko/media-tplmerge';
import { mediaTplMerge as jaTplMerge } from '../../web/src/i18n/ja/media-tplmerge';
import { mediaTour2 as koTour2 } from '../../web/src/i18n/ko/media-tour2';
import { mediaTour2 as jaTour2 } from '../../web/src/i18n/ja/media-tour2';
import { mediaCamOrbit as koCamOrbit } from '../../web/src/i18n/ko/media-cam-orbit';
import { mediaCamOrbit as jaCamOrbit } from '../../web/src/i18n/ja/media-cam-orbit';
import { mediaCameraPanel as koCameraPanel } from '../../web/src/i18n/ko/media-camera-panel';
import { mediaCameraPanel as jaCameraPanel } from '../../web/src/i18n/ja/media-camera-panel';
import { mediaLink as koLink } from '../../web/src/i18n/ko/media-link';
import { mediaFtTimeline as koFtTimeline } from '../../web/src/i18n/ko/media-ft-timeline';
import { mediaFtTimeline as jaFtTimeline } from '../../web/src/i18n/ja/media-ft-timeline';
import { mediaLink as jaLink } from '../../web/src/i18n/ja/media-link';
import { mediaTextStyle as koTextStyle } from '../../web/src/i18n/ko/media-text-style';
import { mediaTextStyle as jaTextStyle } from '../../web/src/i18n/ja/media-text-style';
import { mediaFtDirect as koFtDirect } from '../../web/src/i18n/ko/media-ft-direct';
import { mediaFtAudio as koFtAudio } from '../../web/src/i18n/ko/media-ft-audio';
import { mediaFtAudio as jaFtAudio } from '../../web/src/i18n/ja/media-ft-audio';
import { mediaFtTransitions as koFtTransitions } from '../../web/src/i18n/ko/media-ft-transitions';
import { mediaFtTransitions as jaFtTransitions } from '../../web/src/i18n/ja/media-ft-transitions';
import { mediaFtDirect as jaFtDirect } from '../../web/src/i18n/ja/media-ft-direct';
import { mediaPhysical as koPhysical } from '../../web/src/i18n/ko/media-physical';
import { mediaPhysical as jaPhysical } from '../../web/src/i18n/ja/media-physical';
import { mediaPhysicalHowto as koPhysicalHowto } from '../../web/src/i18n/ko/media-physical-howto';
import { mediaPhysicalHowto as jaPhysicalHowto } from '../../web/src/i18n/ja/media-physical-howto';
import { studioIaEntry as koStudioIaEntry } from '../../web/src/i18n/ko/studio-ia-entry';
import { studioIaEntry as jaStudioIaEntry } from '../../web/src/i18n/ja/studio-ia-entry';
import { mediaEntry as koEntry } from '../../web/src/i18n/ko/media-entry';
import { mediaEntry as jaEntry } from '../../web/src/i18n/ja/media-entry';
import { studioQuickEdit as koQuickEdit } from '../../web/src/i18n/ko/studio-quick-edit';
import { studioQuickEdit as jaQuickEdit } from '../../web/src/i18n/ja/studio-quick-edit';
import { mediaSceneNames as koSceneNames } from '../../web/src/i18n/ko/media-scene-names';
import { mediaSceneNames as jaSceneNames } from '../../web/src/i18n/ja/media-scene-names';
const FILES: Record<'ko' | 'ja', Record<string, Catalog>> = {
  ko: { media: koMedia, 'media-editor': koEditor, 'media-editor-camera': koCamera, 'media-editor-scene': koScene, 'media-editor-text': koText, 'media-audio': koAudio, 'media-w1b': koW1b, 'media-w1c': koW1c, 'media-w1a': koW1a, 'media-w1d': koW1d, 'media-w2a': koW2a, 'media-w2b': koW2b, 'media-w2c': koW2c, 'media-w3a': koW3a, 'media-w2d': koW2d, 'media-w3e': koW3e, 'media-w3h': koW3h, 'media-direction': koDirection, 'media-frame': koFrame, 'media-director': koDirector, 'media-style': koStyle, 'media-check': koCheck, 'media-ending': koEnding, 'media-sunny': koSunny, 'media-d5-engine': koD5Engine, 'media-d5-shell': koD5Shell, 'media-d5-exportpanel': koD5Export, 'media-d5-gallery': koD5Gallery, 'media-d5-makeit': koD5Makeit, 'media-camera': koCameraPath, 'media-cameraview': koCameraView, 'media-flow': koFlow, 'media-subdir': koSubdir, 'media-tour': koTour, 'media-conform': koConform, 'media-words': koWords, 'media-perf': koPerf, 'media-framing': koFraming, 'media-textmove': koTextMove, 'media-tplmerge': koTplMerge, 'media-link': koLink, 'media-ft-direct': koFtDirect, 'media-ft-transitions': koFtTransitions, 'media-ft-audio': koFtAudio, 'media-text-style': koTextStyle , 'media-tour2': koTour2, 'media-cam-orbit': koCamOrbit, 'media-camera-panel': koCameraPanel },
  ja: { media: jaMedia, 'media-editor': jaEditor, 'media-editor-camera': jaCamera, 'media-editor-scene': jaScene, 'media-editor-text': jaText, 'media-audio': jaAudio, 'media-w1b': jaW1b, 'media-w1c': jaW1c, 'media-w1a': jaW1a, 'media-w1d': jaW1d, 'media-w2a': jaW2a, 'media-w2b': jaW2b, 'media-w2c': jaW2c, 'media-w3a': jaW3a, 'media-w2d': jaW2d, 'media-w3e': jaW3e, 'media-w3h': jaW3h, 'media-direction': jaDirection, 'media-frame': jaFrame, 'media-director': jaDirector, 'media-style': jaStyle, 'media-check': jaCheck, 'media-ending': jaEnding, 'media-sunny': jaSunny, 'media-d5-engine': jaD5Engine, 'media-d5-shell': jaD5Shell, 'media-d5-exportpanel': jaD5Export, 'media-d5-gallery': jaD5Gallery, 'media-d5-makeit': jaD5Makeit, 'media-camera': jaCameraPath, 'media-cameraview': jaCameraView, 'media-flow': jaFlow, 'media-subdir': jaSubdir, 'media-tour': jaTour, 'media-conform': jaConform, 'media-words': jaWords, 'media-perf': jaPerf, 'media-framing': jaFraming, 'media-textmove': jaTextMove, 'media-tplmerge': jaTplMerge, 'media-link': jaLink, 'media-ft-direct': jaFtDirect, 'media-ft-transitions': jaFtTransitions, 'media-ft-audio': jaFtAudio, 'media-text-style': jaTextStyle , 'media-tour2': jaTour2, 'media-cam-orbit': jaCamOrbit, 'media-camera-panel': jaCameraPanel },
};
FILES.ko['media-scene-names'] = koSceneNames; FILES.ja['media-scene-names'] = jaSceneNames;
FILES.ko['media-physical'] = koPhysical; FILES.ja['media-physical'] = jaPhysical;
FILES.ko['media-physical-howto'] = koPhysicalHowto; FILES.ja['media-physical-howto'] = jaPhysicalHowto;
FILES.ko['studio-ia-entry'] = koStudioIaEntry; FILES.ja['studio-ia-entry'] = jaStudioIaEntry;
FILES.ko['media-entry'] = koEntry; FILES.ja['media-entry'] = jaEntry;
FILES.ko['studio-quick-edit'] = koQuickEdit; FILES.ja['studio-quick-edit'] = jaQuickEdit;
FILES.ko['media-ref-b'] = koRefB; FILES.ja['media-ref-b'] = jaRefB;
FILES.ko['media-ui-b'] = koUiB; FILES.ja['media-ui-b'] = jaUiB;
FILES.ko['media-image'] = koImage; FILES.ja['media-image'] = jaImage;
FILES.ko['media-image-text'] = koImageText; FILES.ja['media-image-text'] = jaImageText;
FILES.ko['media-retouch'] = koRetouch; FILES.ja['media-retouch'] = jaRetouch;
FILES.ko['media-image-camera'] = koImageCamera; FILES.ja['media-image-camera'] = jaImageCamera;
// 웹 useT의 fill과 같은 규칙
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

describe('Media Lab catalogs', () => {
  it('no key is defined in two Media Lab files — the later spread would silently win', () => {
    for (const lang of ['ko', 'ja'] as const) {
      const seen = new Map<string, string>(); const dup: string[] = [];
      for (const [file, cat] of Object.entries(FILES[lang])) for (const k of Object.keys(cat)) {
        if (seen.has(k)) dup.push(`${lang}: "${k}" in ${seen.get(k)} and ${file}`); else seen.set(k, file);
      }
      expect(dup).toEqual([]);
    }
  });

  // 영어 문장이 키라, 새 파일이 다른 화면(Studio 등)의 키를 다른 값으로 덮어쓰면 그 화면의 문구가 조용히 바뀐다 ("Needs a look" · "{n} of {total}" 사고).
  // 이번 라운드의 새 Media 카탈로그 8개를 다른 모든 카탈로그(8개끼리 포함)와 견준다 — 예전 파일끼리의 겹침은 이 검사의 범위가 아니다. 같은 값으로 겹치는 것은 의도된 중복이라 통과
  const ROUND_FILES = ['media-apply', 'media-cam-orbit', 'media-camera', 'media-camera-panel', 'media-cameraview', 'media-conform', 'media-entry', 'media-flow', 'media-framing', 'media-ft-audio', 'media-ft-direct', 'media-ft-timeline', 'media-ft-transitions', 'media-image', 'media-image-camera', 'media-image-text', 'media-link', 'media-perf', 'media-physical', 'media-physical-howto', 'media-ref-b', 'media-retouch', 'media-scene-names', 'media-subdir', 'media-text-style', 'media-textmove', 'media-tour', 'media-tour2', 'media-tplmerge', 'media-ui-b', 'media-words', 'studio-ia-entry', 'studio-quick-edit', 'studio-showcase'];
  it('the new Media Lab files do not override a key from another catalog with a different value', async () => {
    for (const lang of ['ko', 'ja'] as const) {
      const dir = resolve(__dirname, `../../web/src/i18n/${lang}`);
      const clash: string[] = [];
      const other = new Map<string, { file: string; value: string }[]>();
      const own: Record<string, Catalog> = {};
      for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts')).sort()) {
        const name = f.replace(/\.ts$/, '');
        const mod = (await import(/* @vite-ignore */ `${dir}/${f}`)) as Record<string, unknown>;
        for (const val of Object.values(mod)) {
          if (!val || typeof val !== 'object' || !Object.values(val).every((v) => typeof v === 'string')) continue;
          if (ROUND_FILES.includes(name)) own[name] = { ...own[name], ...(val as Catalog) };
          for (const [k, v] of Object.entries(val as Catalog)) other.set(k, [...(other.get(k) ?? []), { file: name, value: v }]);
        }
      }
      expect(Object.keys(own).sort(), lang).toEqual(ROUND_FILES);
      for (const [file, cat] of Object.entries(own)) for (const [k, v] of Object.entries(cat)) {
        for (const o of other.get(k) ?? []) if (o.file !== file && o.value !== v) clash.push(`${lang}: "${k}" in ${file} (${v}) overrides ${o.file} (${o.value})`);
      }
      expect(clash).toEqual([]);
    }
  });

  // 영어 문장이 키라 어느 파일이든 같은 키를 다른 번역으로 또 정의하면 나중에 합쳐지는 쪽이 조용히 이긴다 (#265: 'Suggested' → 가져오기 화면이 '추천 구도'로 바뀐 사고).
  // 카탈로그 전체를 서로 견주고, 같은 값으로 겹치는 것은 통과한다. 화면마다 뜻이 다르면 t.ctx(영어, 'photo')처럼 ctx 키로 나눈다.
  // 아래 허용 목록은 이 검사가 생기기 전부터 있던 겹침이다. 새로 겹치면 목록에 더하지 말고 ctx 키나 다른 영어 문장으로 고친다.
  const KNOWN_CLASH: Record<string, string> = {
    // Media 템플릿 v3 (쓰는 자리가 데이터 표라 ctx로 나누려면 템플릿 코드를 건드려야 한다 — 후속)
    'ko|Vertical': 'media-tplv3-exploded(분해 방향) vs media(9:16 비율 이름)',
    'ja|Vertical': 'media-tplv3-exploded(분해 방향) vs media(9:16 비율 이름)',
    'ko|Showcase': 'media-tplv3-gallery(템플릿 용도) vs studio(작품 종류)',
    'ja|Showcase': 'media-tplv3-gallery(템플릿 용도) vs discover · project · studio(작품 종류)',
    // 일본어 옛 화면 파일끼리의 겹침 (같은 뜻을 다르게 옮긴 것이 대부분이라 값 통일은 번역 검수 때 같이)
    'ja|Featured works': 'legacy account vs portfolio', 'ja|Exports': 'legacy analytics vs parts', 'ja|Progress': 'legacy discover/project/studio',
    'ja|Clear filters': 'legacy discover/import/studio', 'ja|No works yet': 'legacy discover vs studio', 'ja|No posts yet': 'legacy discover vs studio',
    'ja|Public': 'legacy discover/project/studio', 'ja|Log in to reply': 'legacy discover vs project', 'ja|Try another word or filter.': 'legacy import vs studio',
    'ja|Select {title}': 'legacy import vs studio', 'ja|Cover': 'legacy import/studio + media-physical-p3', 'ja|Original sources': 'legacy import vs project',
    'ja|Result': 'import vs media-physical-p3 (physical build result)', 'ja|Elsewhere': 'legacy landing vs studio', 'ja|Linked work': 'legacy project vs studio',
    'ja|Open|status': 'legacy project vs studio', 'ja|Changes': 'legacy project vs studio', 'ja|{n} removed': 'legacy project vs studio',
    'ja|Updated': 'legacy project vs studio', 'ja|Not shared': 'legacy project vs studio', 'ja|Pin {n}': 'legacy discover vs project',
    'ja|Dismiss': 'legacy discover vs studio', 'ja|Step {n} of {total}': 'legacy account vs import', 'ja|Publish a work to feature it on your profile.': 'legacy account vs portfolio',
  };
  it('no English key is translated differently in two catalog files (the merge order would silently decide which screen changes)', async () => {
    for (const lang of ['ko', 'ja'] as const) {
      const dir = resolve(__dirname, `../../web/src/i18n/${lang}`);
      const seen = new Map<string, Map<string, string[]>>(); // 키 → 값 → 파일들
      for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts')).sort()) {
        const name = f.replace(/\.ts$/, '');
        const mod = (await import(/* @vite-ignore */ `${dir}/${f}`)) as Record<string, unknown>;
        for (const val of Object.values(mod)) {
          if (!val || typeof val !== 'object' || !Object.values(val).every((v) => typeof v === 'string')) continue;
          for (const [k, v] of Object.entries(val as Catalog)) {
            const byVal = seen.get(k) ?? new Map<string, string[]>();
            byVal.set(v, [...(byVal.get(v) ?? []), name]); seen.set(k, byVal);
          }
        }
      }
      const clash: string[] = []; const stale: string[] = [];
      for (const [k, byVal] of seen) if (byVal.size > 1 && !KNOWN_CLASH[`${lang}|${k}`]) clash.push(`${lang}: "${k}" — ${[...byVal].map(([v, fs]) => `${fs.join('+')}=${v}`).join(' | ')}`);
      for (const id of Object.keys(KNOWN_CLASH)) if (id.startsWith(`${lang}|`) && !((seen.get(id.slice(lang.length + 1))?.size ?? 0) > 1)) stale.push(id);
      expect(clash, `${lang} clash`).toEqual([]);
      expect(stale, `${lang} KNOWN_CLASH가 이미 풀린 항목 — 목록에서 지운다`).toEqual([]);
    }
  });

  it('Korean and Japanese have the same Media Lab keys', () => {
    for (const file of Object.keys(FILES.ko)) expect(Object.keys(FILES.ja[file]!).sort()).toEqual(Object.keys(FILES.ko[file]!).sort());
  });

  it('“Your model is ready, with {n} note(s)” keeps the English wording and reads as a sentence in Korean and Japanese', () => {
    for (const n of [1, 3]) expect(fill(n === 1 ? 'Your model is ready, with {n} note' : 'Your model is ready, with {n} notes', { n })).toBe(`Your model is ready, with ${n} note${n === 1 ? '' : 's'}`);
    for (const k of ['Your model is ready, with {n} note', 'Your model is ready, with {n} notes']) {
      expect(fill(CATALOGS.ko[k]!, { n: 3 })).toBe('모델이 준비됐어요 (참고할 점 3개)');
      expect(fill(CATALOGS.ja[k]!, { n: 3 })).toBe('モデルの準備ができました (注意点3件)');
    }
    for (const k of ['{n} file couldn’t be added', '{n} files couldn’t be added']) expect(fill(CATALOGS.ko[k]!, { n: 3 })).toBe('파일 3개를 넣지 못했어요');
    // 문장 조각을 끼우던 옛 키는 카탈로그에 남기지 않는다
    for (const lang of ['ko', 'ja'] as const) for (const old of ['Your model is ready, with {n}', '{n} couldn’t be added', 'A file', 'Muted', 'Copied {kind}', 'Pasted {kind}', '{name} added', 'unit:scene end']) expect(CATALOGS[lang][old], `${lang} ${old}`).toBeUndefined();
  });

  it('call-site rewrites (B1 ~ B3 refactor list): every new sentence key has Korean and Japanese, and the names inside them match the catalog words', () => {
    const keys = Object.keys(koRefB);
    expect(keys.sort()).toEqual(Object.keys(jaRefB).sort());
    for (const lang of ['ko', 'ja'] as const) for (const k of keys) expect(CATALOGS[lang][k], `${lang} ${k}`).toBeTruthy();
    // 영어 화면은 키가 그대로 나온다: 단수 · 복수가 문장 안에서 갈린다
    expect(fill('Moved {n} scene end to the beat. Undo puts them back.', { n: 1 })).toBe('Moved 1 scene end to the beat. Undo puts them back.');
    expect(fill('Moved {n} scene ends to the beat. Undo puts them back.', { n: 3 })).toBe('Moved 3 scene ends to the beat. Undo puts them back.');
    expect(fill(CATALOGS.ko['Moved {n} scene ends to the beat. Undo puts them back.']!, { n: 3 })).toBe('장면 끝 3곳을 비트에 맞췄어요. 되돌리기를 누르면 원래대로 돌아가요.');
    expect(fill(CATALOGS.ko['{n} beats · about {bpm} BPM · from the first {s} seconds of the file']!, { n: 16, bpm: 120, s: 30 })).toBe('파일 앞부분 30초에서 비트 16개를 찾았어요 (약 120 BPM)');
    // 모델 투어 문장은 구성 이름(ctx 'tour layout')을 그대로 쓴다
    for (const lang of ['ko', 'ja'] as const) {
      const c = CATALOGS[lang];
      expect(c['Made as Compact. Auto now picks Walk.'], lang).toContain(c['Compact|tour layout']!);
      expect(c['Made as Compact. Auto now picks Walk.'], lang).toContain(c['Walk|tour layout']!);
      expect(c['Made as Walk. Auto now picks Compact.'], lang).toContain(c['Compact|tour layout']!);
      // 글자 카드 토스트는 카드 이름으로 시작한다
      for (const [card, added] of [['Title card', 'Title card added'], ['Lower third', 'Lower third added'], ['Ending card', 'Ending card added']] as const) expect(c[added], `${lang} ${added}`).toContain(c[card]!);
    }
    // 슬라이드 이동줄: 번호 라벨 <0> 과 나머지 <1> 이 한 문장
    expect(fill(CATALOGS.ko['<0>Slide {n}</0> <1>of {total} · {name}</1>']!, { n: 2, total: 7, name: '2단계' })).toBe('<0>슬라이드 2</0><1>/7 · 2단계</1>');
    // Ending 탭은 장면 이름 Ending과 갈라져 있다
    expect(CATALOGS.ko['Ending|segment']).toBe('엔딩');
  });

  it('one name for each editor, and “Advanced”, “Details” and “Detail” no longer share a word', () => {
    expect([CATALOGS.ko.Quick, CATALOGS.ko.Advanced]).toEqual(['템플릿', '세부 편집']);
    expect([CATALOGS.ja.Quick, CATALOGS.ja.Advanced]).toEqual(['クイック作成', '微調整']);
    for (const lang of ['ko', 'ja'] as const) {
      const c = CATALOGS[lang];
      expect(new Set([c.Advanced, c.Details, c.Detail]).size).toBe(3);
      const words = [c.Advanced, c.Details, c.Detail].flatMap((v) => [...new Set(v!.split(' '))]);
      expect(new Set(words).size, `${lang}: ${words.join(' | ')}`).toBe(words.length);
    }
  });

  it('names the code shows are translated: template, scene and track names, the copy suffix and the unnamed file', () => {
    const names = [
      ...Object.values(TEMPLATES).map((x) => x.name), ...MEDIA_TEMPLATES.map((x) => x.name), ...MEDIA_TEMPLATES.flatMap((x) => x.scenes.map((s) => s.name)),
      'Title', 'Second line', 'Details', 'Work page', 'Exterior', 'Music', ' (copy)', DEVICE_720P_NOTE, 'This browser can make videos up to 720p.',
    ];
    for (const lang of ['ko', 'ja'] as const) {
      const missing = names.filter((n) => !CATALOGS[lang][n]);
      expect(missing, lang).toEqual([]);
    }
  });

  it('scene names: Korean scenes are Korean, template and tab names stay English, and the other screens keep their own word', () => {
    const ctx = (lang: 'ko' | 'ja', s: string, c: string) => CATALOGS[lang][`${s}|${c}`] ?? CATALOGS[lang][s] ?? s; // 웹 t.ctx와 같은 찾기
    const sceneNames = new Set(MEDIA_TEMPLATES.flatMap((x) => x.scenes.map((s) => s.name)));
    const ko = (n: string) => (/^Step \d+$/.test(n) ? '' : ctx('ko', n, 'scene'));
    expect(['Open', 'Timelapse', 'Final', 'Before', 'After', 'Title', 'Whole', 'Last bricks', 'Clip', 'Result', 'Cover'].map(ko)).toEqual(['오프닝', '타임랩스', '마무리', '비포', '애프터', '제목', '전체', '마지막 브릭', '영상', '결과', '표지']);
    expect(CATALOGS.ko['Step 1']).toBe('1단계');
    // 장면 이름이 영어로 남은 곳이 없다 (3D 템플릿 · 사진 템플릿 모두)
    expect([...sceneNames].filter((n) => /^[A-Za-z ]+$/.test(ko(n) || '가')), 'ko scene names left in English').toEqual([]);
    // 템플릿 이름 · 묶음(탭) 이름 · 촬영 안내와 글자 서식의 Before/After · 세그먼트 Ending은 맨 키 그대로
    expect(['Build Timelapse', 'Before & After', 'Final Brick', 'Timelapse', 'Final', 'Before', 'After', 'Free technique', 'Full instructions'].map((k) => CATALOGS.ko[k])).toEqual(['Build Timelapse', 'Before & After', 'Final Brick', 'Timelapse', 'Final', 'Before', 'After', 'Free technique', 'Full instructions']);
    expect([CATALOGS.ko['Ending|segment'], CATALOGS.ja['Ending|segment']]).toEqual(['엔딩', 'エンディング']);
    // 다른 화면의 뜻이 다른 같은 영어: 일본어는 화면마다 자기 말을 쓴다
    expect([['Remove|list', '外す'], ['Remove {name}|list', '{name}を外す'], ['Remove {name}|filter', '{name}を外す'], ['by {name}|collection', '{name}さんのコレクション'], ['Title|sort', 'タイトル順'], ['Uploaded|toast', 'アップロードしました'], ['Updated|status', '更新済み'], ['Today|landing', '今'], ['Exports|parts', 'エクスポート'], ['Result|import', '結果'], ['Linked work|post', '関連作品']].map(([k, v]) => [k, CATALOGS.ja[k!] === v])).toEqual([['Remove|list', true], ['Remove {name}|list', true], ['Remove {name}|filter', true], ['by {name}|collection', true], ['Title|sort', true], ['Uploaded|toast', true], ['Updated|status', true], ['Today|landing', true], ['Exports|parts', true], ['Result|import', true], ['Linked work|post', true]]);
    expect([CATALOGS.ja.Today, CATALOGS.ja.Updated, CATALOGS.ja.Uploaded, CATALOGS.ja['Remove {name}'], CATALOGS.ja['by {name}']]).toEqual(['今日', '更新', 'アップロード済み', '{name}を削除', '{name}の作品']);
    expect([CATALOGS.ja['View|button'], CATALOGS.ja.View, CATALOGS.ja['View in 3D']]).toEqual(['見る', '表示', '3Dで見る']); // 버전 표 버튼은 옆 '3Dで見る'과 맞춘다
    // 모든 ko ctx 키는 ja에도 있다
    for (const k of Object.keys(CATALOGS.ko).filter((x) => x.includes('|'))) expect(CATALOGS.ja[k], k).toBeTruthy();
  });

  it('device wording: Korean says 이 기기, Japanese says このデバイス, and no Media Lab line calls it a phone', () => {
    expect(CATALOGS.ko[DEVICE_720P_NOTE]).toContain('이 기기');
    expect(CATALOGS.ja[DEVICE_720P_NOTE]).toContain('このデバイス');
    for (const k of ['This device can’t make videos', 'This device can make up to 720p', 'Keep this tab open while it works. It can take a few minutes on this device.']) {
      expect(CATALOGS.ko[k]).toContain('이 기기'); expect(CATALOGS.ja[k]).toContain('このデバイス');
    }
    for (const lang of ['ko', 'ja'] as const) {
      // 촬영 안내(media-physical-howto)의 "phone"은 찍는 사람의 폰 카메라라서 "device"로 바꾸지 않는다
      const phones = Object.entries(FILES[lang]).filter(([file]) => file !== 'media-physical-howto').flatMap(([, cat]) => Object.keys(cat)).filter((k) => /\bphones?\b/i.test(k));
      expect(phones).toEqual([]);
    }
  });

  it('every export-check line the API can show has Korean and Japanese', () => {
    const r = runExportChecks({
      aspect: '9:16', durationFrames: 600, fps: 30, requested: { format: 'mp4', quality: '1080p', fps: 30 },
      assets: [{ id: 'a', kind: 'image', status: 'missing', name: '' }], text: [], model: null, audio: { present: true, rightsConfirmed: false },
      capability: { mp4: { max: '720p' }, webm: false, still: true, mobile: true, audio: { mp4: true, webm: false }, reasons: ['mobile'] }, quota: { reached: false },
    });
    const lines = r.items.flatMap((it) => [it.title, it.detail, it.action?.label]).filter((s): s is string => !!s);
    for (const lang of ['ko', 'ja'] as const) expect(lines.filter((s) => !CATALOGS[lang][s]), lang).toEqual([]);
  });

  it('a file without a name gets sentences without {name} — Korean and Japanese put a particle after the name, so no placeholder word can stand in for it', () => {
    const input = (assets: Parameters<typeof runExportChecks>[0]['assets']) => ({
      aspect: '9:16' as const, durationFrames: 600, fps: 30, requested: { format: 'mp4' as const, quality: '1080p' as const, fps: 30 as const }, assets, text: [], model: null, audio: { present: false, rightsConfirmed: false },
      capability: null, quota: { reached: false },
    });
    const clip = { id: 'v', kind: 'video' as const, status: 'ready' as const };
    const cases = [
      [{ id: 'a', kind: 'image' as const, status: 'missing' as const }], [{ id: 'a', kind: 'image' as const, status: 'expired' as const }], [{ id: 'a', kind: 'image' as const, status: 'failed' as const }], [{ id: 'a', kind: 'image' as const, status: 'processing' as const }],
      [{ ...clip, codec: 'hvc1' }], [{ ...clip, codec: 'avc1', width: 7680, height: 4320 }], [{ ...clip, codec: 'V_VP9', trimPastEnd: true }],
    ];
    for (const lang of ['ko', 'ja'] as const) for (const [a, ...rest] of cases) for (const name of ['', 'photo.jpg']) {
      const r = runExportChecks(input([{ ...a!, name }, ...rest.map((x) => ({ ...x, name }))]));
      for (const it of r.items.filter((x) => x.check === 'files')) {
        const lines = [it.title, it.detail, it.action?.label, it.blocker].filter((s): s is string => !!s);
        expect(lines.filter((s) => !CATALOGS[lang][s]), `${lang} ${name || '(no name)'} ${a!.status}`).toEqual([]);
        if (!name) { expect(lines.some((s) => s.includes('{name}')), `${a!.status}: ${lines.join(' | ')}`).toBe(false); expect(it.params).toEqual({}); }
        else expect(it.params).toEqual({ name });
      }
    }
  });

  it('every music line has Korean and Japanese: the “can’t add music” checks, the format note and the per-project limit', () => {
    const noAudio = { mp4: false, webm: false };
    const run = (format: 'mp4' | 'webm', mobile: boolean, audio: { mp4: boolean; webm: boolean }) => runExportChecks({
      aspect: '9:16', durationFrames: 600, fps: 30, requested: { format, quality: '1080p', fps: 30 }, assets: [], text: [], model: null, audio: { present: true, rightsConfirmed: true },
      capability: { mp4: { max: '1080p' }, webm: true, still: true, mobile, audio, reasons: [] },
    });
    const items = [run('mp4', false, noAudio), run('mp4', true, noAudio), run('mp4', false, { mp4: false, webm: true })].flatMap((r) => r.items.filter((it) => it.check === 'browser'));
    expect(items.every((it) => it.state === 'error')).toBe(true);
    const lines = [...items.flatMap((it) => [it.title, it.detail, it.action?.label, it.blocker]), AUDIO_NOTE, AUDIO_FULL].filter((s): s is string => !!s);
    for (const lang of ['ko', 'ja'] as const) expect(lines.filter((s) => !CATALOGS[lang][s]), lang).toEqual([]);
    // “this device” wording follows the 720p note
    expect(CATALOGS.ko['This device can’t add music to videos']).toContain('이 기기');
    expect(CATALOGS.ja['This device can’t add music to videos']).toContain('このデバイス');
  });

  it('every style name and description has Korean and Japanese, and no two styles or templates share a translated name', () => {
    for (const lang of ['ko', 'ja'] as const) {
      expect(STYLES.filter((x) => !CATALOGS[lang][x.description]).map((x) => x.slug), lang).toEqual([]);
      expect(STYLES.filter((x) => !CATALOGS[lang][x.name]).map((x) => x.slug), lang).toEqual([]);
      expect(CATALOGS[lang]['Style|video']).toBeTruthy();
      // 화면에 같이 보이는 이름들이라 번역도 서로 달라야 한다 (예: 템플릿 “간단 구조 쇼케이스”와 스타일)
      const names = [...STYLES.map((x) => x.name), ...MEDIA_TEMPLATES.map((x) => x.name)].map((n) => CATALOGS[lang][n]);
      expect(new Set(names).size, lang).toBe(names.length);
    }
    expect(STYLES.map((x) => CATALOGS.ko[x.name])).toEqual(['프리미엄 제품', '건축 갤러리', '엔지니어링 쇼케이스', '경쾌한 작품', '시네마틱 디오라마', '설명서 미리보기']);
    expect(STYLES.map((x) => CATALOGS.ja[x.name])).toEqual(['プレミアム製品', '建築ギャラリー', 'エンジニアリング・ショーケース', 'ポップな作品', 'シネマティック・ジオラマ', '説明書プレビュー']);
  });

  it('director template names read like the classic four, and the camera keeps its own “Focus shot” key', () => {
    const director = MEDIA_TEMPLATES.filter((x) => x.director).map((x) => x.name);
    // 템플릿 통합 B: Hero Reveal · Detail Shorts · Gallery Walk = 모델 투어 (옛 이름은 옛 프로젝트 안내에만)
    expect(director.map((n) => CATALOGS.ko[n])).toEqual(['모델 투어', '조립 미리보기']);
    expect(director.map((n) => CATALOGS.ja[n])).toEqual(['モデルツアー', '組み立てプレビュー']);
    for (const lang of ['ko', 'ja'] as const) for (const old of ['Detail Shorts', 'Gallery Walk']) expect(CATALOGS[lang][old], `${lang} ${old}`).toBeTruthy();
    for (const lang of ['ko', 'ja'] as const) expect(CATALOGS[lang]['Focus shot'], lang).toBeTruthy();
  });

  it('UI changes for the Korean follow-up (6 items): template scene lines are full sentences in every language, and the new frames keep the name last', () => {
    // 6. 장면 설명: 영어도 문장 꼴(대문자로 시작, 마침표) — ko · ja도 문장 부호로 끝난다. 옛 명사구 키는 남기지 않는다 (저장된 데이터에 이 문구는 없다: 서버가 장면 이름만 저장한다)
    const lines = [...new Set(MEDIA_TEMPLATES.flatMap((x) => x.scenes.map((sc) => sc.summary)))];
    expect(lines.length).toBeGreaterThanOrEqual(30);
    for (const line of lines) {
      expect(/^[A-Z].*\.$/.test(line), line).toBe(true);
      expect(CATALOGS.ko[line], `ko ${line}`).toMatch(/요\.$/);
      expect(CATALOGS.ja[line], `ja ${line}`).toMatch(/。$/);
    }
    for (const lang of ['ko', 'ja'] as const) for (const old of ['the finished model at a three-quarter angle', 'bricks build up', 'a slow turn with the work name', 'the whole photo', 'Quick Create', 'Change in Quick Create', 'In · {name}', 'Out · {name}', 'Loop · {name}', 'Needs {what}']) expect(CATALOGS[lang][old], `${lang} ${old}`).toBeUndefined();
    // 5. 크레딧 칩: 틀 하나 ("Model by {name}") — 이름 자리가 맨 끝이라 조사 문제가 없다
    for (const [k, ko, ja] of [['Model by {name}', '모델 제작: Orion', 'モデル制作: Orion'], ['Technique by {name}', '기법 고안: Orion', 'テクニック考案: Orion']] as const) {
      expect(fill(CATALOGS.ko[k]!, { name: 'Orion' })).toBe(ko); expect(fill(CATALOGS.ja[k]!, { name: 'Orion' })).toBe(ja);
    }
    expect(fill('Model by {name}', { name: 'Name' })).toBe('Model by Name');
    // 1 · 2 · 3. 버튼 · 칸 이름 · 카드 안내는 변수 없는 고정 문구
    expect(CATALOGS.ko.Template).toBe('템플릿'); expect(CATALOGS.ja.Template).toBe('テンプレート');
    for (const k of ['In', 'Out', 'Loop', 'Needs a work name', 'Needs a creator name', 'Needs a part count', 'Needs a work page address']) for (const lang of ['ko', 'ja'] as const) { expect(CATALOGS[lang][k], `${lang} ${k}`).toBeTruthy(); expect(CATALOGS[lang][k]).not.toContain('{'); }
    for (const k of ['In', 'Out', 'Loop']) expect(CATALOGS.ko[k]!.length, k).toBeLessThanOrEqual(8);
  });

  it('the Media Lab public pages carry the LEGO trademark line in Korean and Japanese, and their descriptions do not use LEGO as an adjective', () => {
    const tm = 'LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.';
    for (const lang of ['ko', 'ja'] as const) expect(CATALOGS[lang][tm], lang).toBeTruthy();
    const descriptions = [
      'Turn your brick build into posts and videos: four sizes, backgrounds and angles, rendered in your browser.',
      'Video templates for showing a brick build, sorted by purpose: showcase, build steps, instructions and technical details.',
    ];
    for (const lang of ['ko', 'ja'] as const) {
      expect(descriptions.filter((d) => !CATALOGS[lang][d]), lang).toEqual([]);
      expect(Object.keys(CATALOGS[lang]).filter((k) => /^(Turn your LEGO build|Four templates for showing)/.test(k)), lang).toEqual([]);
    }
  });
});
