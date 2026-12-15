import * as THREE from 'three';
import type { AI3DBlueprint, AIBlueprintPart, SceneObject } from '../types/studio';
import { bufferGeometryToMeshData } from './geometryOps';
import { createDefaultMaterial } from './materials';

function uid(prefix = 'obj'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function buildPartGeometry(part: AIBlueprintPart): THREE.BufferGeometry {
  const [d0, d1, d2] = part.dimensions || [1, 1, 1];
  switch (part.primitive) {
    case 'sphere':
      return new THREE.SphereGeometry(Math.max(0.04, d0), 24, 18);
    case 'cylinder':
      return new THREE.CylinderGeometry(
        Math.max(0.02, d0),
        Math.max(0.02, d2 > 0.02 && d2 < 8 ? d2 : d0),
        Math.max(0.04, d1),
        20
      );
    case 'cone':
      return new THREE.ConeGeometry(Math.max(0.04, d0), Math.max(0.04, d1), 20);
    case 'torus':
      return new THREE.TorusGeometry(Math.max(0.05, d0), Math.max(0.02, d1), 14, 28);
    case 'capsule':
      return new THREE.CapsuleGeometry(Math.max(0.03, d0), Math.max(0.05, d1), 6, 14);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(Math.max(0.04, d0), 1);
    case 'box':
    default:
      return new THREE.BoxGeometry(
        Math.max(0.03, d0),
        Math.max(0.03, d1),
        Math.max(0.03, d2 || d0),
        1,
        1,
        1
      );
  }
}

export function blueprintToSceneObjects(blueprint: AI3DBlueprint): {
  group: SceneObject;
  children: SceneObject[];
} {
  const groupId = uid('grp');
  const group: SceneObject = {
    id: groupId,
    name: blueprint.title || 'AI Generated Model',
    type: 'group',
    parentId: null,
    visible: true,
    locked: false,
    transform: {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
  };

  const children: SceneObject[] = (blueprint.parts || []).map((part, idx) => {
    const geo = buildPartGeometry(part);
    const meshData = bufferGeometryToMeshData(geo, 'custom');
    const mat = createDefaultMaterial(part.material?.preset || 'custom', part.material?.color || '#9ca3af');
    mat.metalness = part.material?.metalness ?? mat.metalness;
    mat.roughness = part.material?.roughness ?? mat.roughness;
    if (part.material?.emissive) mat.emissive = part.material.emissive;
    if (part.material?.emissiveIntensity !== undefined)
      mat.emissiveIntensity = part.material.emissiveIntensity;
    if (part.material?.opacity !== undefined && part.material.opacity < 0.99) {
      mat.opacity = part.material.opacity;
      mat.transparent = true;
    }
    if (part.material?.clearcoat !== undefined) mat.clearcoat = part.material.clearcoat;

    const rot = part.rotationDeg || [0, 0, 0];
    return {
      id: uid('part'),
      name: part.name || `Part ${idx + 1}`,
      type: 'mesh',
      parentId: groupId,
      visible: true,
      locked: false,
      transform: {
        position: part.position || [0, 0.5, 0],
        rotation: [
          THREE.MathUtils.degToRad(rot[0] || 0),
          THREE.MathUtils.degToRad(rot[1] || 0),
          THREE.MathUtils.degToRad(rot[2] || 0),
        ],
        scale: part.scale || [1, 1, 1],
      },
      meshData,
      material: mat,
      modifiers: [],
    };
  });

  return { group, children };
}

// Local Manual Parametric Templates (explicitly offered as a manual fallback if Gemini API key is unavailable)
export type ManualTemplateId = 'sports_car' | 'castle_tower' | 'stylized_character' | 'pine_tree' | 'gaming_desk';

export function buildManualTemplateBlueprint(templateId: ManualTemplateId): AI3DBlueprint {
  switch (templateId) {
    case 'sports_car':
      return {
        title: 'Sports Coupe (Parametric)',
        category: 'Vehicle',
        description: 'Manual parametric multi-part sports car chassis, cabin, wheels, and headlights.',
        recommendedEnvironment: 'studio',
        parts: [
          {
            name: 'Lower Chassis',
            primitive: 'box',
            dimensions: [1.9, 0.45, 4.2],
            position: [0, 0.52, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#d92626', metalness: 0.75, roughness: 0.18, clearcoat: 1, preset: 'custom' },
          },
          {
            name: 'Aerodynamic Cabin',
            primitive: 'box',
            dimensions: [1.55, 0.42, 1.9],
            position: [0, 0.92, -0.15],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#1e293b', metalness: 0.2, roughness: 0.08, opacity: 0.55, clearcoat: 1, preset: 'glass' },
          },
          {
            name: 'Rear Spoiler',
            primitive: 'box',
            dimensions: [1.75, 0.07, 0.35],
            position: [0, 0.95, -1.92],
            rotationDeg: [-8, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#111827', metalness: 0.5, roughness: 0.35, preset: 'metal' },
          },
          {
            name: 'Wheel FL',
            primitive: 'cylinder',
            dimensions: [0.36, 0.24, 0.36],
            position: [-0.95, 0.36, 1.3],
            rotationDeg: [0, 0, 90],
            scale: [1, 1, 1],
            material: { color: '#18181b', metalness: 0.05, roughness: 0.85, preset: 'custom' },
          },
          {
            name: 'Wheel FR',
            primitive: 'cylinder',
            dimensions: [0.36, 0.24, 0.36],
            position: [0.95, 0.36, 1.3],
            rotationDeg: [0, 0, 90],
            scale: [1, 1, 1],
            material: { color: '#18181b', metalness: 0.05, roughness: 0.85, preset: 'custom' },
          },
          {
            name: 'Wheel RL',
            primitive: 'cylinder',
            dimensions: [0.38, 0.26, 0.38],
            position: [-0.95, 0.38, -1.3],
            rotationDeg: [0, 0, 90],
            scale: [1, 1, 1],
            material: { color: '#18181b', metalness: 0.05, roughness: 0.85, preset: 'custom' },
          },
          {
            name: 'Wheel RR',
            primitive: 'cylinder',
            dimensions: [0.38, 0.26, 0.38],
            position: [0.95, 0.38, -1.3],
            rotationDeg: [0, 0, 90],
            scale: [1, 1, 1],
            material: { color: '#18181b', metalness: 0.05, roughness: 0.85, preset: 'custom' },
          },
          {
            name: 'Headlight L',
            primitive: 'box',
            dimensions: [0.35, 0.12, 0.1],
            position: [-0.62, 0.56, 2.1],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#fef9c3', metalness: 0.1, roughness: 0.1, emissive: '#fef08a', emissiveIntensity: 1.8 },
          },
          {
            name: 'Headlight R',
            primitive: 'box',
            dimensions: [0.35, 0.12, 0.1],
            position: [0.62, 0.56, 2.1],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#fef9c3', metalness: 0.1, roughness: 0.1, emissive: '#fef08a', emissiveIntensity: 1.8 },
          },
        ],
      };
    case 'castle_tower':
      return {
        title: 'Medieval Keep (Parametric)',
        category: 'Architecture',
        description: 'Manual parametric stone keep with corner turrets, spire roof, and wooden gate.',
        recommendedEnvironment: 'sunset',
        parts: [
          {
            name: 'Main Keep',
            primitive: 'box',
            dimensions: [2.6, 2.4, 2.6],
            position: [0, 1.2, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#83878f', metalness: 0.05, roughness: 0.88, preset: 'stone' },
          },
          {
            name: 'Tower NW',
            primitive: 'cylinder',
            dimensions: [0.55, 3.1, 0.62],
            position: [-1.3, 1.55, -1.3],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#787c84', metalness: 0.05, roughness: 0.88, preset: 'stone' },
          },
          {
            name: 'Tower NE',
            primitive: 'cylinder',
            dimensions: [0.55, 3.1, 0.62],
            position: [1.3, 1.55, -1.3],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#787c84', metalness: 0.05, roughness: 0.88, preset: 'stone' },
          },
          {
            name: 'Spire NW',
            primitive: 'cone',
            dimensions: [0.72, 1.1, 0.72],
            position: [-1.3, 3.65, -1.3],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#3f5d7d', metalness: 0.15, roughness: 0.6, preset: 'custom' },
          },
          {
            name: 'Spire NE',
            primitive: 'cone',
            dimensions: [0.72, 1.1, 0.72],
            position: [1.3, 3.65, -1.3],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#3f5d7d', metalness: 0.15, roughness: 0.6, preset: 'custom' },
          },
          {
            name: 'Oak Gate',
            primitive: 'box',
            dimensions: [0.95, 1.35, 0.2],
            position: [0, 0.68, 1.31],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#6e4221', metalness: 0.05, roughness: 0.75, preset: 'wood' },
          },
        ],
      };
    case 'stylized_character':
      return {
        title: 'Blocky Character (Parametric)',
        category: 'Character',
        description: 'Manual parametric stylized character figure.',
        recommendedEnvironment: 'studio',
        parts: [
          {
            name: 'Torso',
            primitive: 'box',
            dimensions: [0.9, 1.1, 0.5],
            position: [0, 1.45, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#2563eb', metalness: 0.05, roughness: 0.55, preset: 'fabric' },
          },
          {
            name: 'Head',
            primitive: 'box',
            dimensions: [0.68, 0.68, 0.68],
            position: [0, 2.38, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#f3c69f', metalness: 0.02, roughness: 0.5, preset: 'plastic' },
          },
          {
            name: 'Left Arm',
            primitive: 'box',
            dimensions: [0.34, 0.98, 0.38],
            position: [-0.66, 1.45, 0],
            rotationDeg: [0, 0, 6],
            scale: [1, 1, 1],
            material: { color: '#f3c69f', metalness: 0.02, roughness: 0.5, preset: 'plastic' },
          },
          {
            name: 'Right Arm',
            primitive: 'box',
            dimensions: [0.34, 0.98, 0.38],
            position: [0.66, 1.45, 0],
            rotationDeg: [0, 0, -6],
            scale: [1, 1, 1],
            material: { color: '#f3c69f', metalness: 0.02, roughness: 0.5, preset: 'plastic' },
          },
          {
            name: 'Left Leg',
            primitive: 'box',
            dimensions: [0.4, 0.9, 0.44],
            position: [-0.23, 0.45, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#1e293b', metalness: 0.02, roughness: 0.75, preset: 'fabric' },
          },
          {
            name: 'Right Leg',
            primitive: 'box',
            dimensions: [0.4, 0.9, 0.44],
            position: [0.23, 0.45, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#1e293b', metalness: 0.02, roughness: 0.75, preset: 'fabric' },
          },
        ],
      };
    case 'pine_tree':
      return {
        title: 'Conifer Tree (Parametric)',
        category: 'Nature',
        description: 'Manual parametric pine tree with bark trunk and layered foliage.',
        recommendedEnvironment: 'daylight',
        parts: [
          {
            name: 'Trunk',
            primitive: 'cylinder',
            dimensions: [0.22, 1.6, 0.32],
            position: [0, 0.8, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#5b3a29', metalness: 0, roughness: 0.9, preset: 'wood' },
          },
          {
            name: 'Foliage Lower',
            primitive: 'cone',
            dimensions: [1.3, 1.6, 1.3],
            position: [0, 1.85, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#276749', metalness: 0, roughness: 0.8, preset: 'custom' },
          },
          {
            name: 'Foliage Mid',
            primitive: 'cone',
            dimensions: [1.0, 1.4, 1.0],
            position: [0, 2.7, 0],
            rotationDeg: [0, 20, 0],
            scale: [1, 1, 1],
            material: { color: '#2f855a', metalness: 0, roughness: 0.78, preset: 'custom' },
          },
          {
            name: 'Foliage Crown',
            primitive: 'cone',
            dimensions: [0.65, 1.1, 0.65],
            position: [0, 3.45, 0],
            rotationDeg: [0, 45, 0],
            scale: [1, 1, 1],
            material: { color: '#38a169', metalness: 0, roughness: 0.76, preset: 'custom' },
          },
        ],
      };
    case 'gaming_desk':
    default:
      return {
        title: 'Studio Desk Setup (Parametric)',
        category: 'Furniture',
        description: 'Manual parametric workstation desk with monitor, tower, and keyboard.',
        recommendedEnvironment: 'night',
        parts: [
          {
            name: 'Desk Top',
            primitive: 'box',
            dimensions: [2.6, 0.08, 1.2],
            position: [0, 0.9, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#2b2f3a', metalness: 0.2, roughness: 0.45, preset: 'wood' },
          },
          {
            name: 'Leg Left',
            primitive: 'box',
            dimensions: [0.08, 0.86, 1.0],
            position: [-1.15, 0.43, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#181a20', metalness: 0.85, roughness: 0.3, preset: 'metal' },
          },
          {
            name: 'Leg Right',
            primitive: 'box',
            dimensions: [0.08, 0.86, 1.0],
            position: [1.15, 0.43, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#181a20', metalness: 0.85, roughness: 0.3, preset: 'metal' },
          },
          {
            name: 'Ultrawide Monitor',
            primitive: 'box',
            dimensions: [1.25, 0.56, 0.06],
            position: [0, 1.38, -0.35],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#0f172a', metalness: 0.4, roughness: 0.15, emissive: '#1d4ed8', emissiveIntensity: 0.45 },
          },
          {
            name: 'Monitor Stand',
            primitive: 'cylinder',
            dimensions: [0.06, 0.25, 0.08],
            position: [0, 1.06, -0.35],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#64748b', metalness: 0.9, roughness: 0.2, preset: 'chrome' },
          },
          {
            name: 'Keyboard',
            primitive: 'box',
            dimensions: [0.55, 0.03, 0.2],
            position: [-0.08, 0.96, 0.15],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            material: { color: '#1f2937', metalness: 0.3, roughness: 0.4, emissive: '#eb7a26', emissiveIntensity: 0.25 },
          },
        ],
      };
  }
}
