// Media Lab Quick "Camera" (ko) — components/media/quick/CameraView.tsx (편집기 D10 · CAM01~07 · CAMM01~04)
// 이미 있는 것(Camera · Auto · Done · Angle · Height · Distance · Fit model · Fill the frame · Whole model · Reset to auto · Keyframes …)은 그대로 쓴다
import type { Catalog } from '..';

export const mediaCameraView: Catalog = {
  // 각도 · 높이
  '{n}° front': '정면 {n}°', '{n}° back': '뒤 {n}°', '{n}° left': '왼쪽 {n}°', '{n}° right': '오른쪽 {n}°',
  '{n}° above': '위 {n}°', '{n}° below': '아래 {n}°', 'level|camera height': '눈높이',
  'above|camera height': '위', 'below|camera height': '아래',
  'Front|camera side': '정면', 'Back|camera side': '뒤', 'Left|camera side': '왼쪽', 'Right|camera side': '오른쪽',
  'Small': '작게', 'Large': '크게', '{n}%': '{n}%',
  'Custom|camera': '직접 정함',
  // Details › Camera
  'Start view': '시작 시점', 'End view': '끝 시점',
  'Set in Fine-tune': '세부 편집에서 정함',
  'Inside the model': '모델 안',
  'Auto · whole model': '자동 · 모델 전체',
  '{name} · close': '{name} · 가까이',
  'The camera needs a 3D model. This video uses photos, so there is nothing to aim. Add a model in Fine-tune to use it.':
    '카메라는 3D 모델이 있어야 쓸 수 있어요. 이 영상은 사진으로 만들어서 비출 모델이 없어요. 쓰려면 세부 편집에서 모델을 넣어 주세요.',
  'Reading your model… Until it’s ready every cut uses Auto.': '모델을 읽고 있어요… 준비될 때까지 모든 컷은 자동으로 움직여요.',
  'You edited this cut’s camera in Fine-tune, so Quick leaves it as it is.': '이 컷의 카메라는 세부 편집에서 고쳤어요. 그래서 여기서는 그대로 둬요.',
  'At this distance the camera is inside the model, so this cut uses Auto for now. Move farther, or press Fit model.':
    '이 거리에서는 카메라가 모델 안에 있어서 이 컷은 지금 자동으로 움직여요. 더 멀리 두거나 모델 맞추기를 누르세요.',
  'From here the model would leave the frame, so this cut uses Auto for now. Press Fit model to bring it back.':
    '이 위치에서는 모델이 화면 밖으로 나가서 이 컷은 지금 자동으로 움직여요. 모델 맞추기를 누르면 다시 보여요.',
  '{name} is turned off in Detail spots, so this cut uses Auto for now. Turn it on, or pick another detail.':
    '디테일 장면의 {name} 스위치가 꺼져 있어서 이 컷은 지금 자동으로 움직여요. 스위치를 켜거나 다른 디테일을 고르세요.',
  '{name} isn’t in Detail spots anymore, so this cut uses Auto for now. Pick another detail.':
    '디테일 장면에 {name} 항목이 더 이상 없어서 이 컷은 지금 자동으로 움직여요. 다른 디테일을 고르세요.',
  'You placed both views. The camera glides from the start view to the end view.': '시작과 끝 시점을 모두 정했어요. 카메라가 시작 시점에서 끝 시점까지 부드럽게 움직여요.',
  'You placed the start view. The end follows Auto until you change it.': '시작 시점을 정했어요. 끝 시점은 바꾸기 전까지 자동을 따라요.',
  'You placed the end view. The start follows Auto until you change it.': '끝 시점을 정했어요. 시작 시점은 바꾸기 전까지 자동을 따라요.',
  'Auto frames the model for you. Click a view, or drag the preview, to place the camera yourself.':
    '자동으로 모델이 잘 보이게 맞춰 줘요. 직접 정하려면 시점 그림을 누르거나 미리보기를 끌어 보세요.',
  'Edit the {view}': '{view} 고치기',
  'The model reaches outside the Reels safe area. This is only a guide.': '모델이 릴스 안전 영역 밖까지 나가 있어요. 참고용 안내일 뿐이에요.',
  'Model looks small?': '모델이 작아 보이나요?',
  'Make it bigger': '크게 보기',
  'Fills {w}% of the width and {h}% of the height.': '화면 가로의 {w}%, 세로의 {h}%를 차지해요.',
  'A tall model hits the height limit first, so Fill the frame grows it until its top and bottom reach the margin.':
    '키 큰 모델은 세로가 먼저 끝에 닿아요. 화면 채우기를 누르면 위아래가 여백에 닿을 때까지 키워요.',
  'Cut to place the camera for': '카메라를 정할 컷',
  'Cut {n} · {name} · {sec} s': '컷 {n} · {name} · {sec}초',
  'Open in Fine-tune': '세부 편집에서 열기',
  'Use Quick camera': '간편 카메라 쓰기',
  // 시점 편집
  'Too close: the camera is inside the model.': '너무 가까워요. 카메라가 모델 안에 있어요.',
  'Zoomed to {name} · the detail fills {w}% of the width and {h}% of the height.': '{name} 확대 · 디테일이 화면 가로의 {w}%, 세로의 {h}%를 차지해요.',
  '{size} · the model fills {w}% of the width and {h}% of the height.': '{size} · 모델이 화면 가로의 {w}%, 세로의 {h}%를 차지해요.',
  'The model fills {w}% of the width and {h}% of the height.': '모델이 화면 가로의 {w}%, 세로의 {h}%를 차지해요.',
  'Cut {n} · {name} · {view}': '컷 {n} · {name} · {view}',
  'Back to Make it yours': '나만의 영상으로 돌아가기',
  'Cut {n} · {name} · {from} to {to} s': '컷 {n} · {name} · {from}~{to}초',
  'View to edit': '고칠 시점',
  'Model size in frame': '화면 속 모델 크기',
  'Zoom to a detail': '디테일 확대',
  'Place the camera': '카메라 위치',
  '{n}% of the width': '가로의 {n}%',
  'Farther': '멀리', 'Closer': '가까이',
  // 미리보기
  'Editing start view': '시작 시점 고치는 중', 'Editing end view': '끝 시점 고치는 중',
  'Size {n}%': '크기 {n}%',
  'Detail · {name}': '디테일 · {name}',
  'Angle {a}': '각도 {a}', 'Height {h}': '높이 {h}',
  '{name} {n}% wide': '{name} 가로 {n}%',
  'Fills {w}% wide · {h}% tall': '가로 {w}% · 세로 {h}%',
  'Drag to turn · Pinch to zoom': '끌어서 돌리기 · 두 손가락을 벌려 확대',
  'Drag to turn · Scroll to zoom': '끌어서 돌리기 · 스크롤해서 확대',
  'Two fingers to pan': '두 손가락으로 옮기기',
  'Shift+drag to pan · Double-click to fit': 'Shift+끌기로 옮기기 · 두 번 눌러 맞추기',
  'Camera tools': '카메라 도구',
  'Turn|camera tool': '돌리기', 'Move|camera tool': '옮기기',
  'Camera: Custom': '카메라: 직접 정함', 'Camera: Keyframes': '카메라: 키프레임', 'Camera: Needs a look': '카메라: 확인이 필요해요',
  'Drag the preview to place the camera': '미리보기를 끌어 카메라를 정하세요',
  'Edit camera': '카메라 고치기',
  'Between your start and end views the camera passes through the model, so this cut uses Auto for now. Change one of the views, or press Reset to auto.':
    '시작과 끝 시점 사이에서 카메라가 모델 속을 지나가서 이 컷은 지금 자동으로 움직여요. 두 시점 중 하나를 바꾸거나 자동으로 되돌리기를 누르세요.',
  'Between your start and end views the model leaves the frame, so this cut uses Auto for now. Change one of the views, or press Reset to auto.':
    '시작과 끝 시점 사이에서 모델이 화면 밖으로 나가서 이 컷은 지금 자동으로 움직여요. 두 시점 중 하나를 바꾸거나 자동으로 되돌리기를 누르세요.',
  // 모델 버전 바꾸기 확인 (model-swap cameraPaths)
  'unit:camera cut to check': '확인할 카메라 컷 {n}개',
  'The detail these cuts zoom to isn’t in the new version, so they use Auto until you pick another detail.': '이 컷들이 확대하는 디테일이 새 버전에 없어서, 다른 디테일을 고를 때까지 자동으로 움직여요.',
};
