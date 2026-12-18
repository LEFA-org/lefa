// 뷰어의 카메라: 평소에는 PerspectiveCamera와 한 글자도 다르지 않고, Photo Mode가 직교로 바꾸면 같은 카메라 객체가 직교 투영 행렬을 쓴다.
// 객체를 바꿔 끼우지 않는 까닭: OrbitControls · IdBuffer · LensPipeline · Media Lab(viewer.camera)이 모두 이 객체 하나를 잡고 있다.
// 직교의 확대(휠)는 보는 점까지의 거리로 — OrbitControls가 원근 카메라로 알고 dolly하면 보이는 높이가 따라 바뀐다 (viewer.syncOrtho)
import { Matrix4, PerspectiveCamera } from 'three';
import { orthoExtents } from './photo';

export class PhotoCamera extends PerspectiveCamera {
  /** null이면 원근 (three의 PerspectiveCamera 그대로). 숫자면 세로 절반이 이 값인 직교 */
  orthoHalfHeight: number | null = null;
  /** 직교일 때 렌더러가 보는 isOrthographicCamera (조명의 시선 방향이 화소마다가 아니라 늘 같다). OrbitControls는 이 값을 보지 않게 그리는 동안만 켠다 */
  isOrthographicCamera = false;

  override updateProjectionMatrix() {
    // 생성자(super)가 부를 때는 아직 필드가 없다 — 비어 있으면 원근
    if (!this.orthoHalfHeight) { super.updateProjectionMatrix(); return; }
    const near = -this.far * 0.5; // 직교는 카메라 뒤의 것도 그린다 (화면 안에서 가까이 가도 모델이 잘리지 않게)
    const e = orthoExtents(this.orthoHalfHeight / this.zoom, this.aspect, near, this.far);
    let { left, right, top, bottom } = e;
    const view = this.view;
    if (view !== null && view.enabled) {
      // three OrthographicCamera와 같은 식: 전체 화면 중 (offsetX, offsetY, width, height) 조각
      const scaleW = (right - left) / view.fullWidth, scaleH = (top - bottom) / view.fullHeight;
      left += scaleW * view.offsetX; right = left + scaleW * view.width;
      top -= scaleH * view.offsetY; bottom = top - scaleH * view.height;
    }
    (this.projectionMatrix as Matrix4).makeOrthographic(left, right, top, bottom, near, this.far, this.coordinateSystem);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}
