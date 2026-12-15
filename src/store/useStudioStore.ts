import { create } from 'zustand';
import type {
  ActiveTool,
  AI3DBlueprint,
  AnimationTrack,
  CameraData,
  EditSubMode,
  EnvironmentPreset,
  EnvironmentSettings,
  InteractionMode,
  LightData,
  LightType,
  MaterialData,
  MaterialPreset,
  MeasureState,
  MeshGeometryData,
  ModifierItem,
  ModifierType,
  PrimitiveType,
  ProjectRecord,
  RenderSettings,
  RigBone,
  SceneObject,
  SculptBrushType,
  SculptSettings,
  TransformData,
} from '../types/studio';
import {
  bevelMesh,
  createPrimitiveMeshData,
  deleteSelectedGeometry,
  extrudeFaces,
  getSelectedVertexIndices,
  insetFaces,
  mergeSelectedVertices,
  sliceMeshWithPlane,
  subdivideFaces,
  transformSubElements,
} from '../engine/geometryOps';
import { createDefaultMaterial } from '../engine/materials';
import { blueprintToSceneObjects } from '../engine/blueprintBuilder';

function uid(prefix = 'obj'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

const ENV_PRESETS: Record<EnvironmentPreset, Partial<EnvironmentSettings>> = {
  studio: { bgColor: '#17191e', ambientIntensity: 0.45, envIntensity: 1.0, exposure: 1.08 },
  sunset: { bgColor: '#23171d', ambientIntensity: 0.35, envIntensity: 0.9, exposure: 1.15 },
  night: { bgColor: '#0b0e17', ambientIntensity: 0.22, envIntensity: 0.65, exposure: 1.0 },
  daylight: { bgColor: '#364b68', ambientIntensity: 0.6, envIntensity: 1.15, exposure: 1.1 },
  void: { bgColor: '#0d0e11', ambientIntensity: 0.3, envIntensity: 0.8, exposure: 1.0 },
};

function createStarterScene(): SceneObject[] {
  const cubeMesh = createPrimitiveMeshData('cube');
  const cubeMat = createDefaultMaterial('plastic', '#eb7a26');
  cubeMat.name = 'Studio Orange ABS';

  const keyLight: SceneObject = {
    id: 'light_key',
    name: 'Key Sun Light',
    type: 'light',
    parentId: null,
    visible: true,
    locked: false,
    transform: { position: [5, 8, 6], rotation: [0, 0, 0], scale: [1, 1, 1] },
    lightData: {
      lightType: 'directional',
      color: '#fff4e6',
      intensity: 2.2,
      distance: 40,
      angle: 0.5,
      penumbra: 0.4,
      castShadow: true,
    },
  };

  const rimLight: SceneObject = {
    id: 'light_rim',
    name: 'Cool Rim Light',
    type: 'light',
    parentId: null,
    visible: true,
    locked: false,
    transform: { position: [-5, 4, -5], rotation: [0, 0, 0], scale: [1, 1, 1] },
    lightData: {
      lightType: 'point',
      color: '#93c5fd',
      intensity: 1.4,
      distance: 25,
      angle: 0.6,
      penumbra: 0.5,
      castShadow: false,
    },
  };

  const mainCam: SceneObject = {
    id: 'cam_main',
    name: 'Main Camera',
    type: 'camera',
    parentId: null,
    visible: true,
    locked: false,
    transform: { position: [4.5, 3.2, 5.2], rotation: [-0.42, 0.68, 0], scale: [1, 1, 1] },
    cameraData: {
      cameraType: 'perspective',
      fov: 45,
      near: 0.1,
      far: 200,
      orthoSize: 6,
      dofEnabled: false,
      dofFocus: 6,
      dofAperture: 0.02,
    },
  };

  const starterCube: SceneObject = {
    id: 'obj_cube_1',
    name: 'Cube',
    type: 'mesh',
    parentId: null,
    visible: true,
    locked: false,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    meshData: cubeMesh,
    material: cubeMat,
    modifiers: [],
  };

  return [starterCube, keyLight, rimLight, mainCam];
}

interface HistorySnapshot {
  objects: SceneObject[];
  tracks: AnimationTrack[];
  selectedObjectIds: string[];
  activeObjectId: string | null;
}

export interface StudioState {
  // Project metadata
  projectId: string;
  projectName: string;
  dirty: boolean;
  lastSavedAt: number | null;

  // Scene Graph
  objects: SceneObject[];
  selectedObjectIds: string[];
  activeObjectId: string | null;

  // Modes & Tools
  interactionMode: InteractionMode;
  activeTool: ActiveTool;
  editSubMode: EditSubMode;
  selectedVertices: number[];
  selectedEdges: Array<[number, number]>;
  selectedFaces: number[];
  selectedBoneId: string | null;

  // Sculpting
  sculptSettings: SculptSettings;

  // Measure
  measureState: MeasureState;

  // Environment & Cameras & Rendering
  environment: EnvironmentSettings;
  activeCameraId: string | null; // null = free orbit camera
  viewProjection: 'perspective' | 'orthographic';
  renderSettings: RenderSettings;
  renderPreviewUrl: string | null;

  // Animation
  fps: number;
  startFrame: number;
  endFrame: number;
  currentFrame: number;
  isPlaying: boolean;
  loopAnimation: boolean;
  tracks: AnimationTrack[];

  // History
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  // UI & Mobile Workspace
  activeRightTab: 'outliner' | 'transform' | 'material' | 'modifiers' | 'lighting' | 'camera' | 'rigging';
  activeModal: null | 'ai_studio' | 'render' | 'projects' | 'import_export' | 'text_add';
  aiAssistantOpen: boolean;
  mobileSheetTab: null | 'add' | 'tools' | 'sculpt' | 'inspect' | 'ai' | 'timeline' | 'project';
  forceMobilePreview: boolean;
  viewportResetSignal: number;
  statusToast: string | null;

  // Actions
  setStatusToast: (msg: string | null) => void;
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  setInteractionMode: (mode: InteractionMode) => void;
  setActiveTool: (tool: ActiveTool) => void;
  setEditSubMode: (sub: EditSubMode) => void;
  setRightTab: (tab: StudioState['activeRightTab']) => void;
  setActiveModal: (modal: StudioState['activeModal']) => void;
  setAiAssistantOpen: (open: boolean) => void;
  setMobileSheetTab: (tab: StudioState['mobileSheetTab']) => void;
  setForceMobilePreview: (val: boolean) => void;
  triggerViewportReset: () => void;

  // Selection
  selectObject: (id: string | null, additive?: boolean) => void;
  setSubSelection: (type: 'vertex' | 'edge' | 'face', items: any[], additive?: boolean) => void;
  clearSubSelection: () => void;
  selectBone: (boneId: string | null) => void;

  // Object CRUD & Hierarchy
  addPrimitive: (primitive: PrimitiveType, options?: { textString?: string; name?: string }) => string;
  addLight: (lightType: LightType, options?: { color?: string; intensity?: number }) => string;
  addCamera: (name?: string) => string;
  addBipedRig: () => string;
  importObjects: (newObjects: SceneObject[]) => void;
  insertBlueprint: (blueprint: AI3DBlueprint) => string;

  duplicateSelected: () => void;
  deleteSelected: () => void;
  renameObject: (id: string, name: string) => void;
  toggleObjectVisibility: (id: string) => void;
  toggleObjectLock: (id: string) => void;
  groupSelected: () => void;
  ungroupSelected: () => void;
  parentObject: (childId: string, parentId: string | null) => void;

  // Transform & Geometry Ops
  updateObjectTransform: (id: string, patch: Partial<TransformData>, recordHistory?: boolean) => void;
  updateBoneRotation: (rigId: string, boneId: string, rotation: [number, number, number]) => void;
  updateObjectMeshData: (id: string, meshData: MeshGeometryData, recordHistory?: boolean) => void;

  // Edit Mode ops
  editExtrude: (distance?: number) => void;
  editInset: (amount?: number) => void;
  editBevel: (amount?: number) => void;
  editSubdivide: () => void;
  editLoopCut: (axis: 'x' | 'y' | 'z') => void;
  editKnifeCut: () => void;
  editMergeVertices: () => void;
  editDeleteGeometry: () => void;
  editTransformSelection: (
    deltaPos: [number, number, number],
    scaleVec?: [number, number, number],
    rotDeg?: [number, number, number]
  ) => void;

  // Sculpting
  updateSculptSettings: (patch: Partial<SculptSettings>) => void;
  subdivideForSculpt: () => void;

  // Materials
  updateObjectMaterial: (id: string, patch: Partial<MaterialData>) => void;
  applyMaterialPreset: (id: string, preset: MaterialPreset) => void;

  // Modifiers
  addModifier: (id: string, type: ModifierType) => void;
  updateModifier: (objId: string, modId: string, patch: Partial<ModifierItem>) => void;
  removeModifier: (objId: string, modId: string) => void;
  applyModifierToMesh: (objId: string, modId: string) => void;

  // Light & Camera & Environment
  updateLightData: (id: string, patch: Partial<LightData>) => void;
  updateCameraData: (id: string, patch: Partial<CameraData>) => void;
  setActiveCamera: (id: string | null) => void;
  setViewProjection: (proj: 'perspective' | 'orthographic') => void;
  setEnvironmentPreset: (preset: EnvironmentPreset) => void;
  updateEnvironment: (patch: Partial<EnvironmentSettings>) => void;
  updateRenderSettings: (patch: Partial<RenderSettings>) => void;
  setRenderPreviewUrl: (url: string | null) => void;

  // Measure
  setMeasurePoint: (pt: [number, number, number]) => void;
  clearMeasure: () => void;

  // Animation
  setCurrentFrame: (frame: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setLoopAnimation: (loop: boolean) => void;
  setFps: (fps: number) => void;
  setFrameRange: (start: number, end: number) => void;
  insertKeyframe: (objectId?: string) => void;
  deleteKeyframe: (objectId: string, frame: number) => void;
  addQuickRotationAnimation: (objectId: string, type: 'rotate_y' | 'bounce' | 'orbit', durationFrames?: number) => void;

  // Project Management
  newProject: (name?: string) => void;
  loadProject: (project: ProjectRecord) => void;
  renameProject: (name: string) => void;
  markSaved: () => void;
  exportProjectRecord: (thumbnailDataUrl?: string) => ProjectRecord;
}

function cloneObjects(objs: SceneObject[]): SceneObject[] {
  return JSON.parse(JSON.stringify(objs));
}

function cloneTracks(tracks: AnimationTrack[]): AnimationTrack[] {
  return JSON.parse(JSON.stringify(tracks));
}

function defaultModifier(type: ModifierType): ModifierItem {
  const names: Record<ModifierType, string> = {
    subdivision: 'Subdivision Surface',
    mirror: 'Mirror',
    array: 'Array',
    bevel: 'Bevel',
    solidify: 'Solidify',
    decimate: 'Decimate',
    smooth: 'Smooth',
    wireframe: 'Wireframe',
  };
  return {
    id: uid('mod'),
    type,
    name: names[type],
    enabled: true,
    levels: 1,
    axisX: true,
    axisY: false,
    axisZ: false,
    count: 3,
    offsetX: 1.8,
    offsetY: 0,
    offsetZ: 0,
    bevelAmount: 0.12,
    thickness: 0.12,
    ratio: 0.5,
    iterations: 2,
    factor: 0.5,
    wireThickness: 0.035,
  };
}

export const useStudioStore = create<StudioState>((set, get) => ({
  projectId: uid('proj'),
  projectName: 'Untitled Studio Scene',
  dirty: false,
  lastSavedAt: null,

  objects: createStarterScene(),
  selectedObjectIds: ['obj_cube_1'],
  activeObjectId: 'obj_cube_1',

  interactionMode: 'object',
  activeTool: 'select',
  editSubMode: 'face',
  selectedVertices: [],
  selectedEdges: [],
  selectedFaces: [],
  selectedBoneId: null,

  sculptSettings: {
    brush: 'draw',
    radius: 0.45,
    strength: 0.55,
    symmetryX: false,
    symmetryY: false,
    symmetryZ: false,
    invert: false,
  },

  measureState: { pointA: null, pointB: null, distance: null },

  environment: {
    preset: 'studio',
    bgColor: '#17191e',
    ambientIntensity: 0.45,
    envIntensity: 1.0,
    showGrid: true,
    showAxes: true,
    showWireframeOverlay: false,
    shadowsEnabled: true,
    exposure: 1.08,
  },
  activeCameraId: null,
  viewProjection: 'perspective',
  renderSettings: {
    width: 1920,
    height: 1080,
    format: 'png',
    quality: 0.95,
    shadows: true,
    dofBlur: 0,
    samplesLabel: 'Real-Time WebGL Multisampled',
  },
  renderPreviewUrl: null,

  fps: 30,
  startFrame: 1,
  endFrame: 120,
  currentFrame: 1,
  isPlaying: false,
  loopAnimation: true,
  tracks: [],

  past: [],
  future: [],

  activeRightTab: 'outliner',
  activeModal: null,
  aiAssistantOpen: false,
  mobileSheetTab: null,
  forceMobilePreview: false,
  viewportResetSignal: 0,
  statusToast: null,

  setStatusToast: (msg) => set({ statusToast: msg }),

  pushHistory: () => {
    const s = get();
    const snap: HistorySnapshot = {
      objects: cloneObjects(s.objects),
      tracks: cloneTracks(s.tracks),
      selectedObjectIds: [...s.selectedObjectIds],
      activeObjectId: s.activeObjectId,
    };
    const nextPast = [...s.past.slice(-34), snap];
    set({ past: nextPast, future: [], dirty: true });
  },

  undo: () => {
    const s = get();
    if (s.past.length === 0) return;
    const prev = s.past[s.past.length - 1];
    const currentSnap: HistorySnapshot = {
      objects: cloneObjects(s.objects),
      tracks: cloneTracks(s.tracks),
      selectedObjectIds: [...s.selectedObjectIds],
      activeObjectId: s.activeObjectId,
    };
    set({
      objects: prev.objects,
      tracks: prev.tracks,
      selectedObjectIds: prev.selectedObjectIds,
      activeObjectId: prev.activeObjectId,
      past: s.past.slice(0, -1),
      future: [currentSnap, ...s.future.slice(0, 34)],
      selectedVertices: [],
      selectedEdges: [],
      selectedFaces: [],
      dirty: true,
      statusToast: 'Undo',
    });
  },

  redo: () => {
    const s = get();
    if (s.future.length === 0) return;
    const next = s.future[0];
    const currentSnap: HistorySnapshot = {
      objects: cloneObjects(s.objects),
      tracks: cloneTracks(s.tracks),
      selectedObjectIds: [...s.selectedObjectIds],
      activeObjectId: s.activeObjectId,
    };
    set({
      objects: next.objects,
      tracks: next.tracks,
      selectedObjectIds: next.selectedObjectIds,
      activeObjectId: next.activeObjectId,
      past: [...s.past, currentSnap],
      future: s.future.slice(1),
      selectedVertices: [],
      selectedEdges: [],
      selectedFaces: [],
      dirty: true,
      statusToast: 'Redo',
    });
  },

  setInteractionMode: (mode) => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId);
    if ((mode === 'edit' || mode === 'sculpt') && (!active || active.type !== 'mesh')) {
      const firstMesh = s.objects.find((o) => o.type === 'mesh');
      if (firstMesh) {
        set({
          activeObjectId: firstMesh.id,
          selectedObjectIds: [firstMesh.id],
          interactionMode: mode,
          activeTool: mode === 'sculpt' ? 'sculpt' : 'select',
          selectedVertices: [],
          selectedEdges: [],
          selectedFaces: [],
        });
        return;
      }
      set({ statusToast: 'Select a Mesh object to enter Edit or Sculpt Mode.' });
      return;
    }
    set({
      interactionMode: mode,
      activeTool: mode === 'sculpt' ? 'sculpt' : s.activeTool === 'sculpt' ? 'select' : s.activeTool,
      selectedVertices: [],
      selectedEdges: [],
      selectedFaces: [],
    });
  },

  setActiveTool: (tool) => {
    const s = get();
    if (tool === 'sculpt') {
      s.setInteractionMode('sculpt');
    } else if (['extrude', 'inset', 'loopcut', 'knife', 'bevel'].includes(tool)) {
      if (s.interactionMode !== 'edit') s.setInteractionMode('edit');
      set({ activeTool: tool });
    } else {
      set({ activeTool: tool });
    }
  },

  setEditSubMode: (sub) => set({ editSubMode: sub, selectedVertices: [], selectedEdges: [], selectedFaces: [] }),
  setRightTab: (tab) => set({ activeRightTab: tab }),
  setActiveModal: (modal) => set({ activeModal: modal }),
  setAiAssistantOpen: (open) => set({ aiAssistantOpen: open }),
  setMobileSheetTab: (tab) => set({ mobileSheetTab: tab }),
  setForceMobilePreview: (val) => set({ forceMobilePreview: val }),
  triggerViewportReset: () => set((s) => ({ viewportResetSignal: s.viewportResetSignal + 1 })),

  selectObject: (id, additive = false) => {
    if (!id) {
      set({ selectedObjectIds: [], activeObjectId: null, selectedVertices: [], selectedEdges: [], selectedFaces: [] });
      return;
    }
    const s = get();
    if (additive) {
      const exists = s.selectedObjectIds.includes(id);
      const next = exists ? s.selectedObjectIds.filter((x) => x !== id) : [...s.selectedObjectIds, id];
      set({
        selectedObjectIds: next,
        activeObjectId: exists ? next[next.length - 1] || null : id,
        selectedVertices: [],
        selectedEdges: [],
        selectedFaces: [],
      });
    } else {
      set({
        selectedObjectIds: [id],
        activeObjectId: id,
        selectedVertices: [],
        selectedEdges: [],
        selectedFaces: [],
      });
    }
  },

  setSubSelection: (type, items, additive = false) => {
    const s = get();
    if (type === 'vertex') {
      const next = additive ? Array.from(new Set([...s.selectedVertices, ...items])) : items;
      set({ selectedVertices: next });
    } else if (type === 'edge') {
      const next = additive ? [...s.selectedEdges, ...items] : items;
      set({ selectedEdges: next });
    } else {
      const next = additive ? Array.from(new Set([...s.selectedFaces, ...items])) : items;
      set({ selectedFaces: next });
    }
  },

  clearSubSelection: () => set({ selectedVertices: [], selectedEdges: [], selectedFaces: [] }),
  selectBone: (boneId) => set({ selectedBoneId: boneId }),

  addPrimitive: (primitive, options) => {
    const s = get();
    s.pushHistory();
    const id = uid('mesh');
    const count = s.objects.filter((o) => o.type === 'mesh').length + 1;
    const meshData = createPrimitiveMeshData(primitive, { textString: options?.textString });
    const labelMap: Record<PrimitiveType, string> = {
      cube: 'Cube',
      sphere: 'UV Sphere',
      cylinder: 'Cylinder',
      cone: 'Cone',
      torus: 'Torus',
      plane: 'Plane',
      text: '3D Text',
      icosahedron: 'Icosahedron',
      torusknot: 'Torus Knot',
      capsule: 'Capsule',
      vase: 'Lathe Vase',
      gear: 'Gear',
      arch: 'Arch',
      custom: 'Custom Mesh',
    };
    const obj: SceneObject = {
      id,
      name: options?.name || `${labelMap[primitive]}.${String(count).padStart(2, '0')}`,
      type: 'mesh',
      parentId: null,
      visible: true,
      locked: false,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      meshData,
      material: createDefaultMaterial('custom', '#a1a8b5'),
      modifiers: [],
    };
    set((st) => ({
      objects: [...st.objects, obj],
      selectedObjectIds: [id],
      activeObjectId: id,
      interactionMode: 'object',
      statusToast: `Added ${obj.name}`,
    }));
    return id;
  },

  addLight: (lightType, options) => {
    const s = get();
    s.pushHistory();
    const id = uid('light');
    const label = `${lightType.charAt(0).toUpperCase() + lightType.slice(1)} Light`;
    const obj: SceneObject = {
      id,
      name: label,
      type: 'light',
      parentId: null,
      visible: true,
      locked: false,
      transform: { position: [2, 5, 2], rotation: [0, 0, 0], scale: [1, 1, 1] },
      lightData: {
        lightType,
        color: options?.color || '#ffffff',
        intensity: options?.intensity ?? (lightType === 'ambient' ? 0.6 : 2.0),
        distance: 35,
        angle: 0.55,
        penumbra: 0.35,
        castShadow: lightType !== 'ambient',
      },
    };
    set((st) => ({
      objects: [...st.objects, obj],
      selectedObjectIds: [id],
      activeObjectId: id,
      activeRightTab: 'lighting',
      statusToast: `Added ${label}`,
    }));
    return id;
  },

  addCamera: (name) => {
    const s = get();
    s.pushHistory();
    const id = uid('cam');
    const count = s.objects.filter((o) => o.type === 'camera').length + 1;
    const obj: SceneObject = {
      id,
      name: name || `Camera.${String(count).padStart(2, '0')}`,
      type: 'camera',
      parentId: null,
      visible: true,
      locked: false,
      transform: { position: [4, 2.8, 5], rotation: [-0.35, 0.6, 0], scale: [1, 1, 1] },
      cameraData: {
        cameraType: 'perspective',
        fov: 45,
        near: 0.1,
        far: 200,
        orthoSize: 6,
        dofEnabled: false,
        dofFocus: 6,
        dofAperture: 0.02,
      },
    };
    set((st) => ({
      objects: [...st.objects, obj],
      selectedObjectIds: [id],
      activeObjectId: id,
      activeRightTab: 'camera',
      statusToast: `Added ${obj.name}`,
    }));
    return id;
  },

  addBipedRig: () => {
    const s = get();
    s.pushHistory();
    const id = uid('rig');
    const bones: RigBone[] = [
      { id: 'hips', name: 'Root / Hips', parentId: null, position: [0, 1.0, 0], rotation: [0, 0, 0], length: 0.35 },
      { id: 'spine', name: 'Spine', parentId: 'hips', position: [0, 0.35, 0], rotation: [0, 0, 0], length: 0.5 },
      { id: 'head', name: 'Head', parentId: 'spine', position: [0, 0.55, 0], rotation: [0, 0, 0], length: 0.35 },
      { id: 'arm_l', name: 'Left Arm', parentId: 'spine', position: [-0.38, 0.42, 0], rotation: [0, 0, -0.3], length: 0.65 },
      { id: 'arm_r', name: 'Right Arm', parentId: 'spine', position: [0.38, 0.42, 0], rotation: [0, 0, 0.3], length: 0.65 },
      { id: 'leg_l', name: 'Left Leg', parentId: 'hips', position: [-0.2, 0, 0], rotation: [0, 0, 0], length: 0.95 },
      { id: 'leg_r', name: 'Right Leg', parentId: 'hips', position: [0.2, 0, 0], rotation: [0, 0, 0], length: 0.95 },
    ];
    const obj: SceneObject = {
      id,
      name: 'Biped Character Rig',
      type: 'rig',
      parentId: null,
      visible: true,
      locked: false,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      bones,
    };
    set((st) => ({
      objects: [...st.objects, obj],
      selectedObjectIds: [id],
      activeObjectId: id,
      selectedBoneId: 'spine',
      activeRightTab: 'rigging',
      statusToast: 'Created Biped Armature Rig',
    }));
    return id;
  },

  importObjects: (newObjects) => {
    const s = get();
    s.pushHistory();
    const firstId = newObjects[0]?.id || null;
    set((st) => ({
      objects: [...st.objects, ...newObjects],
      selectedObjectIds: firstId ? [firstId] : [],
      activeObjectId: firstId,
      statusToast: `Imported ${newObjects.length} object(s)`,
    }));
  },

  insertBlueprint: (blueprint) => {
    const s = get();
    s.pushHistory();
    const { group, children } = blueprintToSceneObjects(blueprint);
    const nextObjects = [...s.objects, group, ...children];
    const patch: Partial<StudioState> = {
      objects: nextObjects,
      selectedObjectIds: [group.id],
      activeObjectId: group.id,
      interactionMode: 'object',
      statusToast: `Generated "${group.name}" (${children.length} parts)`,
    };
    set(patch);
    if (blueprint.recommendedEnvironment) {
      get().setEnvironmentPreset(blueprint.recommendedEnvironment);
    }
    return group.id;
  },

  duplicateSelected: () => {
    const s = get();
    if (s.selectedObjectIds.length === 0) return;
    s.pushHistory();
    const idMap = new Map<string, string>();
    const toDup = new Set<string>();

    const collect = (id: string) => {
      toDup.add(id);
      s.objects.filter((o) => o.parentId === id).forEach((c) => collect(c.id));
    };
    s.selectedObjectIds.forEach(collect);

    const copies: SceneObject[] = [];
    s.objects
      .filter((o) => toDup.has(o.id))
      .forEach((o) => {
        const newId = uid(o.type);
        idMap.set(o.id, newId);
        const clone = cloneObjects([o])[0];
        clone.id = newId;
        clone.name = `${o.name}.copy`;
        if (!o.parentId || !toDup.has(o.parentId)) {
          clone.transform.position[0] += 0.8;
        }
        copies.push(clone);
      });

    copies.forEach((c) => {
      if (c.parentId && idMap.has(c.parentId)) {
        c.parentId = idMap.get(c.parentId)!;
      }
    });

    const topIds = s.selectedObjectIds.map((oldId) => idMap.get(oldId)!).filter(Boolean);
    set((st) => ({
      objects: [...st.objects, ...copies],
      selectedObjectIds: topIds,
      activeObjectId: topIds[0] || null,
      statusToast: `Duplicated ${copies.length} object(s)`,
    }));
  },

  deleteSelected: () => {
    const s = get();
    if (s.selectedObjectIds.length === 0) return;
    s.pushHistory();
    const toDelete = new Set<string>();
    const collect = (id: string) => {
      toDelete.add(id);
      s.objects.filter((o) => o.parentId === id).forEach((c) => collect(c.id));
    };
    s.selectedObjectIds.forEach(collect);

    const remaining = s.objects.filter((o) => !toDelete.has(o.id));
    const remainingTracks = s.tracks.filter((t) => !toDelete.has(t.objectId));
    set({
      objects: remaining,
      tracks: remainingTracks,
      selectedObjectIds: [],
      activeObjectId: null,
      interactionMode: 'object',
      statusToast: `Deleted ${toDelete.size} object(s)`,
    });
  },

  renameObject: (id, name) => {
    get().pushHistory();
    set((st) => ({
      objects: st.objects.map((o) => (o.id === id ? { ...o, name: name.trim() || o.name } : o)),
    }));
  },

  toggleObjectVisibility: (id) => {
    set((st) => ({
      objects: st.objects.map((o) => (o.id === id ? { ...o, visible: !o.visible } : o)),
      dirty: true,
    }));
  },

  toggleObjectLock: (id) => {
    set((st) => ({
      objects: st.objects.map((o) => (o.id === id ? { ...o, locked: !o.locked } : o)),
      dirty: true,
    }));
  },

  groupSelected: () => {
    const s = get();
    if (s.selectedObjectIds.length === 0) return;
    s.pushHistory();
    const groupId = uid('grp');
    const group: SceneObject = {
      id: groupId,
      name: `Group.${s.objects.filter((o) => o.type === 'group').length + 1}`,
      type: 'group',
      parentId: null,
      visible: true,
      locked: false,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    };
    const selSet = new Set(s.selectedObjectIds);
    set((st) => ({
      objects: [...st.objects.map((o) => (selSet.has(o.id) ? { ...o, parentId: groupId } : o)), group],
      selectedObjectIds: [groupId],
      activeObjectId: groupId,
      statusToast: `Grouped ${selSet.size} object(s)`,
    }));
  },

  ungroupSelected: () => {
    const s = get();
    const groups = s.objects.filter((o) => s.selectedObjectIds.includes(o.id) && o.type === 'group');
    if (groups.length === 0) return;
    s.pushHistory();
    const groupIds = new Set(groups.map((g) => g.id));
    const parentLookup = new Map(groups.map((g) => [g.id, g.parentId]));
    set((st) => ({
      objects: st.objects
        .filter((o) => !groupIds.has(o.id))
        .map((o) => (o.parentId && groupIds.has(o.parentId) ? { ...o, parentId: parentLookup.get(o.parentId) ?? null } : o)),
      selectedObjectIds: [],
      activeObjectId: null,
      statusToast: 'Ungrouped',
    }));
  },

  parentObject: (childId, parentId) => {
    if (childId === parentId) return;
    get().pushHistory();
    set((st) => ({
      objects: st.objects.map((o) => (o.id === childId ? { ...o, parentId } : o)),
      statusToast: parentId ? 'Parented object' : 'Unparented object',
    }));
  },

  updateObjectTransform: (id, patch, recordHistory = false) => {
    if (recordHistory) get().pushHistory();
    set((st) => ({
      objects: st.objects.map((o) =>
        o.id === id ? { ...o, transform: { ...o.transform, ...patch } } : o
      ),
      dirty: true,
    }));
  },

  updateBoneRotation: (rigId, boneId, rotation) => {
    set((st) => ({
      objects: st.objects.map((o) => {
        if (o.id !== rigId || !o.bones) return o;
        return {
          ...o,
          bones: o.bones.map((b) => (b.id === boneId ? { ...b, rotation } : b)),
        };
      }),
      dirty: true,
    }));
  },

  updateObjectMeshData: (id, meshData, recordHistory = true) => {
    if (recordHistory) get().pushHistory();
    set((st) => ({
      objects: st.objects.map((o) => (o.id === id ? { ...o, meshData } : o)),
      dirty: true,
    }));
  },

  editExtrude: (distance = 0.35) => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    const faces = s.selectedFaces.length > 0 ? s.selectedFaces : [0, 1];
    s.pushHistory();
    const res = extrudeFaces(active.meshData, faces, distance);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: res.data } : o)),
      selectedFaces: res.newSelectedFaces,
      statusToast: `Extruded ${faces.length} face(s)`,
    }));
  },

  editInset: (amount = 0.25) => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    const faces = s.selectedFaces.length > 0 ? s.selectedFaces : [0, 1];
    s.pushHistory();
    const res = insetFaces(active.meshData, faces, amount);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: res.data } : o)),
      selectedFaces: res.newSelectedFaces,
      statusToast: `Inset ${faces.length} face(s)`,
    }));
  },

  editBevel: (amount = 0.14) => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    s.pushHistory();
    const res = bevelMesh(active.meshData, s.selectedFaces, amount);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: res.data } : o)),
      selectedFaces: res.newSelectedFaces,
      statusToast: 'Applied Bevel',
    }));
  },

  editSubdivide: () => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    s.pushHistory();
    const nextMesh = subdivideFaces(active.meshData, s.selectedFaces);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: nextMesh } : o)),
      selectedFaces: [],
      selectedVertices: [],
      statusToast: 'Subdivided mesh',
    }));
  },

  editLoopCut: (axis = 'y') => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    s.pushHistory();
    const nextMesh = sliceMeshWithPlane(active.meshData, axis);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: nextMesh } : o)),
      statusToast: `Loop Cut along ${axis.toUpperCase()} axis`,
    }));
  },

  editKnifeCut: () => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    s.pushHistory();
    const nextMesh = sliceMeshWithPlane(active.meshData, 'x', 0.05);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: nextMesh } : o)),
      statusToast: 'Applied Knife Slice',
    }));
  },

  editMergeVertices: () => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    const verts = getSelectedVertexIndices(
      active.meshData,
      s.editSubMode,
      s.selectedVertices,
      s.selectedEdges,
      s.selectedFaces
    );
    if (verts.length < 2) {
      set({ statusToast: 'Select at least 2 vertices/edges to merge.' });
      return;
    }
    s.pushHistory();
    const nextMesh = mergeSelectedVertices(active.meshData, verts);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: nextMesh } : o)),
      selectedVertices: [],
      selectedEdges: [],
      selectedFaces: [],
      statusToast: `Merged ${verts.length} vertices`,
    }));
  },

  editDeleteGeometry: () => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    if (s.selectedVertices.length === 0 && s.selectedFaces.length === 0) {
      set({ statusToast: 'Select vertices or faces to delete.' });
      return;
    }
    s.pushHistory();
    const nextMesh = deleteSelectedGeometry(
      active.meshData,
      s.editSubMode,
      s.selectedVertices,
      s.selectedFaces
    );
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: nextMesh } : o)),
      selectedVertices: [],
      selectedFaces: [],
      statusToast: 'Deleted selected geometry',
    }));
  },

  editTransformSelection: (deltaPos, scaleVec = [1, 1, 1], rotDeg = [0, 0, 0]) => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    const verts = getSelectedVertexIndices(
      active.meshData,
      s.editSubMode,
      s.selectedVertices,
      s.selectedEdges,
      s.selectedFaces
    );
    if (verts.length === 0) {
      set({ statusToast: 'Tap or click vertices/edges/faces to select them first.' });
      return;
    }
    s.pushHistory();
    const nextMesh = transformSubElements(active.meshData, verts, deltaPos, scaleVec, rotDeg);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: nextMesh } : o)),
    }));
  },

  updateSculptSettings: (patch) =>
    set((st) => ({ sculptSettings: { ...st.sculptSettings, ...patch } })),

  subdivideForSculpt: () => {
    const s = get();
    const active = s.objects.find((o) => o.id === s.activeObjectId && o.type === 'mesh');
    if (!active?.meshData) return;
    if (active.meshData.positions.length / 3 > 16000) {
      set({ statusToast: 'Max mobile sculpt subdivision reached for smooth performance.' });
      return;
    }
    s.pushHistory();
    const nextMesh = subdivideFaces(active.meshData, []);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === active.id ? { ...o, meshData: nextMesh } : o)),
      statusToast: `Subdivided for Sculpting (${Math.round(nextMesh.positions.length / 3)} verts)`,
    }));
  },

  updateObjectMaterial: (id, patch) => {
    set((st) => ({
      objects: st.objects.map((o) =>
        o.id === id && o.material ? { ...o, material: { ...o.material, ...patch } } : o
      ),
      dirty: true,
    }));
  },

  applyMaterialPreset: (id, preset) => {
    get().pushHistory();
    const mat = createDefaultMaterial(preset);
    set((st) => ({
      objects: st.objects.map((o) => (o.id === id ? { ...o, material: mat } : o)),
      statusToast: `Applied ${mat.name} material`,
    }));
  },

  addModifier: (id, type) => {
    get().pushHistory();
    const mod = defaultModifier(type);
    set((st) => ({
      objects: st.objects.map((o) =>
        o.id === id ? { ...o, modifiers: [...(o.modifiers || []), mod] } : o
      ),
      statusToast: `Added ${mod.name} modifier`,
    }));
  },

  updateModifier: (objId, modId, patch) => {
    set((st) => ({
      objects: st.objects.map((o) =>
        o.id === objId
          ? {
              ...o,
              modifiers: (o.modifiers || []).map((m) => (m.id === modId ? { ...m, ...patch } : m)),
            }
          : o
      ),
      dirty: true,
    }));
  },

  removeModifier: (objId, modId) => {
    get().pushHistory();
    set((st) => ({
      objects: st.objects.map((o) =>
        o.id === objId ? { ...o, modifiers: (o.modifiers || []).filter((m) => m.id !== modId) } : o
      ),
    }));
  },

  applyModifierToMesh: async (objId, modId) => {
    const s = get();
    const obj = s.objects.find((o) => o.id === objId);
    if (!obj?.meshData) return;
    const mod = (obj.modifiers || []).find((m) => m.id === modId);
    if (!mod) return;
    s.pushHistory();
    const { evaluateModifierStack } = await import('../engine/modifiers');
    const baked = evaluateModifierStack(obj.meshData, [mod]);
    set((st) => ({
      objects: st.objects.map((o) =>
        o.id === objId
          ? { ...o, meshData: baked, modifiers: (o.modifiers || []).filter((m) => m.id !== modId) }
          : o
      ),
      statusToast: `Applied ${mod.name} to base geometry`,
    }));
  },

  updateLightData: (id, patch) => {
    set((st) => ({
      objects: st.objects.map((o) =>
        o.id === id && o.lightData ? { ...o, lightData: { ...o.lightData, ...patch } } : o
      ),
      dirty: true,
    }));
  },

  updateCameraData: (id, patch) => {
    set((st) => ({
      objects: st.objects.map((o) =>
        o.id === id && o.cameraData ? { ...o, cameraData: { ...o.cameraData, ...patch } } : o
      ),
      dirty: true,
    }));
  },

  setActiveCamera: (id) => set({ activeCameraId: id }),
  setViewProjection: (proj) => set({ viewProjection: proj }),

  setEnvironmentPreset: (preset) => {
    const p = ENV_PRESETS[preset];
    set((st) => ({
      environment: { ...st.environment, preset, ...p },
      dirty: true,
    }));
  },

  updateEnvironment: (patch) =>
    set((st) => ({ environment: { ...st.environment, ...patch }, dirty: true })),

  updateRenderSettings: (patch) =>
    set((st) => ({ renderSettings: { ...st.renderSettings, ...patch } })),

  setRenderPreviewUrl: (url) => set({ renderPreviewUrl: url }),

  setMeasurePoint: (pt) => {
    const s = get();
    if (!s.measureState.pointA || (s.measureState.pointA && s.measureState.pointB)) {
      set({ measureState: { pointA: pt, pointB: null, distance: null } });
    } else {
      const a = s.measureState.pointA;
      const d = Math.hypot(pt[0] - a[0], pt[1] - a[1], pt[2] - a[2]);
      set({ measureState: { pointA: a, pointB: pt, distance: d } });
    }
  },
  clearMeasure: () => set({ measureState: { pointA: null, pointB: null, distance: null } }),

  setCurrentFrame: (frame) => {
    const s = get();
    const clamped = Math.max(s.startFrame, Math.min(s.endFrame, Math.round(frame)));
    set({ currentFrame: clamped });
  },
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setLoopAnimation: (loop) => set({ loopAnimation: loop }),
  setFps: (fps) => set({ fps }),
  setFrameRange: (start, end) => set({ startFrame: Math.max(1, start), endFrame: Math.max(start + 1, end) }),

  insertKeyframe: (objectId) => {
    const s = get();
    const targetId = objectId || s.activeObjectId;
    if (!targetId) return;
    const obj = s.objects.find((o) => o.id === targetId);
    if (!obj) return;
    s.pushHistory();

    const boneRotations: Record<string, [number, number, number]> | undefined = obj.bones
      ? Object.fromEntries(obj.bones.map((b) => [b.id, [...b.rotation] as [number, number, number]]))
      : undefined;

    const kf = {
      frame: s.currentFrame,
      position: [...obj.transform.position] as [number, number, number],
      rotation: [...obj.transform.rotation] as [number, number, number],
      scale: [...obj.transform.scale] as [number, number, number],
      boneRotations,
    };

    const existingTrack = s.tracks.find((t) => t.objectId === targetId);
    let nextTracks: AnimationTrack[];
    if (existingTrack) {
      const filtered = existingTrack.keyframes.filter((k) => k.frame !== s.currentFrame);
      const merged = [...filtered, kf].sort((a, b) => a.frame - b.frame);
      nextTracks = s.tracks.map((t) => (t.objectId === targetId ? { ...t, keyframes: merged } : t));
    } else {
      nextTracks = [...s.tracks, { objectId: targetId, keyframes: [kf] }];
    }
    set({ tracks: nextTracks, statusToast: `Keyframe inserted at frame ${s.currentFrame}` });
  },

  deleteKeyframe: (objectId, frame) => {
    get().pushHistory();
    set((st) => ({
      tracks: st.tracks
        .map((t) =>
          t.objectId === objectId ? { ...t, keyframes: t.keyframes.filter((k) => k.frame !== frame) } : t
        )
        .filter((t) => t.keyframes.length > 0),
    }));
  },

  addQuickRotationAnimation: (objectId, type, durationFrames = 120) => {
    const s = get();
    const obj = s.objects.find((o) => o.id === objectId);
    if (!obj) return;
    s.pushHistory();
    const p = obj.transform.position;
    const r = obj.transform.rotation;
    const sc = obj.transform.scale;
    const endF = Math.max(30, durationFrames);

    const kfs =
      type === 'rotate_y'
        ? [
            { frame: 1, position: [...p] as [number, number, number], rotation: [...r] as [number, number, number], scale: [...sc] as [number, number, number] },
            { frame: Math.round(endF / 2), position: [...p] as [number, number, number], rotation: [r[0], r[1] + Math.PI, r[2]] as [number, number, number], scale: [...sc] as [number, number, number] },
            { frame: endF, position: [...p] as [number, number, number], rotation: [r[0], r[1] + Math.PI * 2, r[2]] as [number, number, number], scale: [...sc] as [number, number, number] },
          ]
        : type === 'bounce'
          ? [
              { frame: 1, position: [p[0], p[1], p[2]] as [number, number, number], rotation: [...r] as [number, number, number], scale: [...sc] as [number, number, number] },
              { frame: Math.round(endF / 2), position: [p[0], p[1] + 1.4, p[2]] as [number, number, number], rotation: [...r] as [number, number, number], scale: [...sc] as [number, number, number] },
              { frame: endF, position: [p[0], p[1], p[2]] as [number, number, number], rotation: [...r] as [number, number, number], scale: [...sc] as [number, number, number] },
            ]
          : [
              { frame: 1, position: [2.2, p[1], 0] as [number, number, number], rotation: [...r] as [number, number, number], scale: [...sc] as [number, number, number] },
              { frame: Math.round(endF * 0.25), position: [0, p[1], 2.2] as [number, number, number], rotation: [r[0], r[1] + Math.PI * 0.5, r[2]] as [number, number, number], scale: [...sc] as [number, number, number] },
              { frame: Math.round(endF * 0.5), position: [-2.2, p[1], 0] as [number, number, number], rotation: [r[0], r[1] + Math.PI, r[2]] as [number, number, number], scale: [...sc] as [number, number, number] },
              { frame: Math.round(endF * 0.75), position: [0, p[1], -2.2] as [number, number, number], rotation: [r[0], r[1] + Math.PI * 1.5, r[2]] as [number, number, number], scale: [...sc] as [number, number, number] },
              { frame: endF, position: [2.2, p[1], 0] as [number, number, number], rotation: [r[0], r[1] + Math.PI * 2, r[2]] as [number, number, number], scale: [...sc] as [number, number, number] },
            ];

    set((st) => ({
      tracks: [...st.tracks.filter((t) => t.objectId !== objectId), { objectId, keyframes: kfs }],
      endFrame: Math.max(st.endFrame, endF),
      isPlaying: true,
      statusToast: `Animated ${obj.name}`,
    }));
  },

  newProject: (name = 'Untitled Studio Scene') => {
    set({
      projectId: uid('proj'),
      projectName: name,
      dirty: false,
      lastSavedAt: null,
      objects: createStarterScene(),
      tracks: [],
      selectedObjectIds: ['obj_cube_1'],
      activeObjectId: 'obj_cube_1',
      interactionMode: 'object',
      activeTool: 'select',
      currentFrame: 1,
      isPlaying: false,
      past: [],
      future: [],
      activeCameraId: null,
      statusToast: `Created new project "${name}"`,
    });
  },

  loadProject: (project) => {
    set({
      projectId: project.id,
      projectName: project.name,
      dirty: false,
      lastSavedAt: project.updatedAt,
      objects: project.objects,
      tracks: project.tracks || [],
      environment: project.environment || get().environment,
      fps: project.fps || 30,
      startFrame: project.startFrame || 1,
      endFrame: project.endFrame || 120,
      currentFrame: project.startFrame || 1,
      isPlaying: false,
      selectedObjectIds: project.objects[0] ? [project.objects[0].id] : [],
      activeObjectId: project.objects[0]?.id || null,
      interactionMode: 'object',
      past: [],
      future: [],
      statusToast: `Loaded "${project.name}"`,
    });
  },

  renameProject: (name) => set({ projectName: name.trim() || 'Untitled Studio Scene', dirty: true }),
  markSaved: () => set({ dirty: false, lastSavedAt: Date.now() }),

  exportProjectRecord: (thumbnailDataUrl) => {
    const s = get();
    const now = Date.now();
    return {
      id: s.projectId,
      name: s.projectName,
      createdAt: s.lastSavedAt || now,
      updatedAt: now,
      thumbnailDataUrl,
      objects: cloneObjects(s.objects),
      tracks: cloneTracks(s.tracks),
      environment: { ...s.environment },
      fps: s.fps,
      startFrame: s.startFrame,
      endFrame: s.endFrame,
    };
  },
}));
