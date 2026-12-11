// Media Lab Quick "Camera path" (ko) — components/media/quick/CameraPath.tsx · QuickPreview 지도 (편집기 D9 · ED13~ED17)
// 쪽 이름(Front|side 등) · From · To · Height · Auto · Whole model은 이미 있는 것을 쓴다
import type { Catalog } from '..';

export const mediaCamera: Catalog = {
  'Camera path': '카메라 경로',
  'Set by you': '직접 정함',
  'Needs a look|camera': '확인이 필요해요',
  'Cut to steer': '카메라를 정할 컷',
  'Cut {n} · {name}': '컷 {n} · {name}',
  'Camera path · Cut {n}': '카메라 경로 · 컷 {n}',
  // 높이: 단추 이름 · 짧은 이름(“오른쪽, 위”) · 문장 속 이름
  'Above|height': '위', 'Level|height': '눈높이', 'Below|height': '아래',
  'above|height': '위', 'level|height': '눈높이', 'below|height': '아래',
  '{side}, {height}': '{side}, {height}',
  'front|where': '앞', 'right|where': '오른쪽', 'back|where': '뒤', 'left|where': '왼쪽',
  'a little above': '조금 위', 'at eye level': '눈높이', 'a little below': '조금 아래',
  'Starts from the {side}, {height}.': '{side} {height}에서 시작해요.',
  'Auto picks where it starts.': '시작은 자동으로 정해요.',
  'Ends close on {name}.': '{name} 가까이에서 끝나요.',
  'Ends on the whole model.': '모델 전체가 보이며 끝나요.',
  'Auto picks where it ends.': '끝은 자동으로 정해요.',
  'The dotted path in the preview shows the move.': '미리보기의 점선이 움직임을 보여 줘요.',
  'Auto picks where the camera starts and where it ends for this cut. Set From and To only if you want to steer it.':
    '이 컷에서 카메라가 어디서 시작해 어디서 끝날지 자동으로 정해요. 직접 정하고 싶을 때만 시작과 끝을 고르세요.',
  'Reset to auto': '자동으로 되돌리기',
  'Use auto': '자동으로',
  'Changes apply right away': '바로 반영돼요',
  'Start from|camera': '시작 위치',
  'Where the camera begins, looking at the model from above.': '카메라가 시작하는 곳이에요. 모델을 위에서 내려다본 배치예요.',
  'End on': '끝나는 곳',
  'Where the camera finishes. Details come from Detail spots.': '카메라가 끝나는 곳이에요. 디테일은 디테일 장면에서 가져와요.',
  'Detail spot': '디테일 장면',
  'Detail spot · off': '디테일 장면 · 꺼짐',
  'Suggested: {name}': '추천: {name}',
  '{name}, off': '{name}, 꺼짐',
  '{name} is turned off in Detail spots, so this cut uses Auto for now. Turn {name} on, or pick another end.':
    '디테일 장면의 {name} 스위치가 꺼져 있어서 이 컷은 지금 자동으로 움직여요. 스위치를 켜거나 다른 끝을 고르세요.',
  'Turn {name} on': '{name} 켜기',
  '{name} isn’t in Detail spots anymore, so this cut uses Auto for now. Pick another end.':
    '디테일 장면에 {name} 항목이 더 이상 없어서 이 컷은 지금 자동으로 움직여요. 다른 끝을 고르세요.',
  'From here the camera would go inside the model, so this cut uses Auto for now. Pick another start or height.':
    '이 위치에서는 카메라가 모델 안으로 들어가서 이 컷은 지금 자동으로 움직여요. 다른 시작 위치나 높이를 고르세요.',
  'With this path the model would leave the frame, so this cut uses Auto for now. Pick another start or end.':
    '이 경로로는 모델이 화면 밖으로 나가서 이 컷은 지금 자동으로 움직여요. 다른 시작이나 끝을 고르세요.',
  'This cut has camera keyframes from Fine-tune. They decide the camera here.': '이 컷에는 세부 편집에서 만든 카메라 키프레임이 있어요. 여기서는 키프레임대로 움직여요.',
  'Camera paths need a 3D model. This video uses photos, so there is nothing to aim. Add a model in Fine-tune to use it.':
    '카메라 경로는 3D 모델이 있어야 쓸 수 있어요. 이 영상은 사진으로 만들어서 비출 모델이 없어요. 쓰려면 세부 편집에서 모델을 넣어 주세요.',
  'Reading your model… Camera paths unlock when it is ready. Until then every cut uses Auto.':
    '모델을 읽고 있어요… 준비되면 카메라 경로를 고를 수 있어요. 그때까지 모든 컷은 자동으로 움직여요.',
  // 미리보기
  'Camera: Auto': '카메라: 자동',
  'Start · {where}': '시작 · {where}',
  'End · {name}': '끝 · {name}',
  'F|map': '앞', 'B|map': '뒤', 'L|map': '좌', 'R|map': '우',
  // 템플릿 바꾸기 알림 (switch-summary)
  'your camera paths': '내 카메라 경로',
  'your camera paths (back to Auto)': '내 카메라 경로(자동으로 돌아감)',
  // 모델 버전 바꾸기 확인 (model-swap cameraPaths)
  'unit:broken camera path': '쓸 수 없게 되는 카메라 경로 {n}개',
  'Their end detail isn’t in the new version, so those cuts use Auto until you pick another end.': '끝으로 고른 디테일이 새 버전에 없어서, 다른 끝을 고를 때까지 그 컷은 자동으로 움직여요.',
  'Locked by keyframes': '키프레임으로 고정됨',
};
