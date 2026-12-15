import * as THREE from 'three';
import type { AnimationTrack, Keyframe, TransformData } from '../types/studio';

function lerpVec3(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function evaluateTrackAtFrame(
  track: AnimationTrack | undefined,
  frame: number,
  fallback: TransformData
): {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  boneRotations?: Record<string, [number, number, number]>;
} {
  if (!track || track.keyframes.length === 0) {
    return {
      position: fallback.position,
      rotation: fallback.rotation,
      scale: fallback.scale,
    };
  }

  const kfs = track.keyframes;
  if (frame <= kfs[0].frame) {
    return {
      position: kfs[0].position || fallback.position,
      rotation: kfs[0].rotation || fallback.rotation,
      scale: kfs[0].scale || fallback.scale,
      boneRotations: kfs[0].boneRotations,
    };
  }
  const last = kfs[kfs.length - 1];
  if (frame >= last.frame) {
    return {
      position: last.position || fallback.position,
      rotation: last.rotation || fallback.rotation,
      scale: last.scale || fallback.scale,
      boneRotations: last.boneRotations,
    };
  }

  let prev: Keyframe = kfs[0];
  let next: Keyframe = last;
  for (let i = 0; i < kfs.length - 1; i++) {
    if (frame >= kfs[i].frame && frame <= kfs[i + 1].frame) {
      prev = kfs[i];
      next = kfs[i + 1];
      break;
    }
  }

  const span = Math.max(1e-5, next.frame - prev.frame);
  const t = THREE.MathUtils.smoothstep((frame - prev.frame) / span, 0, 1);

  const position = lerpVec3(
    prev.position || fallback.position,
    next.position || fallback.position,
    t
  );
  const rotation = lerpVec3(
    prev.rotation || fallback.rotation,
    next.rotation || fallback.rotation,
    t
  );
  const scale = lerpVec3(prev.scale || fallback.scale, next.scale || fallback.scale, t);

  let boneRotations: Record<string, [number, number, number]> | undefined;
  if (prev.boneRotations || next.boneRotations) {
    boneRotations = {};
    const keys = new Set([
      ...Object.keys(prev.boneRotations || {}),
      ...Object.keys(next.boneRotations || {}),
    ]);
    keys.forEach((bId) => {
      const rA = prev.boneRotations?.[bId] || [0, 0, 0];
      const rB = next.boneRotations?.[bId] || [0, 0, 0];
      boneRotations![bId] = lerpVec3(rA, rB, t);
    });
  }

  return { position, rotation, scale, boneRotations };
}
