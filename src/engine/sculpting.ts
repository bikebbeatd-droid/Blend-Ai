import * as THREE from 'three';
import type { MeshGeometryData, SculptSettings } from '../types/studio';
import { bufferGeometryToMeshData, meshDataToBufferGeometry } from './geometryOps';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _center = new THREE.Vector3();
const _avgPlanePoint = new THREE.Vector3();
const _avgPlaneNormal = new THREE.Vector3();

// Smooth cosine brush falloff
function brushFalloff(dist: number, radius: number): number {
  if (dist >= radius) return 0;
  const t = dist / radius;
  return 0.5 * (1 + Math.cos(Math.PI * t));
}

export function applySculptBrush(
  data: MeshGeometryData,
  localHitPoint: [number, number, number],
  localHitNormal: [number, number, number],
  localGrabDelta: [number, number, number],
  settings: SculptSettings
): MeshGeometryData {
  const positions = [...data.positions];
  const normals = data.normals;
  const vertCount = positions.length / 3;
  const radius = Math.max(0.05, settings.radius);
  const strength = settings.strength * (settings.invert ? -1 : 1) * 0.12;

  // Collect symmetry strike points
  const strikes: Array<{ pt: THREE.Vector3; nrm: THREE.Vector3; delta: THREE.Vector3 }> = [
    {
      pt: new THREE.Vector3(...localHitPoint),
      nrm: new THREE.Vector3(...localHitNormal).normalize(),
      delta: new THREE.Vector3(...localGrabDelta),
    },
  ];

  const mirrorAxis = (axis: 'x' | 'y' | 'z') => {
    const existing = [...strikes];
    for (const s of existing) {
      const pt = s.pt.clone();
      const nrm = s.nrm.clone();
      const delta = s.delta.clone();
      pt[axis] *= -1;
      nrm[axis] *= -1;
      delta[axis] *= -1;
      strikes.push({ pt, nrm, delta });
    }
  };
  if (settings.symmetryX) mirrorAxis('x');
  if (settings.symmetryY) mirrorAxis('y');
  if (settings.symmetryZ) mirrorAxis('z');

  // Precompute neighbor adjacency if Smooth brush is active
  let neighbors: Set<number>[] | null = null;
  if (settings.brush === 'smooth') {
    neighbors = Array.from({ length: vertCount }, () => new Set<number>());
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
  }

  for (const strike of strikes) {
    _center.copy(strike.pt);

    // Prepass for Flatten brush: compute average plane inside brush radius
    let flattenCount = 0;
    if (settings.brush === 'flatten') {
      _avgPlanePoint.set(0, 0, 0);
      _avgPlaneNormal.set(0, 0, 0);
      for (let i = 0; i < vertCount; i++) {
        _v.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
        if (_v.distanceTo(_center) < radius) {
          _avgPlanePoint.add(_v);
          _n.set(normals[i * 3] || 0, normals[i * 3 + 1] || 1, normals[i * 3 + 2] || 0);
          _avgPlaneNormal.add(_n);
          flattenCount++;
        }
      }
      if (flattenCount > 0) {
        _avgPlanePoint.divideScalar(flattenCount);
        _avgPlaneNormal.normalize();
      } else {
        _avgPlanePoint.copy(_center);
        _avgPlaneNormal.copy(strike.nrm);
      }
    }

    const srcPositions = settings.brush === 'smooth' ? [...positions] : positions;

    for (let i = 0; i < vertCount; i++) {
      _v.set(srcPositions[i * 3], srcPositions[i * 3 + 1], srcPositions[i * 3 + 2]);
      const dist = _v.distanceTo(_center);
      if (dist >= radius) continue;
      const w = brushFalloff(dist, radius);
      _n.set(normals[i * 3] || 0, normals[i * 3 + 1] || 1, normals[i * 3 + 2] || 0).normalize();

      switch (settings.brush) {
        case 'draw': {
          const disp = w * strength;
          positions[i * 3] += strike.nrm.x * disp;
          positions[i * 3 + 1] += strike.nrm.y * disp;
          positions[i * 3 + 2] += strike.nrm.z * disp;
          break;
        }
        case 'clay': {
          const disp = Math.min(w, 0.75) * strength * 1.1;
          positions[i * 3] += strike.nrm.x * disp;
          positions[i * 3 + 1] += strike.nrm.y * disp;
          positions[i * 3 + 2] += strike.nrm.z * disp;
          break;
        }
        case 'inflate': {
          const disp = w * strength;
          positions[i * 3] += _n.x * disp;
          positions[i * 3 + 1] += _n.y * disp;
          positions[i * 3 + 2] += _n.z * disp;
          break;
        }
        case 'grab': {
          positions[i * 3] += strike.delta.x * w;
          positions[i * 3 + 1] += strike.delta.y * w;
          positions[i * 3 + 2] += strike.delta.z * w;
          break;
        }
        case 'pinch': {
          const pull = w * Math.abs(strength) * 0.85;
          const dir = _center.clone().sub(_v);
          positions[i * 3] += dir.x * pull;
          positions[i * 3 + 1] += dir.y * pull;
          positions[i * 3 + 2] += dir.z * pull;
          break;
        }
        case 'crease': {
          const pull = w * Math.abs(strength) * 0.45;
          const indent = w * w * strength * 1.4;
          const dir = _center.clone().sub(_v);
          positions[i * 3] += dir.x * pull - strike.nrm.x * indent;
          positions[i * 3 + 1] += dir.y * pull - strike.nrm.y * indent;
          positions[i * 3 + 2] += dir.z * pull - strike.nrm.z * indent;
          break;
        }
        case 'flatten': {
          const signedDist = _v.clone().sub(_avgPlanePoint).dot(_avgPlaneNormal);
          const factor = w * Math.abs(strength) * 3.0;
          const clamped = THREE.MathUtils.clamp(factor, 0, 0.9);
          positions[i * 3] -= _avgPlaneNormal.x * signedDist * clamped;
          positions[i * 3 + 1] -= _avgPlaneNormal.y * signedDist * clamped;
          positions[i * 3 + 2] -= _avgPlaneNormal.z * signedDist * clamped;
          break;
        }
        case 'smooth': {
          const nb = neighbors?.[i];
          if (nb && nb.size > 0) {
            let ax = 0,
              ay = 0,
              az = 0;
            nb.forEach((ni) => {
              ax += srcPositions[ni * 3];
              ay += srcPositions[ni * 3 + 1];
              az += srcPositions[ni * 3 + 2];
            });
            ax /= nb.size;
            ay /= nb.size;
            az /= nb.size;
            const sf = THREE.MathUtils.clamp(w * Math.abs(settings.strength) * 0.6, 0, 0.9);
            positions[i * 3] = srcPositions[i * 3] + (ax - srcPositions[i * 3]) * sf;
            positions[i * 3 + 1] = srcPositions[i * 3 + 1] + (ay - srcPositions[i * 3 + 1]) * sf;
            positions[i * 3 + 2] = srcPositions[i * 3 + 2] + (az - srcPositions[i * 3 + 2]) * sf;
          }
          break;
        }
      }
    }
  }

  const next = { ...data, positions };
  const geo = meshDataToBufferGeometry(next);
  return bufferGeometryToMeshData(geo, data.primitiveType, data.textString);
}
