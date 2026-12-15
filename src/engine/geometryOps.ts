import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EditSubMode, MeshGeometryData, PrimitiveType } from '../types/studio';

// Convert a Three.js BufferGeometry into serializable MeshGeometryData
export function bufferGeometryToMeshData(
  geometry: THREE.BufferGeometry,
  primitiveType: PrimitiveType = 'custom',
  textString?: string
): MeshGeometryData {
  const geo = geometry.index ? geometry.clone() : geometry.clone();
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  const uvAttr = geo.attributes.uv;

  const positions = Array.from(posAttr.array as Float32Array);
  const normals = normAttr
    ? Array.from(normAttr.array as Float32Array)
    : new Array(positions.length).fill(0);

  let uvs: number[];
  if (uvAttr) {
    uvs = Array.from(uvAttr.array as Float32Array);
  } else {
    const vertCount = positions.length / 3;
    uvs = new Array(vertCount * 2).fill(0);
    for (let i = 0; i < vertCount; i++) {
      uvs[i * 2] = positions[i * 3] * 0.5 + 0.5;
      uvs[i * 2 + 1] = positions[i * 3 + 1] * 0.5 + 0.5;
    }
  }

  const indices = geo.index ? Array.from(geo.index.array) : null;
  geo.dispose();

  return {
    positions,
    normals,
    uvs,
    indices,
    primitiveType,
    textString,
  };
}

// Convert MeshGeometryData back to a Three.js BufferGeometry
export function meshDataToBufferGeometry(data: MeshGeometryData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  if (data.normals && data.normals.length === data.positions.length) {
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  }
  if (data.uvs && data.uvs.length === (data.positions.length / 3) * 2) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  } else {
    const count = data.positions.length / 3;
    const fallbackUvs = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      fallbackUvs[i * 2] = data.positions[i * 3] * 0.5 + 0.5;
      fallbackUvs[i * 2 + 1] = data.positions[i * 3 + 1] * 0.5 + 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(fallbackUvs, 2));
  }

  if (data.indices && data.indices.length > 0) {
    geo.setIndex(data.indices);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// Convert indexed MeshGeometryData to non-indexed (triangle soup) for clean face/extrude/inset operations
export function toNonIndexedMeshData(data: MeshGeometryData): MeshGeometryData {
  if (!data.indices) return { ...data, positions: [...data.positions], normals: [...data.normals], uvs: [...data.uvs], indices: null };
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < data.indices.length; i++) {
    const vi = data.indices[i];
    positions.push(data.positions[vi * 3], data.positions[vi * 3 + 1], data.positions[vi * 3 + 2]);
    const uvi = vi * 2;
    uvs.push(data.uvs[uvi] ?? 0, data.uvs[uvi + 1] ?? 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return bufferGeometryToMeshData(geo, data.primitiveType, data.textString);
}

// Re-index vertices within tolerance so Edit Mode vertex/edge ops share vertices properly
export function weldVertices(data: MeshGeometryData, tolerance = 1e-4): MeshGeometryData {
  const pos = data.positions;
  const uvs = data.uvs;
  const vertCount = pos.length / 3;
  const map = new Map<string, number>();
  const newPositions: number[] = [];
  const newUvs: number[] = [];
  const oldToNew: number[] = new Array(vertCount);
  const invTol = 1 / tolerance;

  for (let i = 0; i < vertCount; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    const key = `${Math.round(x * invTol)}_${Math.round(y * invTol)}_${Math.round(z * invTol)}`;
    let idx = map.get(key);
    if (idx === undefined) {
      idx = newPositions.length / 3;
      map.set(key, idx);
      newPositions.push(x, y, z);
      newUvs.push(uvs[i * 2] ?? 0, uvs[i * 2 + 1] ?? 0);
    }
    oldToNew[i] = idx;
  }

  const newIndices: number[] = [];
  if (data.indices) {
    for (let i = 0; i < data.indices.length; i += 3) {
      const a = oldToNew[data.indices[i]];
      const b = oldToNew[data.indices[i + 1]];
      const c = oldToNew[data.indices[i + 2]];
      if (a !== b && b !== c && a !== c) {
        newIndices.push(a, b, c);
      }
    }
  } else {
    for (let i = 0; i < vertCount; i += 3) {
      const a = oldToNew[i];
      const b = oldToNew[i + 1];
      const c = oldToNew[i + 2];
      if (a !== b && b !== c && a !== c) {
        newIndices.push(a, b, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(newPositions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(newUvs, 2));
  geo.setIndex(newIndices);
  geo.computeVertexNormals();
  return bufferGeometryToMeshData(geo, data.primitiveType, data.textString);
}

// Procedural 3D Vector Block Text Geometry (zero external font files, 100% offline safe)
const GLYPH_MAP: Record<string, Array<[number, number, number, number]>> = {
  A: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 1, 1, 1], [0, 0.5, 1, 0.5]],
  B: [[0, 0, 0, 1], [0, 1, 0.85, 1], [0, 0.5, 0.85, 0.5], [0, 0, 0.85, 0], [0.85, 0, 0.85, 1]],
  C: [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0, 1, 0]],
  D: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0, 0, 0.8, 0], [0.8, 0, 0.95, 0.3], [0.95, 0.3, 0.95, 0.7], [0.95, 0.7, 0.8, 1]],
  E: [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0.5, 0.8, 0.5], [0, 0, 1, 0]],
  F: [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0.5, 0.8, 0.5]],
  G: [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0, 1, 0], [1, 0, 1, 0.45], [0.55, 0.45, 1, 0.45]],
  H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0.5, 1, 0.5]],
  I: [[0.5, 0, 0.5, 1], [0.15, 1, 0.85, 1], [0.15, 0, 0.85, 0]],
  J: [[0.85, 0, 0.85, 1], [0.15, 0, 0.85, 0], [0.15, 0, 0.15, 0.35]],
  K: [[0, 0, 0, 1], [0, 0.5, 0.95, 1], [0.25, 0.5, 0.95, 0]],
  L: [[0, 0, 0, 1], [0, 0, 0.95, 0]],
  M: [[0, 0, 0, 1], [0, 1, 0.5, 0.45], [0.5, 0.45, 1, 1], [1, 0, 1, 1]],
  N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]],
  O: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 1, 1, 1], [0, 0, 1, 0]],
  P: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0.9, 0.5, 0.9, 1], [0, 0.5, 0.9, 0.5]],
  Q: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 1, 1, 1], [0, 0, 1, 0], [0.6, 0.3, 1.1, -0.1]],
  R: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0.9, 0.5, 0.9, 1], [0, 0.5, 0.9, 0.5], [0.4, 0.5, 0.95, 0]],
  S: [[0, 1, 1, 1], [0, 0.5, 0, 1], [0, 0.5, 1, 0.5], [1, 0, 1, 0.5], [0, 0, 1, 0]],
  T: [[0.5, 0, 0.5, 1], [0, 1, 1, 1]],
  U: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0, 1, 0]],
  V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]],
  W: [[0, 1, 0.25, 0], [0.25, 0, 0.5, 0.6], [0.5, 0.6, 0.75, 0], [0.75, 0, 1, 1]],
  X: [[0, 0, 1, 1], [0, 1, 1, 0]],
  Y: [[0, 1, 0.5, 0.5], [1, 1, 0.5, 0.5], [0.5, 0, 0.5, 0.5]],
  Z: [[0, 1, 1, 1], [1, 1, 0, 0], [0, 0, 1, 0]],
  '0': [[0, 0, 0, 1], [1, 0, 1, 1], [0, 1, 1, 1], [0, 0, 1, 0], [0, 0, 1, 1]],
  '1': [[0.5, 0, 0.5, 1], [0.25, 0.8, 0.5, 1], [0.2, 0, 0.8, 0]],
  '2': [[0, 1, 1, 1], [1, 0.5, 1, 1], [0, 0.5, 1, 0.5], [0, 0, 0, 0.5], [0, 0, 1, 0]],
  '3': [[0, 1, 1, 1], [1, 0, 1, 1], [0.2, 0.5, 1, 0.5], [0, 0, 1, 0]],
  '4': [[0, 0.5, 0, 1], [0, 0.5, 1, 0.5], [0.85, 0, 0.85, 1]],
  '5': [[0, 1, 1, 1], [0, 0.5, 0, 1], [0, 0.5, 1, 0.5], [1, 0, 1, 0.5], [0, 0, 1, 0]],
  '6': [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0.5, 1, 0.5], [1, 0, 1, 0.5], [0, 0, 1, 0]],
  '7': [[0, 1, 1, 1], [1, 1, 0.35, 0]],
  '8': [[0, 0, 0, 1], [1, 0, 1, 1], [0, 1, 1, 1], [0, 0.5, 1, 0.5], [0, 0, 1, 0]],
  '9': [[0, 0.5, 0, 1], [0, 1, 1, 1], [0, 0.5, 1, 0.5], [1, 0, 1, 1], [0, 0, 1, 0]],
  '-': [[0.15, 0.5, 0.85, 0.5]],
  '!': [[0.5, 0.3, 0.5, 1], [0.5, 0, 0.5, 0.14]],
};

function createProceduralTextGeometry(text: string): THREE.BufferGeometry {
  const clean = (text || '3D').toUpperCase().slice(0, 14);
  const parts: THREE.BufferGeometry[] = [];
  const stroke = 0.14;
  const depth = 0.28;
  const charW = 0.72;
  const charH = 1.05;
  const spacing = 0.24;
  const totalW = clean.length * (charW + spacing) - spacing;
  let cursorX = -totalW / 2;

  for (const ch of clean) {
    if (ch === ' ') {
      cursorX += charW * 0.7;
      continue;
    }
    const segs = GLYPH_MAP[ch] || GLYPH_MAP['0'];
    for (const [x1, y1, x2, y2] of segs) {
      const px1 = cursorX + x1 * charW;
      const py1 = y1 * charH;
      const px2 = cursorX + x2 * charW;
      const py2 = y2 * charH;
      const dx = px2 - px1;
      const dy = py2 - py1;
      const len = Math.hypot(dx, dy) + stroke * 0.85;
      const angle = Math.atan2(dy, dx);
      const bar = new THREE.BoxGeometry(len, stroke, depth);
      bar.rotateZ(angle);
      bar.translate((px1 + px2) / 2, (py1 + py2) / 2, 0);
      parts.push(bar);
    }
    cursorX += charW + spacing;
  }

  if (parts.length === 0) {
    return new THREE.BoxGeometry(1, 1, 0.3);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingBox();
  if (merged.boundingBox) {
    const minY = merged.boundingBox.min.y;
    merged.translate(0, -minY, 0);
  }
  merged.computeVertexNormals();
  return merged;
}

function createGearGeometry(): THREE.BufferGeometry {
  const teeth = 14;
  const innerR = 0.45;
  const rootR = 0.78;
  const outerR = 1.0;
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.2;
    const a2 = a0 + step * 0.35;
    const a3 = a0 + step * 0.65;
    const a4 = a0 + step * 0.8;
    if (i === 0) shape.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    else shape.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.35,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }
  return geo;
}

function createVaseGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.55, 0.0),
    new THREE.Vector2(0.75, 0.45),
    new THREE.Vector2(0.85, 0.95),
    new THREE.Vector2(0.5, 1.45),
    new THREE.Vector2(0.35, 1.85),
    new THREE.Vector2(0.48, 2.15),
    new THREE.Vector2(0.42, 2.18),
    new THREE.Vector2(0.28, 1.85),
    new THREE.Vector2(0.0, 1.65),
  ];
  return new THREE.LatheGeometry(pts, 32);
}

function createArchGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-1.1, 0);
  shape.lineTo(-1.1, 1.4);
  shape.absarc(0, 1.4, 1.1, Math.PI, 0, true);
  shape.lineTo(1.1, 0);
  shape.lineTo(0.65, 0);
  shape.lineTo(0.65, 1.4);
  shape.absarc(0, 1.4, 0.65, 0, Math.PI, false);
  shape.lineTo(-0.65, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.6,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.3);
  return geo;
}

export function createPrimitiveMeshData(
  primitive: PrimitiveType,
  options?: { textString?: string; segments?: number }
): MeshGeometryData {
  const seg = options?.segments ?? 24;
  let geo: THREE.BufferGeometry;

  switch (primitive) {
    case 'cube':
      geo = new THREE.BoxGeometry(1.4, 1.4, 1.4, 2, 2, 2);
      geo.translate(0, 0.7, 0);
      break;
    case 'sphere':
      geo = new THREE.SphereGeometry(0.85, seg, Math.max(12, Math.floor(seg * 0.75)));
      geo.translate(0, 0.85, 0);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(0.7, 0.7, 1.6, seg, 2);
      geo.translate(0, 0.8, 0);
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(0.8, 1.6, seg, 2);
      geo.translate(0, 0.8, 0);
      break;
    case 'torus':
      geo = new THREE.TorusGeometry(0.75, 0.28, 16, Math.max(24, seg));
      geo.rotateX(Math.PI / 2);
      geo.translate(0, 0.28, 0);
      break;
    case 'plane':
      geo = new THREE.PlaneGeometry(3, 3, 6, 6);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0.01, 0);
      break;
    case 'text':
      geo = createProceduralTextGeometry(options?.textString || '3D AI');
      break;
    case 'icosahedron':
      geo = new THREE.IcosahedronGeometry(0.9, 2);
      geo.translate(0, 0.9, 0);
      break;
    case 'torusknot':
      geo = new THREE.TorusKnotGeometry(0.65, 0.2, 64, 14);
      geo.translate(0, 0.95, 0);
      break;
    case 'capsule':
      geo = new THREE.CapsuleGeometry(0.45, 0.9, 8, 16);
      geo.translate(0, 0.9, 0);
      break;
    case 'vase':
      geo = createVaseGeometry();
      break;
    case 'gear':
      geo = createGearGeometry();
      break;
    case 'arch':
      geo = createArchGeometry();
      break;
    default:
      geo = new THREE.BoxGeometry(1.4, 1.4, 1.4, 2, 2, 2);
      geo.translate(0, 0.7, 0);
      break;
  }

  return bufferGeometryToMeshData(geo, primitive, options?.textString);
}

// Compute triangle count
export function getTriangleCount(data: MeshGeometryData): number {
  if (data.indices) return Math.floor(data.indices.length / 3);
  return Math.floor(data.positions.length / 9);
}

export function getVertexCount(data: MeshGeometryData): number {
  return Math.floor(data.positions.length / 3);
}

// Extract unique edges from MeshGeometryData
export function getUniqueEdges(data: MeshGeometryData): Array<[number, number]> {
  const edgeSet = new Set<string>();
  const edges: Array<[number, number]> = [];
  const triCount = getTriangleCount(data);

  for (let f = 0; f < triCount; f++) {
    const i0 = data.indices ? data.indices[f * 3] : f * 3;
    const i1 = data.indices ? data.indices[f * 3 + 1] : f * 3 + 1;
    const i2 = data.indices ? data.indices[f * 3 + 2] : f * 3 + 2;
    const pairs: Array<[number, number]> = [
      [i0, i1],
      [i1, i2],
      [i2, i0],
    ];
    for (const [a, b] of pairs) {
      const min = Math.min(a, b);
      const max = Math.max(a, b);
      const key = `${min}_${max}`;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edges.push([min, max]);
      }
    }
  }
  return edges;
}

export function getFaceIndicesTuple(data: MeshGeometryData, faceIdx: number): [number, number, number] {
  if (data.indices) {
    return [
      data.indices[faceIdx * 3],
      data.indices[faceIdx * 3 + 1],
      data.indices[faceIdx * 3 + 2],
    ];
  }
  return [faceIdx * 3, faceIdx * 3 + 1, faceIdx * 3 + 2];
}

// Get vertices belonging to current sub-selection
export function getSelectedVertexIndices(
  data: MeshGeometryData,
  subMode: EditSubMode,
  vertices: number[],
  edges: Array<[number, number]>,
  faces: number[]
): number[] {
  const set = new Set<number>();
  if (subMode === 'vertex') {
    vertices.forEach((v) => set.add(v));
  } else if (subMode === 'edge') {
    edges.forEach(([a, b]) => {
      set.add(a);
      set.add(b);
    });
  } else {
    faces.forEach((f) => {
      if (f < getTriangleCount(data)) {
        const [a, b, c] = getFaceIndicesTuple(data, f);
        set.add(a);
        set.add(b);
        set.add(c);
      }
    });
  }
  return Array.from(set);
}

// Move / Scale / Rotate selected sub-elements in Edit Mode
export function transformSubElements(
  data: MeshGeometryData,
  vertexIndices: number[],
  deltaPos: [number, number, number],
  scaleVec: [number, number, number] = [1, 1, 1],
  rotDeg: [number, number, number] = [0, 0, 0]
): MeshGeometryData {
  if (vertexIndices.length === 0) return data;
  const positions = [...data.positions];

  // Expand to coincident welded vertices so split-normal corners move cleanly together!
  const targetCoords = new Set<string>();
  for (const vi of vertexIndices) {
    const key = `${positions[vi * 3].toFixed(4)}_${positions[vi * 3 + 1].toFixed(4)}_${positions[vi * 3 + 2].toFixed(4)}`;
    targetCoords.add(key);
  }

  const affected: number[] = [];
  const totalV = positions.length / 3;
  for (let i = 0; i < totalV; i++) {
    const key = `${positions[i * 3].toFixed(4)}_${positions[i * 3 + 1].toFixed(4)}_${positions[i * 3 + 2].toFixed(4)}`;
    if (targetCoords.has(key)) affected.push(i);
  }

  // Compute centroid
  const cx =
    affected.reduce((acc, i) => acc + positions[i * 3], 0) / Math.max(1, affected.length);
  const cy =
    affected.reduce((acc, i) => acc + positions[i * 3 + 1], 0) / Math.max(1, affected.length);
  const cz =
    affected.reduce((acc, i) => acc + positions[i * 3 + 2], 0) / Math.max(1, affected.length);

  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(rotDeg[0]),
    THREE.MathUtils.degToRad(rotDeg[1]),
    THREE.MathUtils.degToRad(rotDeg[2])
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const v = new THREE.Vector3();

  for (const i of affected) {
    v.set(positions[i * 3] - cx, positions[i * 3 + 1] - cy, positions[i * 3 + 2] - cz);
    v.multiply(new THREE.Vector3(scaleVec[0], scaleVec[1], scaleVec[2]));
    v.applyQuaternion(quat);
    positions[i * 3] = cx + v.x + deltaPos[0];
    positions[i * 3 + 1] = cy + v.y + deltaPos[1];
    positions[i * 3 + 2] = cz + v.z + deltaPos[2];
  }

  const next: MeshGeometryData = { ...data, positions };
  const geo = meshDataToBufferGeometry(next);
  return bufferGeometryToMeshData(geo, data.primitiveType, data.textString);
}

// EXTRUDE FACES: Real topological extrusion creating side wall quads and offset cap faces
export function extrudeFaces(
  raw: MeshGeometryData,
  selectedFaces: number[],
  distance = 0.35
): { data: MeshGeometryData; newSelectedFaces: number[] } {
  const data = toNonIndexedMeshData(raw);
  const triCount = getTriangleCount(data);
  const validFaces = selectedFaces.filter((f) => f >= 0 && f < triCount);
  if (validFaces.length === 0) return { data: raw, newSelectedFaces: selectedFaces };

  const selectedSet = new Set(validFaces);
  const pos = data.positions;
  const uvs = data.uvs;

  // Compute average normal across selected faces
  const avgNormal = new THREE.Vector3();
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  for (const f of validFaces) {
    va.set(pos[f * 9], pos[f * 9 + 1], pos[f * 9 + 2]);
    vb.set(pos[f * 9 + 3], pos[f * 9 + 4], pos[f * 9 + 5]);
    vc.set(pos[f * 9 + 6], pos[f * 9 + 7], pos[f * 9 + 8]);
    e1.subVectors(vb, va);
    e2.subVectors(vc, va);
    avgNormal.add(e1.cross(e2).normalize());
  }
  if (avgNormal.lengthSq() < 1e-6) avgNormal.set(0, 1, 0);
  else avgNormal.normalize();

  const offset = avgNormal.clone().multiplyScalar(distance);

  // Build spatial edge adjacency among selected faces so interior shared edges don't create internal walls
  const quantKey = (x: number, y: number, z: number) =>
    `${Math.round(x * 1000)}_${Math.round(y * 1000)}_${Math.round(z * 1000)}`;
  const edgeCounts = new Map<string, number>();

  for (const f of validFaces) {
    const pts = [
      [pos[f * 9], pos[f * 9 + 1], pos[f * 9 + 2]],
      [pos[f * 9 + 3], pos[f * 9 + 4], pos[f * 9 + 5]],
      [pos[f * 9 + 6], pos[f * 9 + 7], pos[f * 9 + 8]],
    ];
    for (let k = 0; k < 3; k++) {
      const p1 = pts[k];
      const p2 = pts[(k + 1) % 3];
      const k1 = quantKey(p1[0], p1[1], p1[2]);
      const k2 = quantKey(p2[0], p2[1], p2[2]);
      const ek = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
      edgeCounts.set(ek, (edgeCounts.get(ek) || 0) + 1);
    }
  }

  const outPositions: number[] = [];
  const outUvs: number[] = [];
  const newSelectedFaces: number[] = [];

  // Keep unselected faces
  for (let f = 0; f < triCount; f++) {
    if (!selectedSet.has(f)) {
      for (let i = 0; i < 9; i++) outPositions.push(pos[f * 9 + i]);
      for (let i = 0; i < 6; i++) outUvs.push(uvs[f * 6 + i]);
    }
  }

  // Push extruded cap faces and side walls along boundary edges
  for (const f of validFaces) {
    const p = [
      new THREE.Vector3(pos[f * 9], pos[f * 9 + 1], pos[f * 9 + 2]),
      new THREE.Vector3(pos[f * 9 + 3], pos[f * 9 + 4], pos[f * 9 + 5]),
      new THREE.Vector3(pos[f * 9 + 6], pos[f * 9 + 7], pos[f * 9 + 8]),
    ];
    const uv = [
      [uvs[f * 6], uvs[f * 6 + 1]],
      [uvs[f * 6 + 2], uvs[f * 6 + 3]],
      [uvs[f * 6 + 4], uvs[f * 6 + 5]],
    ];
    const pe = p.map((pt) => pt.clone().add(offset));

    const newFaceIdx = outPositions.length / 9;
    newSelectedFaces.push(newFaceIdx);

    // Cap triangle
    for (let k = 0; k < 3; k++) {
      outPositions.push(pe[k].x, pe[k].y, pe[k].z);
      outUvs.push(uv[k][0], uv[k][1]);
    }

    // Side quads on boundary edges
    for (let k = 0; k < 3; k++) {
      const next = (k + 1) % 3;
      const k1 = quantKey(p[k].x, p[k].y, p[k].z);
      const k2 = quantKey(p[next].x, p[next].y, p[next].z);
      const ek = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
      if ((edgeCounts.get(ek) || 0) === 1) {
        // Wall triangle 1: p[k], p[next], pe[next]
        outPositions.push(p[k].x, p[k].y, p[k].z);
        outPositions.push(p[next].x, p[next].y, p[next].z);
        outPositions.push(pe[next].x, pe[next].y, pe[next].z);
        outUvs.push(0, 0, 1, 0, 1, 1);

        // Wall triangle 2: p[k], pe[next], pe[k]
        outPositions.push(p[k].x, p[k].y, p[k].z);
        outPositions.push(pe[next].x, pe[next].y, pe[next].z);
        outPositions.push(pe[k].x, pe[k].y, pe[k].z);
        outUvs.push(0, 0, 1, 1, 0, 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.computeVertexNormals();
  return {
    data: bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString),
    newSelectedFaces,
  };
}

// INSET FACES: Shrinks selected face triangles toward centroid and adds surrounding rim quads
export function insetFaces(
  raw: MeshGeometryData,
  selectedFaces: number[],
  amount = 0.25
): { data: MeshGeometryData; newSelectedFaces: number[] } {
  const data = toNonIndexedMeshData(raw);
  const triCount = getTriangleCount(data);
  const validFaces = selectedFaces.filter((f) => f >= 0 && f < triCount);
  if (validFaces.length === 0) return { data: raw, newSelectedFaces: selectedFaces };

  const selectedSet = new Set(validFaces);
  const t = THREE.MathUtils.clamp(amount, 0.05, 0.85);
  const pos = data.positions;
  const uvs = data.uvs;

  const outPositions: number[] = [];
  const outUvs: number[] = [];
  const newSelectedFaces: number[] = [];

  for (let f = 0; f < triCount; f++) {
    if (!selectedSet.has(f)) {
      for (let i = 0; i < 9; i++) outPositions.push(pos[f * 9 + i]);
      for (let i = 0; i < 6; i++) outUvs.push(uvs[f * 6 + i]);
      continue;
    }

    const p = [
      new THREE.Vector3(pos[f * 9], pos[f * 9 + 1], pos[f * 9 + 2]),
      new THREE.Vector3(pos[f * 9 + 3], pos[f * 9 + 4], pos[f * 9 + 5]),
      new THREE.Vector3(pos[f * 9 + 6], pos[f * 9 + 7], pos[f * 9 + 8]),
    ];
    const center = new THREE.Vector3().add(p[0]).add(p[1]).add(p[2]).divideScalar(3);
    const pi = p.map((pt) => pt.clone().lerp(center, t));

    newSelectedFaces.push(outPositions.length / 9);
    // Inner face
    for (let k = 0; k < 3; k++) {
      outPositions.push(pi[k].x, pi[k].y, pi[k].z);
      outUvs.push(0.5, 0.5);
    }

    // 3 outer rim quads
    for (let k = 0; k < 3; k++) {
      const next = (k + 1) % 3;
      outPositions.push(p[k].x, p[k].y, p[k].z);
      outPositions.push(p[next].x, p[next].y, p[next].z);
      outPositions.push(pi[next].x, pi[next].y, pi[next].z);
      outUvs.push(0, 0, 1, 0, 1, 1);

      outPositions.push(p[k].x, p[k].y, p[k].z);
      outPositions.push(pi[next].x, pi[next].y, pi[next].z);
      outPositions.push(pi[k].x, pi[k].y, pi[k].z);
      outUvs.push(0, 0, 1, 1, 0, 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.computeVertexNormals();
  return {
    data: bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString),
    newSelectedFaces,
  };
}

// BEVEL: Chamfers selected faces (inset + normal raise) or whole mesh vertex bevel
export function bevelMesh(
  raw: MeshGeometryData,
  selectedFaces: number[],
  amount = 0.14
): { data: MeshGeometryData; newSelectedFaces: number[] } {
  const faces =
    selectedFaces.length > 0
      ? selectedFaces
      : Array.from({ length: getTriangleCount(toNonIndexedMeshData(raw)) }, (_, i) => i);

  const data = toNonIndexedMeshData(raw);
  const triCount = getTriangleCount(data);
  const validFaces = faces.filter((f) => f >= 0 && f < triCount);
  if (validFaces.length === 0) return { data: raw, newSelectedFaces: [] };

  const selectedSet = new Set(validFaces);
  const pos = data.positions;
  const uvs = data.uvs;
  const outPositions: number[] = [];
  const outUvs: number[] = [];
  const newSelectedFaces: number[] = [];

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  for (let f = 0; f < triCount; f++) {
    if (!selectedSet.has(f)) {
      for (let i = 0; i < 9; i++) outPositions.push(pos[f * 9 + i]);
      for (let i = 0; i < 6; i++) outUvs.push(uvs[f * 6 + i]);
      continue;
    }

    va.set(pos[f * 9], pos[f * 9 + 1], pos[f * 9 + 2]);
    vb.set(pos[f * 9 + 3], pos[f * 9 + 4], pos[f * 9 + 5]);
    vc.set(pos[f * 9 + 6], pos[f * 9 + 7], pos[f * 9 + 8]);
    e1.subVectors(vb, va);
    e2.subVectors(vc, va);
    normal.crossVectors(e1, e2).normalize();

    const center = new THREE.Vector3().add(va).add(vb).add(vc).divideScalar(3);
    const shrink = THREE.MathUtils.clamp(amount * 1.4, 0.08, 0.45);
    const lift = normal.clone().multiplyScalar(amount * 0.45);

    const p = [va.clone(), vb.clone(), vc.clone()];
    const pi = p.map((pt) => pt.clone().lerp(center, shrink).add(lift));

    newSelectedFaces.push(outPositions.length / 9);
    for (let k = 0; k < 3; k++) {
      outPositions.push(pi[k].x, pi[k].y, pi[k].z);
      outUvs.push(0.5, 0.5);
    }

    for (let k = 0; k < 3; k++) {
      const next = (k + 1) % 3;
      outPositions.push(p[k].x, p[k].y, p[k].z, p[next].x, p[next].y, p[next].z, pi[next].x, pi[next].y, pi[next].z);
      outUvs.push(0, 0, 1, 0, 1, 1);
      outPositions.push(p[k].x, p[k].y, p[k].z, pi[next].x, pi[next].y, pi[next].z, pi[k].x, pi[k].y, pi[k].z);
      outUvs.push(0, 0, 1, 1, 0, 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.computeVertexNormals();
  return {
    data: bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString),
    newSelectedFaces,
  };
}

// SUBDIVIDE FACES: 1-to-4 midpoint split for selected faces (or all faces if none selected)
export function subdivideFaces(
  raw: MeshGeometryData,
  selectedFaces: number[] = []
): MeshGeometryData {
  const data = toNonIndexedMeshData(raw);
  const triCount = getTriangleCount(data);
  const targetAll = selectedFaces.length === 0;
  const selectedSet = new Set(selectedFaces);
  const pos = data.positions;
  const uvs = data.uvs;

  const outPos: number[] = [];
  const outUvs: number[] = [];

  for (let f = 0; f < triCount; f++) {
    const a = [pos[f * 9], pos[f * 9 + 1], pos[f * 9 + 2]];
    const b = [pos[f * 9 + 3], pos[f * 9 + 4], pos[f * 9 + 5]];
    const c = [pos[f * 9 + 6], pos[f * 9 + 7], pos[f * 9 + 8]];
    const ua = [uvs[f * 6] ?? 0, uvs[f * 6 + 1] ?? 0];
    const ub = [uvs[f * 6 + 2] ?? 0, uvs[f * 6 + 3] ?? 0];
    const uc = [uvs[f * 6 + 4] ?? 0, uvs[f * 6 + 5] ?? 0];

    if (!targetAll && !selectedSet.has(f)) {
      outPos.push(...a, ...b, ...c);
      outUvs.push(...ua, ...ub, ...uc);
      continue;
    }

    const mid = (p1: number[], p2: number[]) => [(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5, (p1[2] + p2[2]) * 0.5];
    const midUv = (u1: number[], u2: number[]) => [(u1[0] + u2[0]) * 0.5, (u1[1] + u2[1]) * 0.5];

    const ab = mid(a, b);
    const bc = mid(b, c);
    const ca = mid(c, a);
    const uab = midUv(ua, ub);
    const ubc = midUv(ub, uc);
    const uca = midUv(uc, ua);

    outPos.push(...a, ...ab, ...ca, ...ab, ...b, ...bc, ...ca, ...bc, ...c, ...ab, ...bc, ...ca);
    outUvs.push(...ua, ...uab, ...uca, ...uab, ...ub, ...ubc, ...uca, ...ubc, ...uc, ...uab, ...ubc, ...uca);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.computeVertexNormals();
  return weldVertices(bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString));
}

// LOOP CUT / KNIFE PLANE SLICE: Slices triangles intersecting a plane along axis X/Y/Z
export function sliceMeshWithPlane(
  raw: MeshGeometryData,
  axis: 'x' | 'y' | 'z' = 'y',
  planeOffset?: number
): MeshGeometryData {
  const data = toNonIndexedMeshData(raw);
  const pos = data.positions;
  const uvs = data.uvs;
  const triCount = getTriangleCount(data);
  const axisIdx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < pos.length / 3; i++) {
    const val = pos[i * 3 + axisIdx];
    if (val < min) min = val;
    if (val > max) max = val;
  }
  const cutCoord = planeOffset ?? (min + max) * 0.5;

  const outPos: number[] = [];
  const outUvs: number[] = [];

  const pushTri = (p1: number[], p2: number[], p3: number[], u1: number[], u2: number[], u3: number[]) => {
    outPos.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
    outUvs.push(u1[0], u1[1], u2[0], u2[1], u3[0], u3[1]);
  };

  const interp = (a: number[], b: number[], t: number) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  const interpUv = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  for (let f = 0; f < triCount; f++) {
    const p = [
      [pos[f * 9], pos[f * 9 + 1], pos[f * 9 + 2]],
      [pos[f * 9 + 3], pos[f * 9 + 4], pos[f * 9 + 5]],
      [pos[f * 9 + 6], pos[f * 9 + 7], pos[f * 9 + 8]],
    ];
    const uv = [
      [uvs[f * 6] ?? 0, uvs[f * 6 + 1] ?? 0],
      [uvs[f * 6 + 2] ?? 0, uvs[f * 6 + 3] ?? 0],
      [uvs[f * 6 + 4] ?? 0, uvs[f * 6 + 5] ?? 0],
    ];
    const d = p.map((pt) => pt[axisIdx] - cutCoord);
    const posSide = d.map((v) => v >= 0);
    const posCount = posSide.filter(Boolean).length;

    if (posCount === 0 || posCount === 3) {
      pushTri(p[0], p[1], p[2], uv[0], uv[1], uv[2]);
      continue;
    }

    // Find the lone vertex on one side
    const loneIdx = posCount === 1 ? posSide.findIndex(Boolean) : posSide.findIndex((x) => !x);
    const idx1 = (loneIdx + 1) % 3;
    const idx2 = (loneIdx + 2) % 3;

    const t1 = Math.abs(d[loneIdx]) / (Math.abs(d[loneIdx]) + Math.abs(d[idx1]) + 1e-8);
    const t2 = Math.abs(d[loneIdx]) / (Math.abs(d[loneIdx]) + Math.abs(d[idx2]) + 1e-8);

    const i1 = interp(p[loneIdx], p[idx1], t1);
    const i2 = interp(p[loneIdx], p[idx2], t2);
    const ui1 = interpUv(uv[loneIdx], uv[idx1], t1);
    const ui2 = interpUv(uv[loneIdx], uv[idx2], t2);

    pushTri(p[loneIdx], i1, i2, uv[loneIdx], ui1, ui2);
    pushTri(i1, p[idx1], p[idx2], ui1, uv[idx1], uv[idx2]);
    pushTri(i1, p[idx2], i2, ui1, uv[idx2], ui2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.computeVertexNormals();
  return weldVertices(bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString));
}

// MERGE VERTICES: Welds selected vertices to their centroid
export function mergeSelectedVertices(
  raw: MeshGeometryData,
  vertexIndices: number[]
): MeshGeometryData {
  if (vertexIndices.length < 2) return raw;
  const positions = [...raw.positions];
  let cx = 0,
    cy = 0,
    cz = 0;
  for (const vi of vertexIndices) {
    cx += positions[vi * 3];
    cy += positions[vi * 3 + 1];
    cz += positions[vi * 3 + 2];
  }
  cx /= vertexIndices.length;
  cy /= vertexIndices.length;
  cz /= vertexIndices.length;

  for (const vi of vertexIndices) {
    positions[vi * 3] = cx;
    positions[vi * 3 + 1] = cy;
    positions[vi * 3 + 2] = cz;
  }

  return weldVertices({ ...raw, positions });
}

// DELETE GEOMETRY: Removes selected faces or vertices and cleans orphan faces
export function deleteSelectedGeometry(
  raw: MeshGeometryData,
  subMode: EditSubMode,
  selectedVertices: number[],
  selectedFaces: number[]
): MeshGeometryData {
  const data = toNonIndexedMeshData(raw);
  const triCount = getTriangleCount(data);
  if (triCount <= 1) return raw;

  const pos = data.positions;
  const uvs = data.uvs;
  const faceSet = new Set(selectedFaces);
  const vertCoords = new Set<string>();

  if (subMode === 'vertex') {
    selectedVertices.forEach((vi) => {
      vertCoords.add(
        `${raw.positions[vi * 3]?.toFixed(4)}_${raw.positions[vi * 3 + 1]?.toFixed(4)}_${raw.positions[vi * 3 + 2]?.toFixed(4)}`
      );
    });
  }

  const outPos: number[] = [];
  const outUvs: number[] = [];

  for (let f = 0; f < triCount; f++) {
    if (subMode === 'face' && faceSet.has(f)) continue;
    if (subMode === 'vertex') {
      let hit = false;
      for (let k = 0; k < 3; k++) {
        const key = `${pos[f * 9 + k * 3].toFixed(4)}_${pos[f * 9 + k * 3 + 1].toFixed(4)}_${pos[f * 9 + k * 3 + 2].toFixed(4)}`;
        if (vertCoords.has(key)) {
          hit = true;
          break;
        }
      }
      if (hit) continue;
    }
    for (let i = 0; i < 9; i++) outPos.push(pos[f * 9 + i]);
    for (let i = 0; i < 6; i++) outUvs.push(uvs[f * 6 + i]);
  }

  if (outPos.length === 0) return raw;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  geo.computeVertexNormals();
  return weldVertices(bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString));
}
