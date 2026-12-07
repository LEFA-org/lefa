// Media Lab v2 · 영상 연출: 디렉터 템플릿 · 디테일 고르기 (ko) — media-scene/templates(디렉터 레시피) · components/media/quick/DetailSpots · routes/studio-media-project-quick
import type { Catalog } from '..';

export const mediaDirector: Catalog = {
  // 템플릿
  'Hero Reveal': '히어로 공개',
  'The model first, two details, then the other side.': '먼저 작품을, 다음엔 디테일 두 곳, 마지막엔 반대쪽을 보여 줘요.',
  'Opens on the finished model at its best angle, shows its name on a low silhouette, cuts close to two details, then returns to the other side and ends on your name. Hard cuts, small camera moves.':
    '완성된 작품을 가장 좋은 각도에서 보여 주며 시작하고, 낮은 실루엣 위에 이름을 띄운 뒤 디테일 두 곳을 가까이 보여 줘요. 그다음 반대쪽으로 돌아와 만든 사람의 이름으로 끝나요. 장면은 바로 넘어가고 카메라는 조금만 움직여요.',
  'Detail Shorts': '디테일 쇼츠',
  'Three details, then the whole model.': '디테일 세 곳 다음에 작품 전체를 보여 줘요.',
  'Three quick close-ups of the details that stand out, then the whole model with its part count, and an ending with your name. Made for short vertical videos.':
    '눈에 띄는 디테일 세 곳을 짧게 가까이 보여 주고, 부품 수와 함께 작품 전체를 보여 준 뒤 만든 사람의 이름으로 끝나요. 짧은 세로 영상에 맞춰 만들었어요.',
  'Gallery Walk': '갤러리 워크',
  'Front, sides and details of a building.': '건물의 앞면과 옆면, 디테일을 차례로 보여 줘요.',
  'For buildings and dioramas: the whole silhouette, the front and its size, a main area, the far side, a close detail and a wide view, then the work name and your name.':
    '건물과 디오라마에 맞춘 템플릿이에요. 전체 실루엣, 앞면과 크기, 주요 부분, 반대쪽, 가까운 디테일, 넓은 전경을 보여 준 뒤 작품 이름과 만든 사람의 이름으로 끝나요.',
  'Assembly Preview': '조립 미리보기',
  'The real build steps, start to finish.': '실제 조립 단계를 처음부터 끝까지 보여 줘요.',
  'The finished model, then its base, the middle steps and the last steps in the real build order from your file, and the finished model again. Only for files with build steps.':
    '완성된 작품을 보여 준 뒤 파일에 있는 실제 조립 순서대로 바닥, 중간 단계, 마지막 단계를 보여 주고 다시 완성된 모습으로 돌아와요. 조립 단계가 있는 파일에서만 쓸 수 있어요.',
  // 장면
  Hero: '첫 장면', Silhouette: '실루엣', 'Detail 1': '디테일 1', 'Detail 2': '디테일 2', 'Detail 3': '디테일 3', 'Other side': '반대쪽', Ending: '마무리',
  'Front and size': '앞면과 크기', 'Far side': '뒷면', 'Wide view': '넓게 보기', 'Finished model': '완성된 모습', Base: '바닥', 'Last steps': '마지막 단계',
  'the finished model at a three-quarter angle': '완성된 작품을 비스듬한 각도에서',
  'a low angle with the work name': '낮은 각도에서 작품 이름과 함께',
  'close on the first detail': '첫 번째 디테일을 가까이',
  'close on a second detail': '두 번째 디테일을 가까이',
  'the opposite three-quarter with the part count': '반대쪽 비스듬한 각도에서 부품 수와 함께',
  'the whole model, the work name and your name': '작품 전체와 작품 이름, 만든 사람의 이름',
  'the detail that stands out most': '가장 눈에 띄는 디테일',
  'a second detail': '두 번째 디테일',
  'a third detail': '세 번째 디테일',
  'back to the whole model with the part count': '부품 수와 함께 작품 전체로 돌아오기',
  'the work name and your name': '작품 이름과 만든 사람의 이름',
  'the whole model from the front': '앞에서 본 작품 전체',
  'a straight front view with the name and size': '정면에서 이름과 크기와 함께',
  'a main area up close': '주요 부분을 가까이',
  'the back of the model': '작품의 뒷면',
  'a second area up close': '다른 부분을 가까이',
  'the whole model from higher up': '조금 높은 곳에서 본 작품 전체',
  'the finished model with the work name': '작품 이름과 함께 완성된 모습',
  'the first steps': '처음 단계들',
  'the middle steps in order': '중간 단계들을 순서대로',
  'the last steps': '마지막 단계들',
  'the other side with the part count': '부품 수와 함께 반대쪽',
  // 필요한 것
  'Submodels or build steps': '서브모델이나 조립 단계',
  'Details are picked from them. Without them, the video shows the whole model.': '여기서 디테일을 골라요. 없으면 영상은 작품 전체만 보여 줘요.',
  'With photos only, the details are skipped and each photo gets a gentle zoom.': '사진만 있으면 디테일 장면은 빠지고, 사진마다 천천히 확대해요.',
  'Photos alone can’t show build steps.': '사진만으로는 조립 단계를 보여 줄 수 없어요.',
  'Only offered when the file has real build steps. The order is never made up.': '파일에 실제 조립 단계가 있을 때만 고를 수 있어요. 순서를 지어내지 않아요.',
  'That template isn’t available for this purpose.': '이 목적에는 그 템플릿을 쓸 수 없어요.',
  // 카메라
  Focus: '디테일 보기',
  // Quick Create · 디테일 고르기
  'Detail spots': '디테일',
  'Detail {n}': '디테일 {n}',
  'Group {n}': '묶음 {n}',
  'No detail picked': '고른 디테일이 없어요',
  Swap: '바꾸기',
  'Swap {name}': '{name} 바꾸기',
  'This model has no submodels or build steps to pick details from, so the video shows the whole model.': '이 모델에는 디테일을 고를 서브모델이나 조립 단계가 없어서 영상은 작품 전체만 보여 줘요.',
  'Close-ups of parts of your model. Turn one off to skip its scene. Details never get text on top.': '작품의 일부를 가까이 보여 주는 장면이에요. 끄면 그 장면은 빠져요. 디테일 위에는 글자를 올리지 않아요.',
  'Choose a detail': '디테일 고르기',
  'Picked from the submodels or build steps in your file. The best scored come first.': '파일의 서브모델이나 조립 단계에서 골랐어요. 점수가 높은 것부터 보여 줘요.',
  'Details to choose from': '고를 수 있는 디테일',
  'Already in the video': '이미 영상에 있어요',
  'Needs build steps in the file': '파일에 조립 단계가 있어야 해요',
};
