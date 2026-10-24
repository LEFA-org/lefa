import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { LDrawLoader } from 'three/examples/jsm/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/examples/jsm/materials/LDrawConditionalLineMaterial.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { webglAvailable } from './ModelViewer';
import './build.css';

/**
 * Step-by-step 3D (PRD S7 ECO-05). Unlike ModelViewer the model is not merged: each top-level
 * reference of the main model stays its own object, so step N shows exactly the references of
 * steps 1…N (counts come from the server's validated step graph). Parts added in the current step
 * get an outline. If the loaded model does not line up with the step counts, the viewer gives up
 * and the parent falls back to the PDF — it never shows a guessed step.
 */
export default function StepViewer({ url, refs, step, onError }: { url: string; refs: number[]; step: number; onError?: (message: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('3D 단계를 불러오는 중…');
  const apply = useRef<(step: number) => void>(() => {});
  const refsKey = refs.join(',');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!webglAvailable()) { onError?.('이 브라우저에서는 3D(WebGL)를 쓸 수 없어요.'); return; }
    let disposed = false;
    let frame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 1, 100000);
    let controls: OrbitControls | null = null;
    const helpers: THREE.BoxHelper[] = [];
    const counts = refsKey.split(',').map(Number);

    const fail = (message: string) => { if (!disposed) { setStatus(''); onError?.(message); } };
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      fail('3D 화면을 만들 수 없어요 (WebGL 초기화 실패).');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('3D 화면이 중단됐어요 (그래픽 메모리 부족).'); });
    scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(1, 2, 1.5);
    scene.add(sun);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.screenSpacePanning = true;

    const resize = () => {
      if (!renderer) return;
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    const loop = () => { frame = requestAnimationFrame(loop); controls?.update(); renderer?.render(scene, camera); };

    (async () => {
      try {
        const loader = new LDrawLoader();
        loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
        loader.setPartsLibraryPath('');
        await loader.preloadMaterials('/api/v1/ldraw/LDConfig.ldr');
        const model = await loader.loadAsync(url);
        if (disposed) return;
        const pieces = model.children.filter((c) => (c as THREE.Group).isGroup);
        const expected = counts.reduce((a, b) => a + b, 0);
        if (pieces.length !== expected) {
          fail(`3D 모델의 부품 배치(${pieces.length})가 단계 데이터(${expected})와 맞지 않아 설명서로 보여 드려요.`);
          return;
        }
        model.rotation.x = Math.PI; // LDraw is Y-down
        scene.add(model);
        model.updateMatrixWorld(true);
        // Frame the finished model once, so the camera does not jump between steps.
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const radius = Math.max(size.x, size.y, size.z) || 100;
        const dist = radius / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 1.6;
        camera.position.copy(center).add(new THREE.Vector3(dist * 0.7, dist * 0.55, dist * 0.8));
        camera.near = Math.max(0.1, dist / 100);
        camera.far = dist * 20;
        camera.updateProjectionMatrix();
        controls!.target.copy(center);
        controls!.update();

        apply.current = (n: number) => {
          const until = counts.slice(0, n).reduce((a, b) => a + b, 0);
          const from = until - (counts[n - 1] ?? 0);
          pieces.forEach((p, i) => { p.visible = i < until; });
          helpers.splice(0).forEach((h) => { scene.remove(h); h.dispose(); });
          for (const p of pieces.slice(from, until)) {
            const h = new THREE.BoxHelper(p, 0xf5a700);
            scene.add(h);
            helpers.push(h);
          }
        };
        apply.current(step);
        setStatus('');
        loop();
      } catch {
        fail('3D 모델을 해석하지 못했어요.');
      }
    })();

    return () => {
      disposed = true;
      apply.current = () => {};
      cancelAnimationFrame(frame);
      ro.disconnect();
      controls?.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      renderer?.dispose();
      renderer?.domElement.remove();
    };
    // `step` is applied by the effect below; reloading the model per step would be wasteful.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, refsKey, onError]);

  useEffect(() => { apply.current(step); }, [step]);

  return (
    <div className="bld-viewer" ref={host} role="img" aria-label={`${step}단계까지 조립된 3D 모델 (드래그로 회전, 휠·핀치로 확대)`}>
      {status && <div className="bld-viewer__overlay" aria-live="polite">{status}</div>}
      {!status && <span className="bld-viewer__hint">노란 상자 = 이번 단계에 넣는 부품</span>}
    </div>
  );
}
