import * as THREE from 'three';
import type { SceneObject } from '../types/studio';
import { bufferGeometryToMeshData, meshDataToBufferGeometry } from './geometryOps';
import { evaluateModifierStack } from './modifiers';
import { buildThreeMaterial, createDefaultMaterial } from './materials';

function uid(prefix = 'imp'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// Build a clean Three.js export Group from current SceneObjects (with evaluated modifiers & transforms)
export function buildExportGroup(objects: SceneObject[]): THREE.Group {
  const root = new THREE.Group();
  root.name = '3DAIStudioScene';
  const nodeMap = new Map<string, THREE.Object3D>();

  for (const obj of objects) {
    if (!obj.visible) continue;
    let node: THREE.Object3D | null = null;
    if (obj.type === 'mesh' && obj.meshData) {
      const evaluated = evaluateModifierStack(obj.meshData, obj.modifiers || []);
      const geo = meshDataToBufferGeometry(evaluated);
      const mat = buildThreeMaterial(obj.material || createDefaultMaterial(), {
        isSoftwareGl: false,
        maxAnisotropy: 4,
      });
      node = new THREE.Mesh(geo, mat);
    } else if (obj.type === 'group' || obj.type === 'rig') {
      node = new THREE.Group();
    }
    if (!node) continue;
    node.name = obj.name;
    node.position.set(...obj.transform.position);
    node.rotation.set(...obj.transform.rotation);
    node.scale.set(...obj.transform.scale);
    nodeMap.set(obj.id, node);
  }

  for (const obj of objects) {
    const node = nodeMap.get(obj.id);
    if (!node) continue;
    if (obj.parentId && nodeMap.has(obj.parentId)) {
      nodeMap.get(obj.parentId)!.add(node);
    } else {
      root.add(node);
    }
  }

  return root;
}

function disposeExportGroup(group: THREE.Group) {
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.geometry?.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
      else m.material?.dispose();
    }
  });
}

export async function exportSceneAsGLB(objects: SceneObject[], filename = 'scene.glb'): Promise<void> {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const group = buildExportGroup(objects);
  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      group,
      (result) => {
        disposeExportGroup(group);
        if (result instanceof ArrayBuffer) {
          triggerDownload(new Blob([result], { type: 'model/gltf-binary' }), filename);
          resolve();
        } else {
          const json = JSON.stringify(result, null, 2);
          triggerDownload(new Blob([json], { type: 'model/gltf+json' }), filename);
          resolve();
        }
      },
      (err) => {
        disposeExportGroup(group);
        reject(err);
      },
      { binary: true }
    );
  });
}

export async function exportSceneAsGLTF(objects: SceneObject[], filename = 'scene.gltf'): Promise<void> {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const group = buildExportGroup(objects);
  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      group,
      (result) => {
        disposeExportGroup(group);
        const json = JSON.stringify(result, null, 2);
        triggerDownload(new Blob([json], { type: 'model/gltf+json' }), filename);
        resolve();
      },
      (err) => {
        disposeExportGroup(group);
        reject(err);
      },
      { binary: false }
    );
  });
}

export async function exportSceneAsOBJ(objects: SceneObject[], filename = 'scene.obj'): Promise<void> {
  const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js');
  const group = buildExportGroup(objects);
  const exporter = new OBJExporter();
  const objText = exporter.parse(group);
  disposeExportGroup(group);
  triggerDownload(new Blob([objText], { type: 'text/plain;charset=utf-8' }), filename);
}

export async function exportSceneAsSTL(objects: SceneObject[], filename = 'scene.stl'): Promise<void> {
  const { STLExporter } = await import('three/examples/jsm/exporters/STLExporter.js');
  const group = buildExportGroup(objects);
  const exporter = new STLExporter();
  const stlBuffer = exporter.parse(group, { binary: true }) as DataView;
  disposeExportGroup(group);
  const bytes = new Uint8Array(stlBuffer.buffer, stlBuffer.byteOffset, stlBuffer.byteLength).slice();
  triggerDownload(new Blob([bytes], { type: 'application/octet-stream' }), filename);
}

// Import .glb, .gltf, .obj, .stl, .fbx into editable SceneObjects
export async function import3DModelFile(file: File): Promise<SceneObject[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const buffer = await file.arrayBuffer();
  const baseName = file.name.replace(/\.[^/.]+$/, '') || 'Imported Model';

  let loadedRoot: THREE.Object3D;

  if (ext === 'glb' || ext === 'gltf') {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    loadedRoot = await new Promise<THREE.Object3D>((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (gltf) => resolve(gltf.scene),
        (err) => reject(err)
      );
    });
  } else if (ext === 'obj') {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    loadedRoot = loader.parse(text);
  } else if (ext === 'stl') {
    const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.5, metalness: 0.1 })
    );
    mesh.name = baseName;
    loadedRoot = mesh;
  } else if (ext === 'fbx') {
    const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
    const loader = new FBXLoader();
    loadedRoot = loader.parse(buffer, '');
  } else {
    throw new Error(`Unsupported 3D file format: .${ext}. Supported formats: GLB, GLTF, OBJ, STL, FBX.`);
  }

  // Normalize scale if huge/tiny and sit flush above y=0
  loadedRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(loadedRoot);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const normScale = maxDim > 8 || maxDim < 0.25 ? 2.5 / maxDim : 1;

  const groupId = uid('grp');
  const imported: SceneObject[] = [];

  const rootGroup: SceneObject = {
    id: groupId,
    name: baseName,
    type: 'group',
    parentId: null,
    visible: true,
    locked: false,
    transform: {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [normScale, normScale, normScale],
    },
  };

  const meshNodes: THREE.Mesh[] = [];
  loadedRoot.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      meshNodes.push(child as THREE.Mesh);
    }
  });

  if (meshNodes.length === 0) {
    throw new Error('No 3D mesh geometry was found in the uploaded file.');
  }

  // Offset root so bottom sits at y=0
  const minY = box.min.y * normScale;
  const center = box.getCenter(new THREE.Vector3());
  rootGroup.transform.position = [-center.x * normScale, -minY, -center.z * normScale];
  imported.push(rootGroup);

  meshNodes.forEach((m, idx) => {
    m.updateWorldMatrix(true, false);
    const geo = m.geometry.clone();
    // Bake local matrix relative to loadedRoot
    geo.applyMatrix4(m.matrixWorld);
    const meshData = bufferGeometryToMeshData(geo, 'custom');
    const srcMat = Array.isArray(m.material) ? m.material[0] : m.material;
    const mat = createDefaultMaterial('custom');
    if (srcMat && 'color' in srcMat && (srcMat as THREE.MeshStandardMaterial).color) {
      mat.color = '#' + (srcMat as THREE.MeshStandardMaterial).color.getHexString();
    }
    if (srcMat && 'metalness' in srcMat) {
      mat.metalness = (srcMat as THREE.MeshStandardMaterial).metalness ?? 0.1;
    }
    if (srcMat && 'roughness' in srcMat) {
      mat.roughness = (srcMat as THREE.MeshStandardMaterial).roughness ?? 0.5;
    }

    imported.push({
      id: uid('mesh'),
      name: m.name || `${baseName}_Mesh_${idx + 1}`,
      type: 'mesh',
      parentId: groupId,
      visible: true,
      locked: false,
      transform: {
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      meshData,
      material: mat,
      modifiers: [],
    });
  });

  return imported;
}
