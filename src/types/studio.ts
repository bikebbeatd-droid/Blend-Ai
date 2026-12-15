export type InteractionMode = 'object' | 'edit' | 'sculpt';
export type EditSubMode = 'vertex' | 'edge' | 'face';

export type ActiveTool =
  | 'select'
  | 'move'
  | 'rotate'
  | 'scale'
  | 'transform'
  | 'extrude'
  | 'inset'
  | 'loopcut'
  | 'knife'
  | 'bevel'
  | 'sculpt'
  | 'measure';

export type SculptBrushType =
  | 'draw'
  | 'smooth'
  | 'grab'
  | 'inflate'
  | 'flatten'
  | 'crease'
  | 'pinch'
  | 'clay';

export type MaterialPreset =
  | 'custom'
  | 'wood'
  | 'metal'
  | 'glass'
  | 'plastic'
  | 'stone'
  | 'concrete'
  | 'fabric'
  | 'gold'
  | 'chrome';

export type ModifierType =
  | 'subdivision'
  | 'mirror'
  | 'array'
  | 'bevel'
  | 'solidify'
  | 'decimate'
  | 'smooth'
  | 'wireframe';

export type PrimitiveType =
  | 'cube'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'plane'
  | 'text'
  | 'icosahedron'
  | 'torusknot'
  | 'capsule'
  | 'vase'
  | 'gear'
  | 'arch'
  | 'custom';

export type LightType = 'directional' | 'point' | 'spot' | 'ambient';
export type CameraType = 'perspective' | 'orthographic';
export type EnvironmentPreset = 'studio' | 'sunset' | 'night' | 'daylight' | 'void';

export interface Vec3Tuple {
  0: number;
  1: number;
  2: number;
}

export interface TransformData {
  position: [number, number, number];
  rotation: [number, number, number]; // radians
  scale: [number, number, number];
}

export interface MeshGeometryData {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[] | null;
  primitiveType: PrimitiveType;
  textString?: string;
}

export interface MaterialData {
  name: string;
  preset: MaterialPreset;
  color: string;
  metalness: number;
  roughness: number;
  opacity: number;
  transparent: boolean;
  emissive: string;
  emissiveIntensity: number;
  clearcoat: number;
  clearcoatRoughness: number;
  ior: number;
  transmission: number;
  wireframe: boolean;
  flatShading: boolean;
  doubleSided: boolean;
  textureDataUrl?: string;
  normalMapDataUrl?: string;
  proceduralPattern?: ProceduralTextureSpec;
  uvRepeat: [number, number];
  uvOffset: [number, number];
}

export interface ProceduralTextureSpec {
  pattern: 'wood' | 'marble' | 'concrete' | 'fabric' | 'metal_brushed' | 'carbon' | 'scales' | 'brick' | 'circuit' | 'checker';
  primaryColor: string;
  secondaryColor: string;
  accentColor?: string;
  scale: number;
  bumpStrength: number;
}

export interface ModifierItem {
  id: string;
  type: ModifierType;
  name: string;
  enabled: boolean;
  // Subdivision
  levels?: number;
  // Mirror
  axisX?: boolean;
  axisY?: boolean;
  axisZ?: boolean;
  // Array
  count?: number;
  offsetX?: number;
  offsetY?: number;
  offsetZ?: number;
  // Bevel
  bevelAmount?: number;
  // Solidify
  thickness?: number;
  // Decimate
  ratio?: number;
  // Smooth
  iterations?: number;
  factor?: number;
  // Wireframe
  wireThickness?: number;
}

export interface LightData {
  lightType: LightType;
  color: string;
  intensity: number;
  distance: number;
  angle: number;
  penumbra: number;
  castShadow: boolean;
}

export interface CameraData {
  cameraType: CameraType;
  fov: number;
  near: number;
  far: number;
  orthoSize: number;
  dofEnabled: boolean;
  dofFocus: number;
  dofAperture: number;
}

export interface RigBone {
  id: string;
  name: string;
  parentId: string | null;
  position: [number, number, number];
  rotation: [number, number, number];
  length: number;
}

export interface SceneObject {
  id: string;
  name: string;
  type: 'mesh' | 'group' | 'light' | 'camera' | 'rig';
  parentId: string | null;
  visible: boolean;
  locked: boolean;
  transform: TransformData;
  meshData?: MeshGeometryData;
  material?: MaterialData;
  modifiers?: ModifierItem[];
  lightData?: LightData;
  cameraData?: CameraData;
  bones?: RigBone[];
}

export interface Keyframe {
  frame: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  boneRotations?: Record<string, [number, number, number]>;
}

export interface AnimationTrack {
  objectId: string;
  keyframes: Keyframe[];
}

export interface EnvironmentSettings {
  preset: EnvironmentPreset;
  bgColor: string;
  ambientIntensity: number;
  envIntensity: number;
  showGrid: boolean;
  showAxes: boolean;
  showWireframeOverlay: boolean;
  shadowsEnabled: boolean;
  exposure: number;
}

export interface RenderSettings {
  width: number;
  height: number;
  format: 'png' | 'jpeg';
  quality: number;
  shadows: boolean;
  dofBlur: number;
  samplesLabel: string;
}

export interface SculptSettings {
  brush: SculptBrushType;
  radius: number;
  strength: number;
  symmetryX: boolean;
  symmetryY: boolean;
  symmetryZ: boolean;
  invert: boolean;
}

export interface MeasureState {
  pointA: [number, number, number] | null;
  pointB: [number, number, number] | null;
  distance: number | null;
}

export interface ProjectRecord {
  id: string;
  name: string;
  updatedAt: number;
  createdAt: number;
  thumbnailDataUrl?: string;
  objects: SceneObject[];
  tracks: AnimationTrack[];
  environment: EnvironmentSettings;
  fps: number;
  startFrame: number;
  endFrame: number;
}

// AI Blueprint Types
export interface AIBlueprintPart {
  name: string;
  primitive: 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'capsule' | 'icosahedron';
  dimensions: [number, number, number]; // width/radius, height/tube, depth
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  material: {
    color: string;
    metalness: number;
    roughness: number;
    emissive?: string;
    emissiveIntensity?: number;
    opacity?: number;
    clearcoat?: number;
    preset?: MaterialPreset;
  };
}

export interface AI3DBlueprint {
  title: string;
  category: string;
  description: string;
  parts: AIBlueprintPart[];
  recommendedEnvironment?: EnvironmentPreset;
}

export interface AIAssistantAction {
  type:
    | 'generate_3d_model'
    | 'add_primitive'
    | 'update_material'
    | 'add_light'
    | 'add_camera'
    | 'set_environment'
    | 'animate_object'
    | 'transform_object'
    | 'apply_modifier';
  label: string;
  payload: Record<string, unknown>;
}
