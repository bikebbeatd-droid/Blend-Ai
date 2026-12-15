import * as THREE from 'three';
import type { MeshGeometryData, ModifierItem } from '../types/studio';
import {
  bevelMesh,
  bufferGeometryToMeshData,
  getUniqueEdges,
  meshDataToBufferGeometry,
  subdivideFaces,
  toNonIndexedMeshData,
  weldVertices,
} from './geometryOps';

// Smooth Modifier: Laplacian vertex smoothing
export function applySmoothModifier(
  raw: MeshGeometryData,
  iterations = 2,
  factor = 0.5
): MeshGeometryData {
  const data = weldVertices(raw);
  const pos = [...data.positions];
  const vertCount = pos.length / 3;
  const neighbors: Set<number>[] = Array.from({ length: vertCount }, () => new Set<number>());

  const indices = data.indices || Array.from({ length: vertCount }, (_, i) => i);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    neighbors[a]?.add(b);
    neighbors[a]?.add(c);
    neighbors[b]?.add(a);
    neighbors[b]?.add(c);
    neighbors[c]?.add(a);
    neighbors[c]?.add(b);
  }

  const f = THREE.MathUtils.clamp(factor, 0.05, 1.0);
  const iters = Math.min(Math.max(1, iterations), 12);

  for (let it = 0; it < iters; it++) {
    const nextPos = [...pos];
    for (let v = 0; v < vertCount; v++) {
      const nb = neighbors[v];
      if (!nb || nb.size === 0) continue;
      let ax = 0,
        ay = 0,
        az = 0;
      nb.forEach((nIdx) => {
        ax += pos[nIdx * 3];
        ay += pos[nIdx * 3 + 1];
        az += pos[nIdx * 3 + 2];
      });
      ax /= nb.size;
      ay /= nb.size;
      az /= nb.size;
      nextPos[v * 3] = pos[v * 3] + (ax - pos[v * 3]) * f;
      nextPos[v * 3 + 1] = pos[v * 3 + 1] + (ay - pos[v * 3 + 1]) * f;
      nextPos[v * 3 + 2] = pos[v * 3 + 2] + (az - pos[v * 3 + 2]) * f;
    }
    for (let i = 0; i < pos.length; i++) pos[i] = nextPos[i];
  }

  const next = { ...data, positions: pos };
  const geo = meshDataToBufferGeometry(next);
  return bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString);
}

// Subdivision Surface Modifier: Midpoint subdivision + smoothing pass
export function applySubdivisionModifier(raw: MeshGeometryData, levels = 1): MeshGeometryData {
  let current = raw;
  const clamped = Math.min(Math.max(1, levels), 3);
  for (let l = 0; l < clamped; l++) {
    if (current.positions.length / 3 > 12000) break; // safety cap for mobile WebGL
    current = subdivideFaces(current, []);
    current = applySmoothModifier(current, 1, 0.35);
  }
  return current;
}

// Mirror Modifier: Reflects geometry across X, Y, Z with reversed winding
export function applyMirrorModifier(
  raw: MeshGeometryData,
  axisX = true,
  axisY = false,
  axisZ = false
): MeshGeometryData {
  if (!axisX && !axisY && !axisZ) return raw;
  const base = toNonIndexedMeshData(raw);
  let chunks: number[][] = [base.positions];
  let uvChunks: number[][] = [base.uvs];

  const mirrorChunks = (axisIdx: 0 | 1 | 2) => {
    const newChunks: number[][] = [];
    const newUvs: number[][] = [];
    for (let c = 0; c < chunks.length; c++) {
      const src = chunks[c];
      const srcUv = uvChunks[c];
      newChunks.push(src);
      newUvs.push(srcUv);

      const mirrored = new Array(src.length);
      const mirroredUv = new Array(srcUv.length);
      for (let i = 0; i < src.length; i += 9) {
        // Flip vertex order (v0, v2, v1) to preserve outward normals after negative scale
        const v0 = [src[i], src[i + 1], src[i + 2]];
        const v1 = [src[i + 3], src[i + 4], src[i + 5]];
        const v2 = [src[i + 6], src[i + 7], src[i + 8]];
        v0[axisIdx] *= -1;
        v1[axisIdx] *= -1;
        v2[axisIdx] *= -1;

        mirrored[i] = v0[0];
        mirrored[i + 1] = v0[1];
        mirrored[i + 2] = v0[2];
        mirrored[i + 3] = v2[0];
        mirrored[i + 4] = v2[1];
        mirrored[i + 5] = v2[2];
        mirrored[i + 6] = v1[0];
        mirrored[i + 7] = v1[1];
        mirrored[i + 8] = v1[2];

        const uIdx = (i / 9) * 6;
        mirroredUv[uIdx] = srcUv[uIdx];
        mirroredUv[uIdx + 1] = srcUv[uIdx + 1];
        mirroredUv[uIdx + 2] = srcUv[uIdx + 4];
        mirroredUv[uIdx + 3] = srcUv[uIdx + 5];
        mirroredUv[uIdx + 4] = srcUv[uIdx + 2];
        mirroredUv[uIdx + 5] = srcUv[uIdx + 3];
      }
      newChunks.push(mirrored);
      newUvs.push(mirroredUv);
    }
    chunks = newChunks;
    uvChunks = newUvs;
  };

  if (axisX) mirrorChunks(0);
  if (axisY) mirrorChunks(1);
  if (axisZ) mirrorChunks(2);

  const totalPos = chunks.flat();
  const totalUv = uvChunks.flat();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(totalPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(totalUv, 2));
  geo.computeVertexNormals();
  return bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString);
}

// Array Modifier: Repeats geometry N times with linear offset
export function applyArrayModifier(
  raw: MeshGeometryData,
  count = 3,
  offsetX = 1.8,
  offsetY = 0,
  offsetZ = 0
): MeshGeometryData {
  const n = Math.min(Math.max(1, Math.round(count)), 20);
  if (n === 1) return raw;
  const base = toNonIndexedMeshData(raw);
  const outPos: number[] = [];
  const outUv: number[] = [];

  for (let k = 0; k < n; k++) {
    const dx = k * offsetX;
    const dy = k * offsetY;
    const dz = k * offsetZ;
    for (let i = 0; i < base.positions.length; i += 3) {
      outPos.push(base.positions[i] + dx, base.positions[i + 1] + dy, base.positions[i + 2] + dz);
    }
    outUv.push(...base.uvs);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.computeVertexNormals();
  return bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString);
}

// Solidify Modifier: Generates inner & outer wall thickness
export function applySolidifyModifier(raw: MeshGeometryData, thickness = 0.12): MeshGeometryData {
  const data = toNonIndexedMeshData(raw);
  const pos = data.positions;
  const norm = data.normals;
  const uvs = data.uvs;
  const outPos: number[] = [...pos];
  const outUv: number[] = [...uvs];

  // Add inner offset shell with inverted triangle winding
  for (let i = 0; i < pos.length; i += 9) {
    const p0 = [
      pos[i] - norm[i] * thickness,
      pos[i + 1] - norm[i + 1] * thickness,
      pos[i + 2] - norm[i + 2] * thickness,
    ];
    const p1 = [
      pos[i + 3] - norm[i + 3] * thickness,
      pos[i + 4] - norm[i + 4] * thickness,
      pos[i + 5] - norm[i + 5] * thickness,
    ];
    const p2 = [
      pos[i + 6] - norm[i + 6] * thickness,
      pos[i + 7] - norm[i + 7] * thickness,
      pos[i + 8] - norm[i + 8] * thickness,
    ];
    outPos.push(...p0, ...p2, ...p1);
    const u = (i / 9) * 6;
    outUv.push(uvs[u], uvs[u + 1], uvs[u + 4], uvs[u + 5], uvs[u + 2], uvs[u + 3]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.computeVertexNormals();
  return bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString);
}

// Decimate Modifier: Spatial Grid Vertex Clustering simplification
export function applyDecimateModifier(raw: MeshGeometryData, ratio = 0.5): MeshGeometryData {
  const r = THREE.MathUtils.clamp(ratio, 0.08, 0.98);
  const data = weldVertices(raw);
  const pos = data.positions;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i] < minX) minX = pos[i];
    if (pos[i] > maxX) maxX = pos[i];
    if (pos[i + 1] < minY) minY = pos[i + 1];
    if (pos[i + 1] > maxY) maxY = pos[i + 1];
    if (pos[i + 2] < minZ) minZ = pos[i + 2];
    if (pos[i + 2] > maxZ) maxZ = pos[i + 2];
  }
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.01);
  const cellSize = (span / Math.max(3, Math.round(28 * r))) * 1.15;
  return weldVertices(data, cellSize);
}

// Wireframe Modifier: Builds 3D physical wireframe struts along edges
export function applyWireframeModifier(raw: MeshGeometryData, wireThickness = 0.03): MeshGeometryData {
  const data = weldVertices(raw);
  const edges = getUniqueEdges(data);
  const pos = data.positions;
  const maxEdges = Math.min(edges.length, 450); // guard mobile perf
  const outPos: number[] = [];
  const outUv: number[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const mat = new THREE.Matrix4();
  const scale = new THREE.Vector3();

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitNonIdx = unitBox.toNonIndexed();
  const boxPos = unitNonIdx.attributes.position.array as Float32Array;
  const boxUv = unitNonIdx.attributes.uv.array as Float32Array;
  const v = new THREE.Vector3();

  for (let e = 0; e < maxEdges; e++) {
    const [i0, i1] = edges[e];
    a.set(pos[i0 * 3], pos[i0 * 3 + 1], pos[i0 * 3 + 2]);
    b.set(pos[i1 * 3], pos[i1 * 3 + 1], pos[i1 * 3 + 2]);
    dir.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) continue;
    mid.addVectors(a, b).multiplyScalar(0.5);
    quat.setFromUnitVectors(up, dir.normalize());
    scale.set(wireThickness, len, wireThickness);
    mat.compose(mid, quat, scale);

    for (let k = 0; k < boxPos.length; k += 3) {
      v.set(boxPos[k], boxPos[k + 1], boxPos[k + 2]).applyMatrix4(mat);
      outPos.push(v.x, v.y, v.z);
    }
    for (let k = 0; k < boxUv.length; k++) outUv.push(boxUv[k]);
  }

  unitBox.dispose();
  unitNonIdx.dispose();
  if (outPos.length === 0) return raw;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.computeVertexNormals();
  return bufferGeometryToMeshData(geo, raw.primitiveType, raw.textString);
}

// Evaluate full non-destructive modifier stack
export function evaluateModifierStack(
  base: MeshGeometryData,
  modifiers: ModifierItem[] = []
): MeshGeometryData {
  let result = base;
  for (const mod of modifiers) {
    if (!mod.enabled) continue;
    switch (mod.type) {
      case 'subdivision':
        result = applySubdivisionModifier(result, mod.levels ?? 1);
        break;
      case 'mirror':
        result = applyMirrorModifier(result, mod.axisX ?? true, mod.axisY ?? false, mod.axisZ ?? false);
        break;
      case 'array':
        result = applyArrayModifier(
          result,
          mod.count ?? 3,
          mod.offsetX ?? 1.8,
          mod.offsetY ?? 0,
          mod.offsetZ ?? 0
        );
        break;
      case 'bevel':
        result = bevelMesh(result, [], mod.bevelAmount ?? 0.12).data;
        break;
      case 'solidify':
        result = applySolidifyModifier(result, mod.thickness ?? 0.12);
        break;
      case 'decimate':
        result = applyDecimateModifier(result, mod.ratio ?? 0.5);
        break;
      case 'smooth':
        result = applySmoothModifier(result, mod.iterations ?? 2, mod.factor ?? 0.5);
        break;
      case 'wireframe':
        result = applyWireframeModifier(result, mod.wireThickness ?? 0.035);
        break;
    }
  }
  return result;
}
