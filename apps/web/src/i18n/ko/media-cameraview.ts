// Media Lab Quick "Camera" (ko) — components/media/quick/CameraView.tsx (편집기 D10 · CAM01~07 · CAMM01~04)
// 이미 있는 것(Camera · Auto · Done · Angle · Height · Distance · Fit model · Fill the frame · Whole model · Reset to auto · Keyframes …)은 그대로 쓴다
import type { Catalog } from '..';

export const mediaCameraView: Catalog = {
  'Custom|camera': '직접 정함',
  // Details › Camera
  'Start view': '시작 시점', 'End view': '끝 시점',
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
  'Edit the {view}': '{view} 고치기',
  'Cut to place the camera for': '카메라를 정할 컷',
  'Cut {n} · {name} · {sec} s': '컷 {n} · {name} · {sec}초',
  'Open in Fine-tune': '세부 편집에서 열기',
  'Use Quick camera': '간편 카메라 쓰기',
  // 시점 편집
  'Cut {n} · {name} · {view}': '컷 {n} · {name} · {view}',
  'Back to Make it yours': '나만의 영상으로 돌아가기',
  'Cut {n} · {name} · {from} to {to} s': '컷 {n} · {name} · {from}~{to}초',
  'View to edit': '고칠 시점',
  'Zoom to a detail': '디테일 확대',
  // 미리보기
  'Camera: Needs a look': '카메라: 확인이 필요해요',
  'Edit camera': '카메라 고치기',
  'Between your start and end views the camera passes through the model, so this cut uses Auto for now. Change one of the views, or press Reset to auto.':
    '시작과 끝 시점 사이에서 카메라가 모델 속을 지나가서 이 컷은 지금 자동으로 움직여요. 두 시점 중 하나를 바꾸거나 자동으로 되돌리기를 누르세요.',
  'Between your start and end views the model leaves the frame, so this cut uses Auto for now. Change one of the views, or press Reset to auto.':
    '시작과 끝 시점 사이에서 모델이 화면 밖으로 나가서 이 컷은 지금 자동으로 움직여요. 두 시점 중 하나를 바꾸거나 자동으로 되돌리기를 누르세요.',
  // 모델 버전 바꾸기 확인 (model-swap cameraPaths)
  'unit:camera cut to check': '확인할 카메라 컷 {n}개',
  'The detail these cuts zoom to isn’t in the new version, so they use Auto until you pick another detail.': '이 컷들이 확대하는 디테일이 새 버전에 없어서, 다른 디테일을 고를 때까지 자동으로 움직여요.',
};
