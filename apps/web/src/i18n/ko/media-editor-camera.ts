// Media Lab v2 편집기 · Camera · Model 패널과 타임라인 Camera · Model 줄 (ko) — components/media/editor/{CameraPanel,ModelPanel,motion-ui,Timeline}
import type { Catalog } from '..';

export const mediaEditorCamera: Catalog = {
  // Camera (MLE02)
  Preset: '프리셋', Dolly: '다가가기', Pan: '옆으로', 'Fly-through': '날아 지나가기',
  'Starts from a safe frame around the whole model.': '모델 전체가 화면에 들어오는 자리에서 시작해요.',
  'Keyframes edited. Pick a preset to start over from a safe frame.': '키프레임을 고쳤어요. 프리셋을 고르면 안전한 화면에서 다시 시작해요.',
  'Pose at {time}': '{time}의 카메라', Target: '바라보는 곳', 'Field of view': '시야각', Easing: '움직임 곡선',
  'Model centre': '모델 가운데', 'Top of the model': '모델 꼭대기', 'Base of the model': '모델 바닥', 'Custom point': '직접 고른 곳',
  'Studs from the model centre: across, up, towards you.': '모델 가운데에서 스터드 단위: 가로, 위, 앞쪽.',
  'How the camera moves from this keyframe to the next.': '이 키프레임에서 다음 키프레임까지 카메라가 움직이는 방식이에요.',
  'Changing the pose here adds a keyframe at the playhead.': '여기서 카메라를 바꾸면 재생 위치에 키프레임이 생겨요.',
  'Part of the model is outside the frame here.': '여기서는 모델 일부가 화면 밖으로 나가요.',
  'Field of view is {min}° to {max}°.': '시야각은 {min}°에서 {max}°까지예요.',
  Linear: '일정하게', 'Ease in': '천천히 시작', 'Ease out': '천천히 멈춤', 'Ease in-out': '천천히 시작하고 멈춤',
  Keyframes: '키프레임', End: '끝', Middle: '가운데', 'Keyframe {n}': '키프레임 {n}',
  'Previous keyframe': '이전 키프레임', 'Next keyframe': '다음 키프레임', 'Add keyframe at playhead': '재생 위치에 키프레임 더하기',
  'Delete keyframe at {time}': '{time} 키프레임 지우기', '{name} at {time}. Alt and arrow keys move it.': '{time}의 {name}. Alt와 화살표 키로 옮겨요.',
  'A camera needs at least one keyframe.': '카메라에는 키프레임이 하나는 있어야 해요.',
  'Scene {n} · keyframe {i} of {count}': '장면 {n} · 키프레임 {count}개 중 {i}번째', 'Scene {n} · {count} keyframes': '장면 {n} · 키프레임 {count}개',
  'Scene {n} is a photo scene. Photos get a gentle zoom instead of a camera move.': '장면 {n}은 사진 장면이에요. 사진은 카메라가 움직이는 대신 천천히 확대돼요.',
  // Model animation (MLE03)
  'Model animation': '모델 애니메이션', 'Animations in scene {n}': '장면 {n}의 애니메이션', 'No model animation in this scene yet.': '이 장면에는 아직 모델 애니메이션이 없어요.',
  'Add animation': '애니메이션 더하기', 'Delete animation': '애니메이션 지우기', Assemble: '조립',
  'Uses your model’s build steps: {n} steps found.': '모델의 조립 단계를 써요: {n}단계를 찾았어요.', 'Uses your model’s build steps.': '모델의 조립 단계를 써요.',
  'This file has no build steps, so bricks land in a random order.': '이 파일에는 조립 단계가 없어서 브릭이 무작위 순서로 놓여요.',
  'Bricks land from the bottom up.': '브릭이 아래에서 위로 놓여요.', 'Bricks land in a random order. Change the seed for another order.': '브릭이 무작위 순서로 놓여요. 시드를 바꾸면 순서가 달라져요.',
  'Parts move apart and come back.': '부품이 펼쳐졌다가 돌아와요.', 'The chosen parts stay bright while the rest dims.': '고른 부품은 밝게 두고 나머지는 어둡게 해요.',
  'Pick which parts to highlight.': '강조할 부품을 고르세요.',
  Timing: '시간', 'Starts at': '시작', 'Seconds from the start of the scene.': '장면 시작부터의 초예요.',
  'Whole model': '모델 전체', 'Sub-model: {name}': '서브모델: {name}', 'Parts from step {n}': '{n}단계 부품', 'Chosen parts': '고른 부품',
  Order: '순서', 'By build step': '조립 단계 순', Random: '무작위', 'Bottom to top': '아래에서 위로',
  'From above': '위에서', 'From below': '아래에서', 'From the left': '왼쪽에서', 'From the right': '오른쪽에서', 'From the front': '앞에서', 'From the back': '뒤에서', Outward: '바깥으로',
  Distance: '거리', studs: '스터드', 'Dim the rest': '나머지 어둡게', 'Random seed': '무작위 시드',
  'At the end': '끝에서', 'Every brick returns to its original place, so the model is never changed.': '모든 브릭이 원래 자리로 돌아와서 모델은 바뀌지 않아요.',
  'Scene {n} is a photo scene. Model animation needs a 3D scene.': '장면 {n}은 사진 장면이에요. 모델 애니메이션은 3D 장면에서만 돼요.',
  'That doesn’t fit inside this scene.': '이 장면 안에 들어가지 않아요.',
  // 타임라인 Camera · Model 줄
  'Camera for scene {n}: {name}': '장면 {n}의 카메라: {name}', 'Camera keyframe {i} of {count}, {time}': '카메라 키프레임 {count}개 중 {i}번째, {time}',
  '{name}, {from} to {to}': '{name}, {from}부터 {to}까지',
};
