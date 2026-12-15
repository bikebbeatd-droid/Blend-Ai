import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useStudioStore } from '../store/useStudioStore';
import {
  getFaceIndicesTuple,
  getUniqueEdges,
  meshDataToBufferGeometry,
  toNonIndexedMeshData,
} from '../engine/geometryOps';
import { evaluateModifierStack } from '../engine/modifiers';
import { buildThreeMaterial, createDefaultMaterial } from '../engine/materials';
import { applySculptBrush } from '../engine/sculpting';
import { evaluateTrackAtFrame } from '../engine/animationPlayer';
import type { MeshGeometryData, SceneObject } from '../types/studio';

// Global imperative bridge for offline high-res render capture & thumbnail snapshots
export const viewportBridge: {
  captureRender: ((opts: {
    width: number;
    height: number;
    format: 'png' | 'jpeg';
    quality: number;
    dofBlur?: number;
  }) => string | null) | null;
  focusSelected: (() => void) | null;
  setViewPreset: ((preset: 'front' | 'top' | 'right' | 'iso') => void) | null;
} = {
  captureRender: null,
  focusSelected: null,
  setViewPreset: null,
};

function disposeObjectResources(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh || (child as THREE.Points).isPoints || (child as THREE.LineSegments).isLineSegments) {
      const m = child as THREE.Mesh;
      m.geometry?.dispose();
      if (Array.isArray(m.material)) {
        m.material.forEach((mat) => mat.dispose());
      } else if (m.material) {
        m.material.dispose();
      }
    }
  });
}

export const Viewport3D: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const objects = useStudioStore((s) => s.objects);
  const selectedObjectIds = useStudioStore((s) => s.selectedObjectIds);
  const activeObjectId = useStudioStore((s) => s.activeObjectId);
  const interactionMode = useStudioStore((s) => s.interactionMode);
  const activeTool = useStudioStore((s) => s.activeTool);
  const editSubMode = useStudioStore((s) => s.editSubMode);
  const selectedVertices = useStudioStore((s) => s.selectedVertices);
  const selectedEdges = useStudioStore((s) => s.selectedEdges);
  const selectedFaces = useStudioStore((s) => s.selectedFaces);
  const selectedBoneId = useStudioStore((s) => s.selectedBoneId);
  const environment = useStudioStore((s) => s.environment);
  const activeCameraId = useStudioStore((s) => s.activeCameraId);
  const viewProjection = useStudioStore((s) => s.viewProjection);
  const currentFrame = useStudioStore((s) => s.currentFrame);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const tracks = useStudioStore((s) => s.tracks);
  const measureState = useStudioStore((s) => s.measureState);
  const sculptSettings = useStudioStore((s) => s.sculptSettings);
  const viewportResetSignal = useStudioStore((s) => s.viewportResetSignal);

  // Refs to share live state with WebGL event callbacks without tearing down renderer
  const runtimeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    perspCam: THREE.PerspectiveCamera;
    orthoCam: THREE.OrthographicCamera;
    activeCam: THREE.Camera;
    orbit: OrbitControls;
    transform: TransformControls;
    userRoot: THREE.Group;
    helperRoot: THREE.Group;
    editOverlayRoot: THREE.Group;
    measureRoot: THREE.Group;
    brushCursor: THREE.Mesh;
    grid: THREE.GridHelper;
    axes: THREE.AxesHelper;
    hemiLight: THREE.HemisphereLight;
    nodeMap: Map<string, THREE.Object3D>;
    isSoftwareGl: boolean;
    maxAnisotropy: number;
    requestRender: () => void;
    worker: Worker | null;
    workerCache: Map<string, { sig: string; data: MeshGeometryData }>;
  } | null>(null);

  const sculptDragRef = useRef<{
    active: boolean;
    lastHitWorld: THREE.Vector3;
    targetObjId: string | null;
    workingMeshData: MeshGeometryData | null;
    historyPushed: boolean;
  }>({
    active: false,
    lastHitWorld: new THREE.Vector3(),
    targetObjId: null,
    workingMeshData: null,
    historyPushed: false,
  });

  // Initialize Three.js WebGL engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Safe WebGLRenderer initialization without triggering loseContext on probe canvases
    let renderer: THREE.WebGLRenderer;
    let isSoftwareGl = false;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      const gl = renderer.getContext();
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl?.RENDERER;
      const gpu = param && gl ? String(gl.getParameter(param)) : '';
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? `WebGL initialization failed: ${err.message}`
          : 'WebGL is not supported or disabled in this browser.'
      );
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#17191e');
    scene.fog = new THREE.FogExp2('#17191e', 0.012);

    // Procedural Studio HDR Environment via RoomEnvironment (guarded for low-end mobile GPUs)
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch (envErr) {
      console.warn('RoomEnvironment IBL unavailable, falling back to direct lighting:', envErr);
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const aspect = width / height;
    renderer.setSize(width, height, false);

    const perspCam = new THREE.PerspectiveCamera(45, aspect, 0.1, 300);
    perspCam.position.set(4.8, 3.6, 5.8);

    const frustum = 7;
    const orthoCam = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      300
    );
    orthoCam.position.copy(perspCam.position);

    const hemiLight = new THREE.HemisphereLight('#cbd5e1', '#1e2026', 0.55);
    scene.add(hemiLight);

    const grid = new THREE.GridHelper(30, 30, '#3a404f', '#252832');
    grid.position.y = -0.002;
    (grid.material as THREE.Material).polygonOffset = true;
    (grid.material as THREE.Material).polygonOffsetFactor = 1;
    scene.add(grid);

    const axes = new THREE.AxesHelper(2.2);
    axes.position.y = 0.003;
    scene.add(axes);

    const userRoot = new THREE.Group();
    const helperRoot = new THREE.Group();
    const editOverlayRoot = new THREE.Group();
    const measureRoot = new THREE.Group();
    scene.add(userRoot, helperRoot, editOverlayRoot, measureRoot);

    const brushCursorGeo = new THREE.RingGeometry(0.92, 1.0, 32);
    const brushCursorMat = new THREE.MeshBasicMaterial({
      color: '#eb7a26',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    const brushCursor = new THREE.Mesh(brushCursorGeo, brushCursorMat);
    brushCursor.visible = false;
    brushCursor.renderOrder = 99;
    scene.add(brushCursor);

    const orbit = new OrbitControls(perspCam, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 0.7, 0);
    orbit.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    const transform = new TransformControls(perspCam, renderer.domElement);
    transform.setSize(0.85);
    const transformHelper = transform.getHelper();
    scene.add(transformHelper);

    // Coalesced render-on-demand scheduler + Software WebGL fence pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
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
        const rt = runtimeRef.current;
        if (!rt) return;
        rt.orbit.update();
        rt.renderer.render(rt.scene, rt.activeCam);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    orbit.addEventListener('change', requestRender);

    let transformDragging = false;
    transform.addEventListener('dragging-changed', (event: any) => {
      transformDragging = Boolean(event.value);
      orbit.enabled = !transformDragging;
      if (transformDragging) {
        useStudioStore.getState().pushHistory();
      }
    });

    transform.addEventListener('objectChange', () => {
      const target = transform.object;
      if (!target) return;
      const objId = target.userData.studioObjectId as string | undefined;
      if (objId) {
        useStudioStore.getState().updateObjectTransform(
          objId,
          {
            position: [
              Number(target.position.x.toFixed(4)),
              Number(target.position.y.toFixed(4)),
              Number(target.position.z.toFixed(4)),
            ],
            rotation: [
              Number(target.rotation.x.toFixed(4)),
              Number(target.rotation.y.toFixed(4)),
              Number(target.rotation.z.toFixed(4)),
            ],
            scale: [
              Number(target.scale.x.toFixed(4)),
              Number(target.scale.y.toFixed(4)),
              Number(target.scale.z.toFixed(4)),
            ],
          },
          false
        );
      }
      requestRender();
    });

    // Optional Web Worker for heavy modifier stacks
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/meshWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (ev) => {
        const { objectId, resultGeometry } = ev.data || {};
        const rt = runtimeRef.current;
        if (!rt || !objectId || !resultGeometry) return;
        const prev = rt.workerCache.get(objectId);
        if (prev) {
          rt.workerCache.set(objectId, { sig: prev.sig, data: resultGeometry });
          const meshNode = rt.nodeMap.get(objectId) as THREE.Mesh | undefined;
          if (meshNode && meshNode.isMesh) {
            meshNode.geometry?.dispose();
            meshNode.geometry = meshDataToBufferGeometry(resultGeometry);
            requestRender();
          }
        }
      };
    } catch {
      worker = null;
    }

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

    runtimeRef.current = {
      renderer,
      scene,
      perspCam,
      orthoCam,
      activeCam: perspCam,
      orbit,
      transform,
      userRoot,
      helperRoot,
      editOverlayRoot,
      measureRoot,
      brushCursor,
      grid,
      axes,
      hemiLight,
      nodeMap: new Map(),
      isSoftwareGl,
      maxAnisotropy,
      requestRender,
      worker,
      workerCache: new Map(),
    };

    // High-resolution Render Capture & Thumbnail Bridge
    viewportBridge.captureRender = ({ width: w, height: h, format, quality, dofBlur = 0 }) => {
      const rt = runtimeRef.current;
      if (!rt) return null;
      const prevW = rt.renderer.domElement.width;
      const prevH = rt.renderer.domElement.height;
      const prevPR = rt.renderer.getPixelRatio();
      const wasHelpersVisible = rt.helperRoot.visible;
      const wasGridVisible = rt.grid.visible;
      const wasAxesVisible = rt.axes.visible;
      const wasCursorVisible = rt.brushCursor.visible;
      const wasTransformVisible = transformHelper.visible;

      // Hide editor helpers for clean studio render
      rt.helperRoot.visible = false;
      rt.editOverlayRoot.visible = false;
      rt.brushCursor.visible = false;
      transformHelper.visible = false;
      rt.grid.visible = false;
      rt.axes.visible = false;

      rt.renderer.setPixelRatio(1);
      rt.renderer.setSize(w, h, false);
      if (rt.activeCam instanceof THREE.PerspectiveCamera) {
        rt.activeCam.aspect = w / h;
        rt.activeCam.updateProjectionMatrix();
      }
      rt.renderer.render(rt.scene, rt.activeCam);

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const ctx = offscreen.getContext('2d')!;
      if (dofBlur > 0) {
        ctx.filter = `blur(${dofBlur}px)`;
        ctx.drawImage(rt.renderer.domElement, 0, 0, w, h);
        ctx.filter = 'none';
        // Crisp center radial composite to simulate shallow Depth of Field focus zone
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 0.5, w * 0.28, h * 0.34, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(rt.renderer.domElement, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(rt.renderer.domElement, 0, 0, w, h);
      }

      const dataUrl = offscreen.toDataURL(
        format === 'jpeg' ? 'image/jpeg' : 'image/png',
        quality
      );

      // Restore interactive viewport
      rt.helperRoot.visible = wasHelpersVisible;
      rt.editOverlayRoot.visible = true;
      rt.brushCursor.visible = wasCursorVisible;
      transformHelper.visible = wasTransformVisible;
      rt.grid.visible = wasGridVisible;
      rt.axes.visible = wasAxesVisible;

      const curW = Math.max(1, container.clientWidth);
      const curH = Math.max(1, container.clientHeight);
      rt.renderer.setPixelRatio(prevPR);
      rt.renderer.setSize(curW, curH, false);
      if (rt.activeCam instanceof THREE.PerspectiveCamera) {
        rt.activeCam.aspect = curW / curH;
        rt.activeCam.updateProjectionMatrix();
      }
      void prevW;
      void prevH;
      requestRender();
      return dataUrl;
    };

    viewportBridge.focusSelected = () => {
      const rt = runtimeRef.current;
      const st = useStudioStore.getState();
      if (!rt || !st.activeObjectId) return;
      const node = rt.nodeMap.get(st.activeObjectId);
      if (!node) return;
      const box = new THREE.Box3().setFromObject(node);
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3()).length();
        rt.orbit.target.copy(center);
        const dir = rt.perspCam.position.clone().sub(center).normalize();
        rt.perspCam.position.copy(center).add(dir.multiplyScalar(Math.max(3, size * 1.8)));
        rt.orthoCam.position.copy(rt.perspCam.position);
        rt.orbit.update();
        requestRender();
      }
    };

    viewportBridge.setViewPreset = (preset) => {
      const rt = runtimeRef.current;
      if (!rt) return;
      const t = rt.orbit.target.clone();
      const dist = 7.5;
      if (preset === 'front') rt.perspCam.position.set(t.x, t.y, t.z + dist);
      else if (preset === 'top') rt.perspCam.position.set(t.x, t.y + dist, t.z + 0.01);
      else if (preset === 'right') rt.perspCam.position.set(t.x + dist, t.y, t.z);
      else rt.perspCam.position.set(t.x + 4.8, t.y + 3.6, t.z + 5.8);
      rt.orthoCam.position.copy(rt.perspCam.position);
      rt.orbit.update();
      requestRender();
    };

    // Raycaster & Pointer Interaction (Object selection, Edit Mode picking, Sculpt strokes, Measure)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const getHitOnObject = (objId: string, clientX: number, clientY: number) => {
      const rt = runtimeRef.current;
      if (!rt) return null;
      const node = rt.nodeMap.get(objId);
      if (!node) return null;
      updateNdc(clientX, clientY);
      raycaster.setFromCamera(ndc, rt.activeCam);
      const hits = raycaster.intersectObject(node, false);
      return hits[0] || null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (transformDragging) return;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      const st = useStudioStore.getState();

      // Sculpt Mode stroke start
      if (st.interactionMode === 'sculpt' && st.activeObjectId && e.button === 0) {
        const hit = getHitOnObject(st.activeObjectId, e.clientX, e.clientY);
        const activeObj = st.objects.find((o) => o.id === st.activeObjectId);
        if (hit && activeObj?.meshData) {
          orbit.enabled = false;
          const node = runtimeRef.current?.nodeMap.get(activeObj.id);
          if (node) {
            node.updateMatrixWorld(true);
            const invMat = new THREE.Matrix4().copy(node.matrixWorld).invert();
            const localPt = hit.point.clone().applyMatrix4(invMat);
            const localNrm = (hit.face?.normal || new THREE.Vector3(0, 1, 0)).clone().normalize();
            st.pushHistory();
            const sculpted = applySculptBrush(
              activeObj.meshData,
              [localPt.x, localPt.y, localPt.z],
              [localNrm.x, localNrm.y, localNrm.z],
              [0, 0, 0],
              st.sculptSettings
            );
            sculptDragRef.current = {
              active: true,
              lastHitWorld: hit.point.clone(),
              targetObjId: activeObj.id,
              workingMeshData: sculpted,
              historyPushed: true,
            };
            st.updateObjectMeshData(activeObj.id, sculpted, false);
          }
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rt = runtimeRef.current;
      const st = useStudioStore.getState();
      if (!rt) return;

      // Update Sculpt Brush Cursor
      if (st.interactionMode === 'sculpt' && st.activeObjectId) {
        const hit = getHitOnObject(st.activeObjectId, e.clientX, e.clientY);
        if (hit) {
          rt.brushCursor.visible = true;
          rt.brushCursor.position.copy(hit.point);
          const worldNormal = (hit.face?.normal || new THREE.Vector3(0, 1, 0)).clone();
          const node = rt.nodeMap.get(st.activeObjectId);
          if (node) {
            worldNormal.transformDirection(node.matrixWorld);
          }
          rt.brushCursor.position.addScaledVector(worldNormal, 0.015);
          rt.brushCursor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), worldNormal);
          rt.brushCursor.scale.setScalar(st.sculptSettings.radius);
          requestRender();
        } else {
          if (rt.brushCursor.visible) {
            rt.brushCursor.visible = false;
            requestRender();
          }
        }

        // Active sculpting drag
        if (sculptDragRef.current.active && sculptDragRef.current.targetObjId) {
          const hitDrag = getHitOnObject(sculptDragRef.current.targetObjId, e.clientX, e.clientY);
          const node = rt.nodeMap.get(sculptDragRef.current.targetObjId);
          const curMesh = sculptDragRef.current.workingMeshData;
          if (hitDrag && node && curMesh) {
            node.updateMatrixWorld(true);
            const invMat = new THREE.Matrix4().copy(node.matrixWorld).invert();
            const localPt = hitDrag.point.clone().applyMatrix4(invMat);
            const localNrm = (hitDrag.face?.normal || new THREE.Vector3(0, 1, 0)).clone().normalize();
            const worldDelta = hitDrag.point.clone().sub(sculptDragRef.current.lastHitWorld);
            const localDelta = worldDelta.clone().transformDirection(invMat).multiplyScalar(worldDelta.length() > 0 ? 1 : 0);
            localDelta.copy(hitDrag.point.clone().applyMatrix4(invMat).sub(sculptDragRef.current.lastHitWorld.clone().applyMatrix4(invMat)));

            const nextSculpt = applySculptBrush(
              curMesh,
              [localPt.x, localPt.y, localPt.z],
              [localNrm.x, localNrm.y, localNrm.z],
              [localDelta.x, localDelta.y, localDelta.z],
              st.sculptSettings
            );
            sculptDragRef.current.workingMeshData = nextSculpt;
            sculptDragRef.current.lastHitWorld.copy(hitDrag.point);
            st.updateObjectMeshData(sculptDragRef.current.targetObjId, nextSculpt, false);
          }
        }
      } else if (rt.brushCursor.visible) {
        rt.brushCursor.visible = false;
        requestRender();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (sculptDragRef.current.active) {
        sculptDragRef.current.active = false;
        sculptDragRef.current.workingMeshData = null;
        orbit.enabled = true;
        return;
      }
      if (transformDragging) return;

      const distMoved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (distMoved > 6) return; // Was an orbit drag, not a tap/click

      const rt = runtimeRef.current;
      const st = useStudioStore.getState();
      if (!rt) return;

      updateNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(ndc, rt.activeCam);

      // Measure Tool
      if (st.activeTool === 'measure') {
        const hits = raycaster.intersectObjects(rt.userRoot.children, true);
        if (hits.length > 0) {
          const pt = hits[0].point;
          st.setMeasurePoint([Number(pt.x.toFixed(3)), Number(pt.y.toFixed(3)), Number(pt.z.toFixed(3))]);
        }
        return;
      }

      // Edit Mode picking (vertex / edge / face)
      if (st.interactionMode === 'edit' && st.activeObjectId) {
        const activeObj = st.objects.find((o) => o.id === st.activeObjectId);
        const activeNode = rt.nodeMap.get(st.activeObjectId);
        if (activeObj?.meshData && activeNode) {
          const hits = raycaster.intersectObject(activeNode, false);
          if (hits.length > 0) {
            const hit = hits[0];
            const meshData = activeObj.meshData;
            const additive = e.shiftKey;

            if (st.editSubMode === 'face' && hit.faceIndex !== undefined) {
              st.setSubSelection('face', [hit.faceIndex], additive);
            } else {
              // Find closest vertex in local space
              activeNode.updateMatrixWorld(true);
              const inv = new THREE.Matrix4().copy(activeNode.matrixWorld).invert();
              const localHit = hit.point.clone().applyMatrix4(inv);
              const pos = meshData.positions;
              let bestIdx = 0;
              let bestDist = Infinity;
              for (let i = 0; i < pos.length / 3; i++) {
                const dx = pos[i * 3] - localHit.x;
                const dy = pos[i * 3 + 1] - localHit.y;
                const dz = pos[i * 3 + 2] - localHit.z;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 < bestDist) {
                  bestDist = d2;
                  bestIdx = i;
                }
              }
              if (st.editSubMode === 'vertex') {
                st.setSubSelection('vertex', [bestIdx], additive);
              } else if (st.editSubMode === 'edge') {
                const edges = getUniqueEdges(meshData);
                let bestEdge: [number, number] | null = null;
                let bestEdgeD = Infinity;
                const va = new THREE.Vector3();
                const vb = new THREE.Vector3();
                const mid = new THREE.Vector3();
                for (const [a, b] of edges) {
                  va.set(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]);
                  vb.set(pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]);
                  mid.addVectors(va, vb).multiplyScalar(0.5);
                  const d = mid.distanceToSquared(localHit);
                  if (d < bestEdgeD) {
                    bestEdgeD = d;
                    bestEdge = [a, b];
                  }
                }
                if (bestEdge) st.setSubSelection('edge', [bestEdge], additive);
              }
            }
          } else if (!e.shiftKey) {
            st.clearSubSelection();
          }
          return;
        }
      }

      // Object Mode / Rig Bone selection
      const hits = raycaster.intersectObjects([...rt.userRoot.children, ...rt.helperRoot.children], true);
      if (hits.length > 0) {
        let hitObj: THREE.Object3D | null = hits[0].object;
        while (hitObj && !hitObj.userData.studioObjectId && !hitObj.userData.boneId) {
          hitObj = hitObj.parent;
        }
        if (hitObj?.userData.boneId && hitObj.userData.rigId) {
          st.selectObject(hitObj.userData.rigId);
          st.selectBone(hitObj.userData.boneId);
          return;
        }
        if (hitObj?.userData.studioObjectId) {
          st.selectObject(hitObj.userData.studioObjectId, e.shiftKey);
          return;
        }
      } else if (!e.shiftKey) {
        st.selectObject(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp layout transitions (desktop panels & mobile orientation)
    const ro = new ResizeObserver(() => {
      const rt = runtimeRef.current;
      if (!rt || !container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const asp = w / h;
      rt.perspCam.aspect = asp;
      rt.perspCam.updateProjectionMatrix();
      rt.orthoCam.left = (-frustum * asp) / 2;
      rt.orthoCam.right = (frustum * asp) / 2;
      rt.orthoCam.top = frustum / 2;
      rt.orthoCam.bottom = -frustum / 2;
      rt.orthoCam.updateProjectionMatrix();
      rt.renderer.setSize(w, h, false);
      requestRender();
    });
    ro.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      orbit.dispose();
      transform.dispose();
      worker?.terminate();
      disposeObjectResources(scene);
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      runtimeRef.current = null;
    };
  }, []);

  // Reset camera signal
  useEffect(() => {
    if (viewportResetSignal > 0) {
      viewportBridge.setViewPreset?.('iso');
    }
  }, [viewportResetSignal]);

  // Rebuild & sync Three.js scene graph whenever objects, environment, or frame changes
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;

    try {
    // Environment sync
    rt.scene.background = new THREE.Color(environment.bgColor);
    rt.scene.fog = new THREE.FogExp2(environment.bgColor, environment.preset === 'void' ? 0.004 : 0.011);
    rt.hemiLight.intensity = environment.ambientIntensity;
    rt.scene.environmentIntensity = environment.envIntensity;
    rt.renderer.toneMappingExposure = environment.exposure;
    rt.renderer.shadowMap.enabled = !rt.isSoftwareGl && environment.shadowsEnabled;
    rt.grid.visible = environment.showGrid;
    rt.axes.visible = environment.showAxes;

    // Clear previous scene nodes safely
    rt.transform.detach();
    disposeObjectResources(rt.userRoot);
    disposeObjectResources(rt.helperRoot);
    rt.userRoot.clear();
    rt.helperRoot.clear();
    rt.nodeMap.clear();

    let shadowCount = 0;

    // First pass: create Object3D for every Studio SceneObject
    const buildNode = (obj: SceneObject): THREE.Object3D => {
      const anim = evaluateTrackAtFrame(
        tracks.find((t) => t.objectId === obj.id),
        currentFrame,
        obj.transform
      );

      let node: THREE.Object3D;
      if (obj.type === 'mesh' && obj.meshData) {
        const mods = obj.modifiers || [];
        const modSig = JSON.stringify(mods) + ':' + obj.meshData.positions.length + ':' + obj.meshData.positions[0];
        let evaluatedGeoData = obj.meshData;

        if (mods.some((m) => m.enabled)) {
          const cached = rt.workerCache.get(obj.id);
          if (cached && cached.sig === modSig) {
            evaluatedGeoData = cached.data;
          } else {
            // Fast synchronous evaluation for immediate UX + offload very heavy stacks to worker
            const heavy = mods.some((m) => m.enabled && ((m.type === 'subdivision' && (m.levels ?? 1) >= 2) || m.type === 'decimate'));
            if (heavy && rt.worker && obj.meshData.positions.length > 600) {
              rt.workerCache.set(obj.id, { sig: modSig, data: obj.meshData });
              rt.worker.postMessage({
                id: obj.id,
                objectId: obj.id,
                baseGeometry: obj.meshData,
                modifiers: mods,
              });
            } else {
              evaluatedGeoData = evaluateModifierStack(obj.meshData, mods);
              rt.workerCache.set(obj.id, { sig: modSig, data: evaluatedGeoData });
            }
          }
        }

        const geo = meshDataToBufferGeometry(evaluatedGeoData);
        const isSelected = selectedObjectIds.includes(obj.id);
        const mat = buildThreeMaterial(obj.material || createDefaultMaterial(), {
          isSoftwareGl: rt.isSoftwareGl,
          maxAnisotropy: rt.maxAnisotropy,
          selected: isSelected,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = !rt.isSoftwareGl && environment.shadowsEnabled;
        mesh.receiveShadow = !rt.isSoftwareGl && environment.shadowsEnabled;

        // Selection or wireframe overlay
        if (environment.showWireframeOverlay || (isSelected && interactionMode === 'object')) {
          const edgesGeo = new THREE.EdgesGeometry(geo, 22);
          const edgesMat = new THREE.LineBasicMaterial({
            color: isSelected ? '#eb7a26' : '#475569',
            transparent: true,
            opacity: isSelected ? 0.85 : 0.35,
          });
          const edgeLines = new THREE.LineSegments(edgesGeo, edgesMat);
          mesh.add(edgeLines);
        }
        node = mesh;
      } else if (obj.type === 'light' && obj.lightData) {
        const ld = obj.lightData;
        let light: THREE.Light;
        const canShadow = !rt.isSoftwareGl && environment.shadowsEnabled && ld.castShadow && shadowCount < 3;
        if (ld.lightType === 'directional') {
          const dl = new THREE.DirectionalLight(ld.color, ld.intensity);
          if (canShadow) {
            dl.castShadow = true;
            dl.shadow.mapSize.set(1024, 1024);
            dl.shadow.camera.left = -10;
            dl.shadow.camera.right = 10;
            dl.shadow.camera.top = 10;
            dl.shadow.camera.bottom = -10;
            dl.shadow.bias = -0.0005;
            dl.shadow.normalBias = 0.02;
            shadowCount++;
          }
          light = dl;
        } else if (ld.lightType === 'point') {
          const pl = new THREE.PointLight(ld.color, ld.intensity, ld.distance, 1.5);
          if (canShadow) {
            pl.castShadow = true;
            shadowCount++;
          }
          light = pl;
        } else if (ld.lightType === 'spot') {
          const sl = new THREE.SpotLight(ld.color, ld.intensity, ld.distance, ld.angle, ld.penumbra, 1.5);
          if (canShadow) {
            sl.castShadow = true;
            shadowCount++;
          }
          light = sl;
        } else {
          light = new THREE.AmbientLight(ld.color, ld.intensity);
        }

        // Light gizmo sphere in helperRoot
        const gizmo = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 12, 12),
          new THREE.MeshBasicMaterial({
            color: selectedObjectIds.includes(obj.id) ? '#eb7a26' : ld.color,
            wireframe: true,
          })
        );
        gizmo.position.set(...anim.position);
        gizmo.userData.studioObjectId = obj.id;
        rt.helperRoot.add(gizmo);
        node = light;
      } else if (obj.type === 'camera' && obj.cameraData) {
        const cd = obj.cameraData;
        const cam =
          cd.cameraType === 'orthographic'
            ? new THREE.OrthographicCamera(-cd.orthoSize, cd.orthoSize, cd.orthoSize * 0.6, -cd.orthoSize * 0.6, cd.near, cd.far)
            : new THREE.PerspectiveCamera(cd.fov, rt.perspCam.aspect, cd.near, cd.far);

        if (activeCameraId !== obj.id) {
          const camBox = new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.45, 4),
            new THREE.MeshBasicMaterial({
              color: selectedObjectIds.includes(obj.id) ? '#eb7a26' : '#38bdf8',
              wireframe: true,
            })
          );
          camBox.rotation.x = Math.PI / 2;
          const holder = new THREE.Group();
          holder.position.set(...anim.position);
          holder.rotation.set(...anim.rotation);
          holder.add(camBox);
          camBox.userData.studioObjectId = obj.id;
          holder.userData.studioObjectId = obj.id;
          rt.helperRoot.add(holder);
        }
        node = cam;
      } else if (obj.type === 'rig' && obj.bones) {
        const rigGroup = new THREE.Group();
        const boneMap = new Map<string, THREE.Group>();
        obj.bones.forEach((b) => {
          const bg = new THREE.Group();
          bg.position.set(...b.position);
          const rot = anim.boneRotations?.[b.id] || b.rotation;
          bg.rotation.set(...rot);
          const isSelBone = selectedBoneId === b.id;
          const boneVisual = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.11, 0),
            new THREE.MeshStandardMaterial({
              color: isSelBone ? '#eb7a26' : '#38bdf8',
              roughness: 0.4,
              metalness: 0.2,
            })
          );
          boneVisual.scale.set(1, Math.max(1, b.length * 4), 1);
          boneVisual.position.y = b.length * 0.5;
          boneVisual.userData.boneId = b.id;
          boneVisual.userData.rigId = obj.id;
          bg.add(boneVisual);
          boneMap.set(b.id, bg);
        });
        obj.bones.forEach((b) => {
          const bg = boneMap.get(b.id)!;
          if (b.parentId && boneMap.has(b.parentId)) {
            boneMap.get(b.parentId)!.add(bg);
          } else {
            rigGroup.add(bg);
          }
        });
        node = rigGroup;
      } else {
        node = new THREE.Group();
      }

      node.name = obj.name;
      node.visible = obj.visible;
      node.position.set(...anim.position);
      node.rotation.set(...anim.rotation);
      node.scale.set(...anim.scale);
      node.userData.studioObjectId = obj.id;
      rt.nodeMap.set(obj.id, node);
      return node;
    };

    for (const obj of objects) {
      buildNode(obj);
    }

    for (const obj of objects) {
      const node = rt.nodeMap.get(obj.id);
      if (!node) continue;
      if (obj.parentId && rt.nodeMap.has(obj.parentId)) {
        rt.nodeMap.get(obj.parentId)!.add(node);
      } else {
        rt.userRoot.add(node);
      }
    }

    // Active camera switch
    if (activeCameraId && rt.nodeMap.has(activeCameraId)) {
      const camNode = rt.nodeMap.get(activeCameraId) as THREE.Camera;
      if (camNode && (camNode as THREE.PerspectiveCamera).isCamera) {
        rt.activeCam = camNode;
        rt.orbit.enabled = false;
      }
    } else {
      rt.activeCam = viewProjection === 'orthographic' ? rt.orthoCam : rt.perspCam;
      rt.orbit.object = rt.activeCam;
      rt.orbit.enabled = true;
    }
    rt.transform.camera = rt.activeCam;

    // Attach TransformControls gizmo in Object Mode
    const gizmoTools = ['move', 'rotate', 'scale', 'transform'];
    if (
      interactionMode === 'object' &&
      activeObjectId &&
      gizmoTools.includes(activeTool) &&
      rt.nodeMap.has(activeObjectId)
    ) {
      const targetNode = rt.nodeMap.get(activeObjectId)!;
      const objMeta = objects.find((o) => o.id === activeObjectId);
      if (objMeta && !objMeta.locked) {
        rt.transform.attach(targetNode);
        rt.transform.setMode(
          activeTool === 'rotate' ? 'rotate' : activeTool === 'scale' ? 'scale' : 'translate'
        );
      }
    }

    // Edit Mode sub-element overlays (vertices, edges, highlighted faces)
    disposeObjectResources(rt.editOverlayRoot);
    rt.editOverlayRoot.clear();
    if (interactionMode === 'edit' && activeObjectId) {
      const activeObj = objects.find((o) => o.id === activeObjectId);
      const activeNode = rt.nodeMap.get(activeObjectId);
      if (activeObj?.meshData && activeNode) {
        activeNode.updateMatrixWorld(true);
        const wm = activeNode.matrixWorld;
        const meshData = activeObj.meshData;

        // Wireframe cage
        const nonIdx = toNonIndexedMeshData(meshData);
        const baseGeo = meshDataToBufferGeometry(nonIdx);
        const wireGeo = new THREE.WireframeGeometry(baseGeo);
        const wireMat = new THREE.LineBasicMaterial({ color: '#475569', transparent: true, opacity: 0.7 });
        const wire = new THREE.LineSegments(wireGeo, wireMat);
        wire.applyMatrix4(wm);
        rt.editOverlayRoot.add(wire);
        baseGeo.dispose();

        // Vertex dots
        if (editSubMode === 'vertex') {
          const ptsGeo = new THREE.BufferGeometry();
          const vCount = meshData.positions.length / 3;
          const colors = new Float32Array(vCount * 3);
          const selSet = new Set(selectedVertices);
          for (let i = 0; i < vCount; i++) {
            if (selSet.has(i)) {
              colors[i * 3] = 1.0;
              colors[i * 3 + 1] = 0.55;
              colors[i * 3 + 2] = 0.1;
            } else {
              colors[i * 3] = 0.75;
              colors[i * 3 + 1] = 0.85;
              colors[i * 3 + 2] = 0.95;
            }
          }
          ptsGeo.setAttribute('position', new THREE.Float32BufferAttribute(meshData.positions, 3));
          ptsGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
          const ptsMat = new THREE.PointsMaterial({ size: 8, sizeAttenuation: false, vertexColors: true, depthTest: false });
          const pts = new THREE.Points(ptsGeo, ptsMat);
          pts.applyMatrix4(wm);
          pts.renderOrder = 50;
          rt.editOverlayRoot.add(pts);
        }

        // Selected Edge highlights
        if (editSubMode === 'edge' && selectedEdges.length > 0) {
          const edgePos: number[] = [];
          for (const [a, b] of selectedEdges) {
            edgePos.push(
              meshData.positions[a * 3],
              meshData.positions[a * 3 + 1],
              meshData.positions[a * 3 + 2],
              meshData.positions[b * 3],
              meshData.positions[b * 3 + 1],
              meshData.positions[b * 3 + 2]
            );
          }
          const eGeo = new THREE.BufferGeometry();
          eGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
          const eLines = new THREE.LineSegments(
            eGeo,
            new THREE.LineBasicMaterial({ color: '#eb7a26', depthTest: false })
          );
          eLines.applyMatrix4(wm);
          eLines.renderOrder = 55;
          rt.editOverlayRoot.add(eLines);
        }

        // Selected Face highlights
        if (editSubMode === 'face' && selectedFaces.length > 0) {
          const facePos: number[] = [];
          for (const f of selectedFaces) {
            const [a, b, c] = getFaceIndicesTuple(meshData, f);
            if (meshData.positions[c * 3 + 2] === undefined) continue;
            facePos.push(
              meshData.positions[a * 3],
              meshData.positions[a * 3 + 1],
              meshData.positions[a * 3 + 2],
              meshData.positions[b * 3],
              meshData.positions[b * 3 + 1],
              meshData.positions[b * 3 + 2],
              meshData.positions[c * 3],
              meshData.positions[c * 3 + 1],
              meshData.positions[c * 3 + 2]
            );
          }
          if (facePos.length > 0) {
            const fGeo = new THREE.BufferGeometry();
            fGeo.setAttribute('position', new THREE.Float32BufferAttribute(facePos, 3));
            const fMesh = new THREE.Mesh(
              fGeo,
              new THREE.MeshBasicMaterial({
                color: '#eb7a26',
                transparent: true,
                opacity: 0.45,
                side: THREE.DoubleSide,
                depthTest: false,
              })
            );
            fMesh.applyMatrix4(wm);
            fMesh.renderOrder = 52;
            rt.editOverlayRoot.add(fMesh);
          }
        }
      }
    }

    // Measure Tool Overlay
    disposeObjectResources(rt.measureRoot);
    rt.measureRoot.clear();
    if (measureState.pointA) {
      const sGeo = new THREE.SphereGeometry(0.06, 12, 12);
      const sMat = new THREE.MeshBasicMaterial({ color: '#22d3ee', depthTest: false });
      const mA = new THREE.Mesh(sGeo, sMat);
      mA.position.set(...measureState.pointA);
      rt.measureRoot.add(mA);
      if (measureState.pointB) {
        const mB = new THREE.Mesh(sGeo.clone(), sMat.clone());
        mB.position.set(...measureState.pointB);
        rt.measureRoot.add(mB);
        const lGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(...measureState.pointA),
          new THREE.Vector3(...measureState.pointB),
        ]);
        const line = new THREE.Line(
          lGeo,
          new THREE.LineBasicMaterial({ color: '#22d3ee', depthTest: false })
        );
        rt.measureRoot.add(line);
      }
    }

    rt.requestRender();
    } catch (syncErr) {
      console.error('3D scene sync error:', syncErr);
    }
  }, [
    objects,
    selectedObjectIds,
    activeObjectId,
    interactionMode,
    activeTool,
    editSubMode,
    selectedVertices,
    selectedEdges,
    selectedFaces,
    selectedBoneId,
    environment,
    activeCameraId,
    viewProjection,
    currentFrame,
    tracks,
    measureState,
    sculptSettings.radius,
  ]);

  // Animation playback loop (only runs while isPlaying === true)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let accum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const st = useStudioStore.getState();
      if (!st.isPlaying) return;
      accum += dt * st.fps;
      if (accum >= 1) {
        const steps = Math.floor(accum);
        accum -= steps;
        let next = st.currentFrame + steps;
        if (next > st.endFrame) {
          if (st.loopAnimation) {
            next = st.startFrame;
          } else {
            st.setIsPlaying(false);
            return;
          }
        }
        st.setCurrentFrame(next);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  if (webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#141518] p-6">
        <div className="max-w-md bg-[#1e2026] border border-[#323642] rounded-xl p-6 text-center space-y-3">
          <div className="text-base font-semibold text-amber-400">WebGL Unavailable</div>
          <p className="text-sm text-gray-300">{webglError}</p>
          <p className="text-xs text-gray-400">
            Enable hardware acceleration or WebGL in your browser settings to render the 3D viewport.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#141518]">
      <div ref={mountRef} className="w-full h-full" />

      {contextLost && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center z-30 p-4">
          <div className="bg-[#1e2026] border border-amber-500/40 rounded-xl p-5 max-w-sm text-center">
            <div className="text-sm font-semibold text-amber-400 mb-1">WebGL Context Lost</div>
            <p className="text-xs text-gray-300">
              GPU context was temporarily reclaimed. Waiting for automatic restoration...
            </p>
          </div>
        </div>
      )}

      {/* Subtle Viewport Info Overlay (Top-Left, non-obstructive) */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-gray-300 bg-[#141518]/80 border border-[#2d313d] rounded-md px-2.5 py-1">
        <span className="text-[#eb7a26] font-semibold">
          {interactionMode === 'object'
            ? 'Object Mode'
            : interactionMode === 'edit'
              ? `Edit (${editSubMode})`
              : `Sculpt (${sculptSettings.brush})`}
        </span>
        <span className="text-gray-500">·</span>
        <span>{activeCameraId ? 'Scene Camera' : viewProjection === 'orthographic' ? 'Ortho' : 'Persp'}</span>
        {measureState.distance !== null && (
          <>
            <span className="text-gray-500">·</span>
            <span className="text-cyan-300">Dist: {measureState.distance.toFixed(3)} m</span>
          </>
        )}
      </div>
    </div>
  );
};
