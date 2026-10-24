'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { LDrawLoader } from 'three/examples/jsm/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/examples/jsm/materials/LDrawConditionalLineMaterial.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LDrawUtils } from 'three/examples/jsm/utils/LDrawUtils.js';
import './build.css';

/** True when a WebGL context can be created (cheap probe, context released immediately). */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/**
 * Packed-LDraw 3D viewer (BLD-06). The server sends one self-contained MPD (model + every library
 * part it needs), so the browser never crawls a parts library. Rotate / zoom / pan via OrbitControls.
 * Any failure (no WebGL, parse error, lost context) is reported to the parent, which keeps the
 * gallery and instructions usable.
 */
export default function ModelViewer({ url, onError }: { url: string; onError?: (message: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<string>('3D 모델을 불러오는 중…');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!webglAvailable()) {
      onError?.('이 브라우저에서는 3D(WebGL)를 쓸 수 없어요.');
      return;
    }
    let disposed = false;
    let frame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 1, 100000);
    let controls: OrbitControls | null = null;
    let model: THREE.Object3D | null = null;

    const fail = (message: string) => {
      if (disposed) return;
      setStatus('');
      onError?.(message);
    };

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
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const loop = () => {
      frame = requestAnimationFrame(loop);
      controls?.update();
      renderer?.render(scene, camera);
    };

    (async () => {
      try {
        const loader = new LDrawLoader();
        loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
        loader.setPartsLibraryPath('');
        await loader.preloadMaterials('/api/v1/ldraw/LDConfig.ldr');
        const group = await loader.loadAsync(url, (e) => {
          if (e.lengthComputable && !disposed) setStatus(`3D 모델을 불러오는 중… ${Math.round((e.loaded / e.total) * 100)}%`);
        });
        if (disposed) return;
        // Merge parts by material → far fewer draw calls on large models / low-end mobile.
        model = LDrawUtils.mergeObject(group);
        model.rotation.x = Math.PI; // LDraw is Y-down
        scene.add(model);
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
        setStatus('');
        loop();
      } catch {
        fail('3D 모델을 해석하지 못했어요.');
      }
    })();

    return () => {
      disposed = true;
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
  }, [url, onError]);

  return (
    <div className="bld-viewer" ref={host} role="img" aria-label="3D 모델 뷰어 (드래그로 회전, 휠·핀치로 확대)">
      {status && <div className="bld-viewer__overlay" aria-live="polite">{status}</div>}
      {!status && <span className="bld-viewer__hint">드래그 회전 · 휠/핀치 확대 · 우클릭/두 손가락 이동</span>}
    </div>
  );
}
