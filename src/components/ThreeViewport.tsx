import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ThreeSceneSpec } from '../types/roshni';

interface ThreeViewportProps {
  spec: ThreeSceneSpec;
  wireframe: boolean;
  resetSignal: number;
  heightClass?: string;
}

export function ThreeViewport({
  spec,
  wireframe,
  resetSignal,
  heightClass = 'h-[420px]',
}: ThreeViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    group: THREE.Group;
    spinning: Array<{ mesh: THREE.Mesh; speed: number }>;
    requestRender: () => void;
    disposeGroup: () => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(spec.background || '#0f172a');
    scene.fog = new THREE.FogExp2(spec.background || '#0f172a', 0.045);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 120);
    camera.position.set(4.5, 3.6, 5.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.4, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI / 2 + 0.08;
    controls.update();

    // Warm key + cool hemisphere lighting rig
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.7);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff3d6, 1.6);
    key.position.set(6, 10, 6);
    if (!isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -8;
      key.shadow.camera.right = 8;
      key.shadow.camera.top = 8;
      key.shadow.camera.bottom = -8;
      key.shadow.bias = -0.0005;
    }
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x60a5fa, 0.65);
    rim.position.set(-5, 4, -6);
    scene.add(rim);

    // Ground & subtle grid
    const floorMat = new THREE.MeshStandardMaterial({
      color: spec.groundColor || '#1e293b',
      roughness: 0.85,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);

    const grid = new THREE.GridHelper(16, 16, 0x38bdf8, 0x334155);
    grid.position.y = 0.02;
    scene.add(grid);

    const group = new THREE.Group();
    scene.add(group);

    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    const spinning: Array<{ mesh: THREE.Mesh; speed: number }> = [];

    const afterDraw = (cb: () => void) => {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } catch {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('change', requestRender);

    const disposeGroup = () => {
      spinning.length = 0;
      while (group.children.length > 0) {
        const child = group.children[0] as THREE.Mesh;
        group.remove(child);
        child.geometry?.dispose();
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material?.dispose();
      }
    };

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    // Gentle paced animation only when spinning parts exist
    let last = performance.now();
    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (spinning.length > 0) {
        for (const item of spinning) {
          item.mesh.rotation.y += item.speed * dt;
        }
        controls.update();
        renderer.render(scene, camera);
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      }
    };

    stateRef.current = {
      scene,
      camera,
      controls,
      group,
      spinning,
      requestRender,
      disposeGroup,
    };

    requestRender();

    const spinKick = window.setTimeout(() => {
      if (!disposed && spinning.length > 0) tick();
    }, 120);

    return () => {
      disposed = true;
      window.clearTimeout(spinKick);
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      disposeGroup();
      floor.geometry.dispose();
      floorMat.dispose();
      envTex.dispose();
      renderer.dispose();
      stateRef.current = null;
    };
  }, []);

  // Rebuild parts when spec or wireframe toggles without tearing down renderer
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    st.scene.background = new THREE.Color(spec.background || '#0f172a');
    st.scene.fog = new THREE.FogExp2(spec.background || '#0f172a', 0.045);
    st.disposeGroup();

    spec.parts.forEach((p) => {
      let geo: THREE.BufferGeometry;
      switch (p.shape) {
        case 'sphere':
          geo = new THREE.SphereGeometry(0.8, 24, 18);
          break;
        case 'cylinder':
          geo = new THREE.CylinderGeometry(0.65, 0.72, 1.2, 24);
          break;
        case 'cone':
          geo = new THREE.ConeGeometry(0.75, 1.4, 20);
          break;
        case 'torus':
          geo = new THREE.TorusGeometry(0.85, 0.16, 16, 36);
          break;
        case 'capsule':
          geo = new THREE.CapsuleGeometry(0.45, 0.8, 8, 16);
          break;
        case 'octahedron':
          geo = new THREE.OctahedronGeometry(0.75, 0);
          break;
        case 'ring':
          geo = new THREE.TorusGeometry(1.0, 0.08, 12, 36);
          break;
        default:
          geo = new THREE.BoxGeometry(1, 1, 1);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: p.color || '#38bdf8',
        roughness: p.roughness ?? 0.4,
        metalness: p.metalness ?? 0.5,
        emissive: p.emissive || '#000000',
        emissiveIntensity: p.emissiveIntensity ?? 0,
        wireframe,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...p.position);
      mesh.rotation.set(...p.rotation);
      mesh.scale.set(...p.scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      st.group.add(mesh);
      if (p.spinSpeed && Math.abs(p.spinSpeed) > 0.01) {
        st.spinning.push({ mesh, speed: p.spinSpeed });
      }
    });

    st.requestRender();
  }, [spec, wireframe]);

  // Reset camera when resetSignal increments
  useEffect(() => {
    const st = stateRef.current;
    if (!st || resetSignal === 0) return;
    st.camera.position.set(4.5, 3.6, 5.2);
    st.controls.target.set(0, 1.4, 0);
    st.controls.update();
    st.requestRender();
  }, [resetSignal]);

  return (
    <div
      ref={mountRef}
      data-testid="three-viewport"
      className={`w-full ${heightClass} rounded-3xl overflow-hidden bg-slate-950 border border-slate-800`}
    />
  );
}
