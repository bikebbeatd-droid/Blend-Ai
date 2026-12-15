import * as THREE from 'three';
import type { MaterialData, MaterialPreset, ProceduralTextureSpec } from '../types/studio';

export const MATERIAL_PRESETS: Record<MaterialPreset, Partial<MaterialData>> = {
  custom: {
    name: 'Standard Clay',
    color: '#9ca3af',
    metalness: 0.08,
    roughness: 0.55,
    opacity: 1,
    transparent: false,
    emissive: '#000000',
    emissiveIntensity: 0,
    clearcoat: 0,
    clearcoatRoughness: 0.1,
    ior: 1.5,
    transmission: 0,
    proceduralPattern: undefined,
  },
  wood: {
    name: 'Oak Wood',
    color: '#b87d4b',
    metalness: 0.0,
    roughness: 0.68,
    opacity: 1,
    transparent: false,
    clearcoat: 0.18,
    clearcoatRoughness: 0.35,
    proceduralPattern: {
      pattern: 'wood',
      primaryColor: '#8d5524',
      secondaryColor: '#c68642',
      accentColor: '#5c3317',
      scale: 2,
      bumpStrength: 0.45,
    },
  },
  metal: {
    name: 'Brushed Steel',
    color: '#9aa4b2',
    metalness: 0.92,
    roughness: 0.28,
    opacity: 1,
    transparent: false,
    clearcoat: 0.15,
    proceduralPattern: {
      pattern: 'metal_brushed',
      primaryColor: '#8b95a5',
      secondaryColor: '#cbd5e1',
      scale: 3,
      bumpStrength: 0.3,
    },
  },
  glass: {
    name: 'Optical Glass',
    color: '#dff6ff',
    metalness: 0.05,
    roughness: 0.05,
    opacity: 0.38,
    transparent: true,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.52,
    transmission: 0.88,
    proceduralPattern: undefined,
  },
  plastic: {
    name: 'Glossy ABS Plastic',
    color: '#eb7a26',
    metalness: 0.02,
    roughness: 0.25,
    opacity: 1,
    transparent: false,
    clearcoat: 0.6,
    clearcoatRoughness: 0.15,
    proceduralPattern: undefined,
  },
  stone: {
    name: 'Carved Granite',
    color: '#7c8088',
    metalness: 0.04,
    roughness: 0.88,
    opacity: 1,
    transparent: false,
    clearcoat: 0,
    proceduralPattern: {
      pattern: 'marble',
      primaryColor: '#5c6068',
      secondaryColor: '#9aa0a8',
      accentColor: '#3f434a',
      scale: 3,
      bumpStrength: 0.75,
    },
  },
  concrete: {
    name: 'Architectural Concrete',
    color: '#8e9296',
    metalness: 0.0,
    roughness: 0.92,
    opacity: 1,
    transparent: false,
    clearcoat: 0,
    proceduralPattern: {
      pattern: 'concrete',
      primaryColor: '#777b80',
      secondaryColor: '#a2a6ab',
      scale: 4,
      bumpStrength: 0.65,
    },
  },
  fabric: {
    name: 'Woven Linen',
    color: '#4f6d8c',
    metalness: 0.0,
    roughness: 0.9,
    opacity: 1,
    transparent: false,
    clearcoat: 0,
    proceduralPattern: {
      pattern: 'fabric',
      primaryColor: '#3b5672',
      secondaryColor: '#6989ab',
      scale: 8,
      bumpStrength: 0.6,
    },
  },
  gold: {
    name: 'Polished 24K Gold',
    color: '#ffd15c',
    metalness: 1.0,
    roughness: 0.16,
    opacity: 1,
    transparent: false,
    clearcoat: 0.3,
    clearcoatRoughness: 0.08,
    proceduralPattern: undefined,
  },
  chrome: {
    name: 'Mirror Chrome',
    color: '#f1f5f9',
    metalness: 1.0,
    roughness: 0.05,
    opacity: 1,
    transparent: false,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    proceduralPattern: undefined,
  },
};

export function createDefaultMaterial(preset: MaterialPreset = 'custom', colorOverride?: string): MaterialData {
  const base = MATERIAL_PRESETS[preset] || MATERIAL_PRESETS.custom;
  return {
    name: base.name || 'Material',
    preset,
    color: colorOverride || base.color || '#9ca3af',
    metalness: base.metalness ?? 0.1,
    roughness: base.roughness ?? 0.5,
    opacity: base.opacity ?? 1,
    transparent: base.transparent ?? false,
    emissive: base.emissive || '#000000',
    emissiveIntensity: base.emissiveIntensity ?? 0,
    clearcoat: base.clearcoat ?? 0,
    clearcoatRoughness: base.clearcoatRoughness ?? 0.1,
    ior: base.ior ?? 1.5,
    transmission: base.transmission ?? 0,
    wireframe: false,
    flatShading: false,
    doubleSided: false,
    proceduralPattern: base.proceduralPattern ? { ...base.proceduralPattern } : undefined,
    uvRepeat: [1, 1],
    uvOffset: [0, 0],
  };
}

// Cache procedural textures so frames don't regenerate canvases unnecessarily
const proceduralTextureCache = new Map<string, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>();
const uploadedTextureCache = new Map<string, THREE.Texture>();

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function generateProceduralCanvasTextures(
  spec: ProceduralTextureSpec,
  maxAnisotropy = 4
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; previewDataUrl: string } {
  const key = JSON.stringify(spec);
  const existing = proceduralTextureCache.get(key);
  if (existing) {
    return {
      ...existing,
      previewDataUrl: (existing.map.image as HTMLCanvasElement).toDataURL('image/png'),
    };
  }

  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = spec.primaryColor;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const scale = Math.max(1, spec.scale || 2);

  if (spec.pattern === 'wood') {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x += 2) {
        const v = Math.sin((x / size) * Math.PI * 6 * scale + Math.sin((y / size) * 4) * 2.5);
        const t = (v + 1) * 0.5;
        ctx.fillStyle = t > 0.5 ? spec.secondaryColor : spec.primaryColor;
        ctx.globalAlpha = 0.25 + t * 0.4;
        ctx.fillRect(x, y, 2, 1);
        const b = Math.round(110 + t * 50);
        bCtx.fillStyle = `rgb(${b},${b},${b})`;
        bCtx.fillRect(x, y, 2, 1);
      }
    }
    ctx.globalAlpha = 1;
  } else if (spec.pattern === 'metal_brushed') {
    for (let y = 0; y < size; y++) {
      const n = hash2D(y, scale);
      ctx.fillStyle = n > 0.5 ? spec.secondaryColor : spec.primaryColor;
      ctx.globalAlpha = 0.25 + n * 0.3;
      ctx.fillRect(0, y, size, 1);
      const b = Math.round(105 + n * 55);
      bCtx.fillStyle = `rgb(${b},${b},${b})`;
      bCtx.fillRect(0, y, size, 1);
    }
    ctx.globalAlpha = 1;
  } else if (spec.pattern === 'fabric') {
    const step = Math.max(4, Math.round(16 / Math.min(scale, 4)));
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const even = ((x / step + y / step) % 2) === 0;
        ctx.fillStyle = even ? spec.primaryColor : spec.secondaryColor;
        ctx.fillRect(x, y, step - 1, step - 1);
        bCtx.fillStyle = even ? '#a8a8a8' : '#646464';
        bCtx.fillRect(x, y, step - 1, step - 1);
      }
    }
  } else if (spec.pattern === 'brick') {
    const rows = 8;
    const cols = 4;
    const bh = size / rows;
    const bw = size / cols;
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#404040';
    bCtx.fillRect(0, 0, size, size);
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        ctx.fillStyle = spec.primaryColor;
        ctx.fillRect(c * bw + offset + 3, r * bh + 3, bw - 6, bh - 6);
        bCtx.fillStyle = '#c8c8c8';
        bCtx.fillRect(c * bw + offset + 3, r * bh + 3, bw - 6, bh - 6);
      }
    }
  } else if (spec.pattern === 'carbon') {
    const cell = 12;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const diag = ((x / cell + y / cell) % 2) === 0;
        ctx.fillStyle = diag ? spec.primaryColor : spec.secondaryColor;
        ctx.fillRect(x, y, cell, cell);
        bCtx.fillStyle = diag ? '#9c9c9c' : '#585858';
        bCtx.fillRect(x, y, cell, cell);
      }
    }
  } else if (spec.pattern === 'circuit') {
    ctx.fillStyle = spec.primaryColor;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = spec.accentColor || spec.secondaryColor;
    ctx.lineWidth = 3;
    bCtx.strokeStyle = '#d8d8d8';
    bCtx.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const sx = Math.floor(hash2D(i, 1) * 16) * 16;
      const sy = Math.floor(hash2D(i, 2) * 16) * 16;
      const ex = Math.floor(hash2D(i, 3) * 16) * 16;
      const ey = sy;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.lineTo(ex, Math.floor(hash2D(i, 4) * 16) * 16);
      ctx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(sx, sy);
      bCtx.lineTo(ex, ey);
      bCtx.stroke();
    }
  } else if (spec.pattern === 'checker') {
    const step = 32;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const alt = ((x / step + y / step) % 2) === 0;
        ctx.fillStyle = alt ? spec.primaryColor : spec.secondaryColor;
        ctx.fillRect(x, y, step, step);
      }
    }
  } else {
    // concrete / marble / scales speckled noise
    const cell = 4;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const n = hash2D(x * 0.2 * scale, y * 0.2 * scale);
        ctx.fillStyle = n > 0.5 ? spec.secondaryColor : spec.primaryColor;
        ctx.globalAlpha = 0.2 + n * 0.45;
        ctx.fillRect(x, y, cell, cell);
        const b = Math.round(90 + n * 85);
        bCtx.fillStyle = `rgb(${b},${b},${b})`;
        bCtx.fillRect(x, y, cell, cell);
      }
    }
    ctx.globalAlpha = 1;
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.needsUpdate = true;

  proceduralTextureCache.set(key, { map, bumpMap });
  return {
    map,
    bumpMap,
    previewDataUrl: albedoCanvas.toDataURL('image/png'),
  };
}

function loadCachedDataUrlTexture(dataUrl: string, isColor: boolean, maxAnisotropy: number): THREE.Texture {
  const key = `${isColor ? 'c' : 'd'}:${dataUrl.slice(0, 120)}:${dataUrl.length}`;
  const cached = uploadedTextureCache.get(key);
  if (cached) return cached;

  const img = new Image();
  const tex = new THREE.Texture(img);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  img.onload = () => {
    tex.needsUpdate = true;
  };
  img.src = dataUrl;
  uploadedTextureCache.set(key, tex);
  return tex;
}

export function buildThreeMaterial(
  matData: MaterialData,
  options: { isSoftwareGl: boolean; maxAnisotropy: number; selected?: boolean }
): THREE.MeshPhysicalMaterial {
  const useTransmission = !options.isSoftwareGl && matData.transmission > 0.05;
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(matData.color || '#9ca3af'),
    metalness: matData.metalness,
    roughness: matData.roughness,
    opacity: useTransmission ? 1 : matData.opacity,
    transparent: matData.transparent || matData.opacity < 0.99 || useTransmission,
    emissive: new THREE.Color(matData.emissive || '#000000'),
    emissiveIntensity: matData.emissiveIntensity || 0,
    clearcoat: matData.clearcoat || 0,
    clearcoatRoughness: matData.clearcoatRoughness ?? 0.1,
    ior: matData.ior || 1.5,
    transmission: useTransmission ? matData.transmission : 0,
    thickness: useTransmission ? 1.2 : 0,
    wireframe: matData.wireframe,
    flatShading: matData.flatShading,
    side: matData.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !useTransmission && matData.opacity >= 0.99,
  });

  const [rx, ry] = matData.uvRepeat || [1, 1];
  const [ox, oy] = matData.uvOffset || [0, 0];

  if (matData.textureDataUrl) {
    const tex = loadCachedDataUrlTexture(matData.textureDataUrl, true, options.maxAnisotropy);
    tex.repeat.set(rx, ry);
    tex.offset.set(ox, oy);
    mat.map = tex;
  } else if (matData.proceduralPattern) {
    const { map, bumpMap } = generateProceduralCanvasTextures(
      matData.proceduralPattern,
      options.maxAnisotropy
    );
    map.repeat.set(rx, ry);
    map.offset.set(ox, oy);
    bumpMap.repeat.set(rx, ry);
    bumpMap.offset.set(ox, oy);
    mat.map = map;
    mat.bumpMap = bumpMap;
    mat.bumpScale = (matData.proceduralPattern.bumpStrength ?? 0.4) * 0.06;
  }

  if (matData.normalMapDataUrl) {
    const nTex = loadCachedDataUrlTexture(matData.normalMapDataUrl, false, options.maxAnisotropy);
    nTex.repeat.set(rx, ry);
    nTex.offset.set(ox, oy);
    mat.normalMap = nTex;
  }

  mat.needsUpdate = true;
  return mat;
}
