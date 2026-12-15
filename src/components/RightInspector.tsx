import React, { useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Bone,
  Box,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Folder,
  Layers,
  Lock,
  Palette,
  Plus,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  Upload,
  Wrench,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { getTriangleCount, getVertexCount } from '../engine/geometryOps';
import { generateProceduralCanvasTextures } from '../engine/materials';
import type { MaterialPreset, ModifierType, SceneObject } from '../types/studio';

const MATERIAL_PRESET_LIST: Array<{ id: MaterialPreset; label: string; swatch: string }> = [
  { id: 'wood', label: 'Wood', swatch: '#b87d4b' },
  { id: 'metal', label: 'Metal', swatch: '#9aa4b2' },
  { id: 'glass', label: 'Glass', swatch: '#bce8f7' },
  { id: 'plastic', label: 'Plastic', swatch: '#eb7a26' },
  { id: 'stone', label: 'Stone', swatch: '#7c8088' },
  { id: 'concrete', label: 'Concrete', swatch: '#8e9296' },
  { id: 'fabric', label: 'Fabric', swatch: '#4f6d8c' },
  { id: 'gold', label: 'Gold', swatch: '#ffd15c' },
  { id: 'chrome', label: 'Chrome', swatch: '#f1f5f9' },
];

const MODIFIER_LIST: Array<{ id: ModifierType; label: string }> = [
  { id: 'subdivision', label: 'Subdivision Surface' },
  { id: 'mirror', label: 'Mirror' },
  { id: 'array', label: 'Array' },
  { id: 'bevel', label: 'Bevel' },
  { id: 'solidify', label: 'Solidify' },
  { id: 'decimate', label: 'Decimate' },
  { id: 'smooth', label: 'Smooth' },
  { id: 'wireframe', label: 'Wireframe' },
];

export const RightInspector: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [panelWidth, setPanelWidth] = useState(310);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [aiMatPrompt, setAiMatPrompt] = useState('');
  const [aiMatLoading, setAiMatLoading] = useState(false);
  const [aiMatError, setAiMatError] = useState<string | null>(null);
  const [addModType, setAddModType] = useState<ModifierType>('subdivision');

  const albedoInputRef = useRef<HTMLInputElement>(null);
  const normalInputRef = useRef<HTMLInputElement>(null);

  const store = useStudioStore();
  const activeObj = store.objects.find((o) => o.id === store.activeObjectId) || null;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelWidth;
    const onMove = (mv: MouseEvent) => {
      const next = Math.min(460, Math.max(250, startW + (startX - mv.clientX)));
      setPanelWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (collapsed) {
    return (
      <div className="w-8 bg-[#1b1d23] border-l border-[#2e323e] flex flex-col items-center py-2 shrink-0">
        <button
          onClick={() => setCollapsed(false)}
          title="Expand Inspector"
          className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-[#2a2d37]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const tabs: Array<{
    id: typeof store.activeRightTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'outliner', label: 'Scene', icon: Layers },
    { id: 'transform', label: 'Object', icon: Sliders },
    { id: 'material', label: 'Material', icon: Palette },
    { id: 'modifiers', label: 'Modifiers', icon: Wrench },
    { id: 'lighting', label: 'Lights', icon: Sun },
    { id: 'camera', label: 'Camera', icon: Camera },
    { id: 'rigging', label: 'Rigging', icon: Bone },
  ];

  const handleUploadTexture = (file: File, target: 'albedo' | 'normal') => {
    if (!activeObj) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      if (target === 'albedo') {
        store.updateObjectMaterial(activeObj.id, {
          textureDataUrl: dataUrl,
          proceduralPattern: undefined,
        });
      } else {
        store.updateObjectMaterial(activeObj.id, { normalMapDataUrl: dataUrl });
      }
      store.setStatusToast(`Uploaded ${target} texture`);
    };
    reader.readAsDataURL(file);
  };

  const handleAiMaterialGenerate = async () => {
    if (!activeObj || !aiMatPrompt.trim()) return;
    setAiMatLoading(true);
    setAiMatError(null);
    try {
      const resp = await fetch('/api/ai/generate-material', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiMatPrompt.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setAiMatError(data.error || 'AI material generation failed.');
        return;
      }
      const m = data.material;
      store.pushHistory();
      store.updateObjectMaterial(activeObj.id, {
        name: m.name || aiMatPrompt.trim(),
        preset: m.preset || 'custom',
        color: m.color || '#9ca3af',
        metalness: m.metalness ?? 0.2,
        roughness: m.roughness ?? 0.5,
        opacity: m.opacity ?? 1,
        transparent: Boolean(m.transparent || (m.opacity !== undefined && m.opacity < 0.99)),
        emissive: m.emissive || '#000000',
        emissiveIntensity: m.emissiveIntensity ?? 0,
        clearcoat: m.clearcoat ?? 0,
        ior: m.ior ?? 1.5,
        transmission: m.transmission ?? 0,
        proceduralPattern: m.proceduralPattern,
        textureDataUrl: undefined,
      });
      store.setStatusToast(`Applied AI Material: ${m.name}`);
    } catch (err) {
      setAiMatError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setAiMatLoading(false);
    }
  };

  const renderOutlinerNode = (obj: SceneObject, depth = 0): React.ReactNode => {
    const children = store.objects.filter((o) => o.parentId === obj.id);
    const isSelected = store.selectedObjectIds.includes(obj.id);
    const Icon =
      obj.type === 'group'
        ? Folder
        : obj.type === 'light'
          ? Sun
          : obj.type === 'camera'
            ? Camera
            : obj.type === 'rig'
              ? Bone
              : Box;

    return (
      <div key={obj.id}>
        <div
          onClick={(e) => store.selectObject(obj.id, e.shiftKey)}
          onDoubleClick={() => {
            setRenamingId(obj.id);
            setRenameText(obj.name);
          }}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`flex items-center justify-between gap-1.5 pr-2 py-1 text-xs cursor-pointer rounded transition-colors ${
            isSelected ? 'bg-[#eb7a26]/25 text-white' : 'text-gray-300 hover:bg-[#272a34]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Icon
              className={`w-3.5 h-3.5 shrink-0 ${
                isSelected ? 'text-[#eb7a26]' : 'text-gray-400'
              }`}
            />
            {renamingId === obj.id ? (
              <input
                autoFocus
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                onBlur={() => {
                  store.renameObject(obj.id, renameText);
                  setRenamingId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    store.renameObject(obj.id, renameText);
                    setRenamingId(null);
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                className="bg-[#141518] border border-[#eb7a26] rounded px-1 py-0.5 text-xs text-white w-28 outline-none"
              />
            ) : (
              <span className="truncate">{obj.name}</span>
            )}
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={(e) => {
                e.stopPropagation();
                store.toggleObjectVisibility(obj.id);
              }}
              className="p-1 text-gray-400 hover:text-white"
              title={obj.visible ? 'Hide' : 'Show'}
            >
              {obj.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-gray-600" />}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                store.toggleObjectLock(obj.id);
              }}
              className="p-1 text-gray-400 hover:text-white"
              title={obj.locked ? 'Unlock' : 'Lock'}
            >
              {obj.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
            </button>
          </div>
        </div>
        {children.map((c) => renderOutlinerNode(c, depth + 1))}
      </div>
    );
  };

  const rootObjects = store.objects.filter((o) => !o.parentId || !store.objects.some((p) => p.id === o.parentId));

  // Preview texture swatch URL if procedural
  let matPreviewUrl = activeObj?.material?.textureDataUrl;
  if (!matPreviewUrl && activeObj?.material?.proceduralPattern) {
    matPreviewUrl = generateProceduralCanvasTextures(activeObj.material.proceduralPattern).previewDataUrl;
  }

  return (
    <aside
      style={{ width: panelWidth }}
      className="relative bg-[#1b1d23] border-l border-[#2e323e] flex shrink-0 h-full z-20"
    >
      {/* Left Resize Handle */}
      <div
        onMouseDown={startResize}
        className="w-1 hover:bg-[#eb7a26] cursor-col-resize transition-colors shrink-0"
        title="Drag to resize panel"
      />

      {/* Vertical Icon Tab Rail (Blender Properties Style) */}
      <div className="w-9 bg-[#16181d] border-r border-[#2a2e39] flex flex-col items-center py-2 gap-1 shrink-0">
        <button
          onClick={() => setCollapsed(true)}
          title="Collapse Panel"
          className="p-1.5 mb-1 rounded text-gray-400 hover:text-white hover:bg-[#2a2d37]"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = store.activeRightTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => store.setRightTab(t.id)}
              title={t.label}
              className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
                active ? 'bg-[#eb7a26] text-white' : 'text-gray-400 hover:bg-[#262933] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          );
        })}
      </div>

      {/* Main Inspector Body */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[#2e323e] flex items-center justify-between">
          <span className="text-xs font-semibold text-white">
            {tabs.find((t) => t.id === store.activeRightTab)?.label}
          </span>
          {activeObj && (
            <span className="text-[11px] text-gray-400 truncate max-w-[140px]">{activeObj.name}</span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
          {/* 1. SCENE OUTLINER */}
          {store.activeRightTab === 'outliner' && (
            <>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] text-gray-400 font-mono-num">
                  {store.objects.length} objects
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => store.duplicateSelected()}
                    disabled={store.selectedObjectIds.length === 0}
                    className="p-1 rounded bg-[#262933] hover:bg-[#323644] text-gray-300 disabled:opacity-40"
                    title="Duplicate"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => store.groupSelected()}
                    disabled={store.selectedObjectIds.length === 0}
                    className="px-2 py-1 rounded bg-[#262933] hover:bg-[#323644] text-[11px] text-gray-200 disabled:opacity-40"
                  >
                    Group
                  </button>
                  <button
                    onClick={() => store.deleteSelected()}
                    disabled={store.selectedObjectIds.length === 0}
                    className="p-1 rounded bg-red-950/60 hover:bg-red-900/70 text-red-200 disabled:opacity-40"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-0.5 bg-[#141518] border border-[#2a2e39] rounded p-1.5 max-h-64 overflow-y-auto">
                {rootObjects.length === 0 ? (
                  <div className="text-center text-gray-500 py-4 text-xs">Scene is empty. Add a mesh!</div>
                ) : (
                  rootObjects.map((o) => renderOutlinerNode(o, 0))
                )}
              </div>

              <div className="border-t border-[#2e323e] pt-2.5">
                <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Quick Add Mesh</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['cube', 'sphere', 'cylinder', 'cone', 'torus', 'plane'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => store.addPrimitive(p)}
                      className="px-2 py-1.5 rounded bg-[#262933] hover:bg-[#323644] text-[11px] capitalize text-gray-200 border border-[#343846]"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {activeObj?.meshData && (
                <div className="border-t border-[#2e323e] pt-2 text-[11px] font-mono-num text-gray-400 space-y-0.5">
                  <div>Vertices: {getVertexCount(activeObj.meshData)}</div>
                  <div>Triangles: {getTriangleCount(activeObj.meshData)}</div>
                </div>
              )}
            </>
          )}

          {/* 2. TRANSFORM & OBJECT PROPERTIES */}
          {store.activeRightTab === 'transform' && (
            activeObj ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Object Name</label>
                  <input
                    value={activeObj.name}
                    onChange={(e) => store.renameObject(activeObj.id, e.target.value)}
                    className="w-full bg-[#141518] border border-[#323642] rounded px-2 py-1.5 text-xs text-white outline-none focus:border-[#eb7a26]"
                  />
                </div>

                {(['position', 'rotation', 'scale'] as const).map((prop) => {
                  const isRot = prop === 'rotation';
                  const vals = activeObj.transform[prop];
                  return (
                    <div key={prop} className="space-y-1">
                      <div className="text-[11px] font-semibold text-gray-300 capitalize">
                        {prop} {isRot ? '(deg)' : ''}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
                          const displayVal = isRot
                            ? Number(THREE.MathUtils.radToDeg(vals[idx]).toFixed(1))
                            : Number(vals[idx].toFixed(3));
                          const axisColor =
                            idx === 0 ? 'text-red-400' : idx === 1 ? 'text-green-400' : 'text-blue-400';
                          return (
                            <div
                              key={axis}
                              className="flex items-center bg-[#141518] border border-[#323642] rounded px-1.5 py-1"
                            >
                              <span className={`text-[10px] font-mono-num font-bold mr-1 ${axisColor}`}>
                                {axis}
                              </span>
                              <input
                                type="number"
                                step={isRot ? 5 : 0.1}
                                value={displayVal}
                                onChange={(e) => {
                                  const num = parseFloat(e.target.value) || 0;
                                  const next = [...vals] as [number, number, number];
                                  next[idx] = isRot ? THREE.MathUtils.degToRad(num) : num;
                                  store.updateObjectTransform(activeObj.id, { [prop]: next });
                                }}
                                className="w-full bg-transparent text-[11px] font-mono-num text-white outline-none min-w-0"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Parent Object</label>
                  <select
                    value={activeObj.parentId || ''}
                    onChange={(e) => store.parentObject(activeObj.id, e.target.value || null)}
                    className="w-full bg-[#141518] border border-[#323642] rounded px-2 py-1.5 text-xs text-white"
                  >
                    <option value="">None (Scene Root)</option>
                    {store.objects
                      .filter((o) => o.id !== activeObj.id)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    onClick={() =>
                      store.updateObjectTransform(
                        activeObj.id,
                        { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                        true
                      )
                    }
                    className="py-1.5 rounded bg-[#262933] hover:bg-[#323644] border border-[#343846] text-gray-200"
                  >
                    Reset Transform
                  </button>
                  <button
                    onClick={() => store.insertKeyframe(activeObj.id)}
                    className="py-1.5 rounded bg-[#eb7a26]/20 hover:bg-[#eb7a26]/30 border border-[#eb7a26]/60 text-amber-300"
                  >
                    Insert Keyframe
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-gray-500 text-center py-6">Select an object in the viewport or outliner.</div>
            )
          )}

          {/* 3. MATERIAL & TEXTURE EDITOR */}
          {store.activeRightTab === 'material' && (
            activeObj?.material ? (
              <div className="space-y-3">
                {/* Material Swatch Preview */}
                <div className="flex items-center gap-3 bg-[#141518] border border-[#2e323e] rounded p-2">
                  <div
                    className="w-12 h-12 rounded-lg border border-[#3a4050] shrink-0 overflow-hidden"
                    style={{
                      backgroundColor: activeObj.material.color,
                      backgroundImage: matPreviewUrl ? `url(${matPreviewUrl})` : undefined,
                      backgroundSize: 'cover',
                    }}
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{activeObj.material.name}</div>
                    <div className="text-[10px] font-mono-num text-gray-400">
                      M: {activeObj.material.metalness.toFixed(2)} · R: {activeObj.material.roughness.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Realistic Material Presets */}
                <div>
                  <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Realistic Presets</div>
                  <div className="grid grid-cols-3 gap-1">
                    {MATERIAL_PRESET_LIST.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => store.applyMaterialPreset(activeObj.id, p.id)}
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded border text-[11px] transition-colors ${
                          activeObj.material?.preset === p.id
                            ? 'bg-[#eb7a26]/20 border-[#eb7a26] text-white'
                            : 'bg-[#262933] border-[#343846] text-gray-300 hover:text-white'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                          style={{ backgroundColor: p.swatch }}
                        />
                        <span className="truncate">{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Core PBR Sliders */}
                <div className="space-y-2 border-t border-[#2e323e] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-300">Base Color</span>
                    <input
                      type="color"
                      value={activeObj.material.color}
                      onChange={(e) => store.updateObjectMaterial(activeObj.id, { color: e.target.value })}
                      className="w-10 h-6 bg-transparent border-0 cursor-pointer"
                    />
                  </div>

                  {[
                    { key: 'metalness', label: 'Metallic', min: 0, max: 1, step: 0.01 },
                    { key: 'roughness', label: 'Roughness', min: 0, max: 1, step: 0.01 },
                    { key: 'opacity', label: 'Opacity', min: 0.05, max: 1, step: 0.01 },
                    { key: 'clearcoat', label: 'Clearcoat', min: 0, max: 1, step: 0.01 },
                    { key: 'transmission', label: 'Glass Transmission', min: 0, max: 1, step: 0.01 },
                  ].map((s) => {
                    const val = (activeObj.material as any)[s.key] as number;
                    return (
                      <div key={s.key}>
                        <div className="flex justify-between text-[11px] text-gray-300">
                          <span>{s.label}</span>
                          <span className="font-mono-num">{val.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={s.min}
                          max={s.max}
                          step={s.step}
                          value={val}
                          onChange={(e) => {
                            const num = parseFloat(e.target.value);
                            const patch: any = { [s.key]: num };
                            if (s.key === 'opacity' && num < 0.99) patch.transparent = true;
                            if (s.key === 'transmission' && num > 0.05) patch.transparent = true;
                            store.updateObjectMaterial(activeObj.id, patch);
                          }}
                          className="w-full"
                        />
                      </div>
                    );
                  })}

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-gray-300">Emission Color</span>
                    <input
                      type="color"
                      value={activeObj.material.emissive}
                      onChange={(e) => store.updateObjectMaterial(activeObj.id, { emissive: e.target.value })}
                      className="w-10 h-6 bg-transparent border-0 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-gray-300">
                      <span>Emission Strength</span>
                      <span className="font-mono-num">{activeObj.material.emissiveIntensity.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      step={0.05}
                      value={activeObj.material.emissiveIntensity}
                      onChange={(e) =>
                        store.updateObjectMaterial(activeObj.id, {
                          emissiveIntensity: parseFloat(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <label className="flex items-center gap-1.5 text-[11px] text-gray-300">
                      <input
                        type="checkbox"
                        checked={activeObj.material.wireframe}
                        onChange={(e) => store.updateObjectMaterial(activeObj.id, { wireframe: e.target.checked })}
                      />
                      Wireframe
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-gray-300">
                      <input
                        type="checkbox"
                        checked={activeObj.material.flatShading}
                        onChange={(e) => store.updateObjectMaterial(activeObj.id, { flatShading: e.target.checked })}
                      />
                      Flat Shading
                    </label>
                  </div>
                </div>

                {/* Textures & UV Mapping */}
                <div className="border-t border-[#2e323e] pt-2.5 space-y-2">
                  <div className="text-[11px] font-semibold text-gray-400">Textures & UV Mapping</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => albedoInputRef.current?.click()}
                      className="flex items-center justify-center gap-1 py-1.5 rounded bg-[#262933] hover:bg-[#323644] border border-[#343846] text-[11px] text-gray-200"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Color Map</span>
                    </button>
                    <button
                      onClick={() => normalInputRef.current?.click()}
                      className="flex items-center justify-center gap-1 py-1.5 rounded bg-[#262933] hover:bg-[#323644] border border-[#343846] text-[11px] text-gray-200"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Normal Map</span>
                    </button>
                    <input
                      ref={albedoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && handleUploadTexture(e.target.files[0], 'albedo')}
                    />
                    <input
                      ref={normalInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && handleUploadTexture(e.target.files[0], 'normal')}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="text-[10px] text-gray-400">UV Repeat X</span>
                      <input
                        type="number"
                        step={0.5}
                        min={0.1}
                        value={activeObj.material.uvRepeat[0]}
                        onChange={(e) =>
                          store.updateObjectMaterial(activeObj.id, {
                            uvRepeat: [parseFloat(e.target.value) || 1, activeObj.material!.uvRepeat[1]],
                          })
                        }
                        className="w-full bg-[#141518] border border-[#323642] rounded px-1.5 py-1 text-[11px] font-mono-num text-white"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400">UV Repeat Y</span>
                      <input
                        type="number"
                        step={0.5}
                        min={0.1}
                        value={activeObj.material.uvRepeat[1]}
                        onChange={(e) =>
                          store.updateObjectMaterial(activeObj.id, {
                            uvRepeat: [activeObj.material!.uvRepeat[0], parseFloat(e.target.value) || 1],
                          })
                        }
                        className="w-full bg-[#141518] border border-[#323642] rounded px-1.5 py-1 text-[11px] font-mono-num text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* AI Texture & Material Generator */}
                <div className="border-t border-[#2e323e] pt-2.5 space-y-1.5">
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>AI Texture & Material Generator</span>
                  </div>
                  <div className="flex gap-1">
                    <input
                      value={aiMatPrompt}
                      onChange={(e) => setAiMatPrompt(e.target.value)}
                      placeholder="e.g. weathered copper circuit"
                      className="flex-1 bg-[#141518] border border-[#323642] rounded px-2 py-1 text-xs text-white outline-none focus:border-[#eb7a26]"
                    />
                    <button
                      disabled={aiMatLoading || !aiMatPrompt.trim()}
                      onClick={handleAiMaterialGenerate}
                      className="px-2.5 py-1 rounded bg-[#eb7a26] hover:bg-[#d96b1a] disabled:opacity-40 text-white text-xs font-medium"
                    >
                      {aiMatLoading ? '...' : 'Gen'}
                    </button>
                  </div>
                  {aiMatError && <div className="text-[11px] text-red-400">{aiMatError}</div>}
                </div>
              </div>
            ) : (
              <div className="text-gray-500 text-center py-6">Select a Mesh object to edit materials.</div>
            )
          )}

          {/* 4. MODIFIERS SYSTEM */}
          {store.activeRightTab === 'modifiers' && (
            activeObj?.type === 'mesh' ? (
              <div className="space-y-3">
                <div className="flex gap-1.5">
                  <select
                    value={addModType}
                    onChange={(e) => setAddModType(e.target.value as ModifierType)}
                    className="flex-1 bg-[#141518] border border-[#323642] rounded px-2 py-1.5 text-xs text-white"
                  >
                    {MODIFIER_LIST.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => store.addModifier(activeObj.id, addModType)}
                    className="px-2.5 py-1.5 rounded bg-[#eb7a26] hover:bg-[#d96b1a] text-white font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                {(activeObj.modifiers || []).length === 0 ? (
                  <div className="text-gray-500 text-center py-4">No modifiers added yet.</div>
                ) : (
                  <div className="space-y-2">
                    {(activeObj.modifiers || []).map((mod) => (
                      <div
                        key={mod.id}
                        className="bg-[#141518] border border-[#2e323e] rounded p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 font-semibold text-white">
                            <input
                              type="checkbox"
                              checked={mod.enabled}
                              onChange={(e) =>
                                store.updateModifier(activeObj.id, mod.id, { enabled: e.target.checked })
                              }
                            />
                            <span>{mod.name}</span>
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => store.applyModifierToMesh(activeObj.id, mod.id)}
                              className="px-1.5 py-0.5 rounded bg-[#262933] hover:bg-[#323644] text-[10px] text-amber-300"
                              title="Bake modifier permanently"
                            >
                              Apply
                            </button>
                            <button
                              onClick={() => store.removeModifier(activeObj.id, mod.id)}
                              className="p-1 text-gray-400 hover:text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {mod.type === 'subdivision' && (
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-400">
                              <span>Levels</span>
                              <span className="font-mono-num">{mod.levels ?? 1}</span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={3}
                              step={1}
                              value={mod.levels ?? 1}
                              onChange={(e) =>
                                store.updateModifier(activeObj.id, mod.id, {
                                  levels: parseInt(e.target.value, 10),
                                })
                              }
                              className="w-full"
                            />
                          </div>
                        )}

                        {mod.type === 'mirror' && (
                          <div className="grid grid-cols-3 gap-1">
                            {(['X', 'Y', 'Z'] as const).map((ax) => {
                              const k = `axis${ax}` as 'axisX' | 'axisY' | 'axisZ';
                              const active = Boolean(mod[k]);
                              return (
                                <button
                                  key={ax}
                                  onClick={() => store.updateModifier(activeObj.id, mod.id, { [k]: !active })}
                                  className={`py-1 rounded font-mono-num border ${
                                    active
                                      ? 'bg-[#eb7a26] border-[#eb7a26] text-white'
                                      : 'bg-[#262933] border-[#343846] text-gray-400'
                                  }`}
                                >
                                  Axis {ax}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {mod.type === 'array' && (
                          <div className="space-y-1.5">
                            <div className="flex justify-between text-[11px] text-gray-400">
                              <span>Count</span>
                              <span className="font-mono-num">{mod.count ?? 3}</span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={12}
                              step={1}
                              value={mod.count ?? 3}
                              onChange={(e) =>
                                store.updateModifier(activeObj.id, mod.id, {
                                  count: parseInt(e.target.value, 10),
                                })
                              }
                              className="w-full"
                            />
                            <div className="grid grid-cols-3 gap-1">
                              {(['offsetX', 'offsetY', 'offsetZ'] as const).map((k, idx) => (
                                <input
                                  key={k}
                                  type="number"
                                  step={0.2}
                                  value={(mod[k] ?? 0) as number}
                                  aria-label={`Offset ${idx}`}
                                  onChange={(e) =>
                                    store.updateModifier(activeObj.id, mod.id, {
                                      [k]: parseFloat(e.target.value) || 0,
                                    })
                                  }
                                  className="bg-[#1e2027] border border-[#323642] rounded px-1.5 py-1 text-[11px] font-mono-num text-white"
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {mod.type === 'bevel' && (
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-400">
                              <span>Amount</span>
                              <span className="font-mono-num">{(mod.bevelAmount ?? 0.12).toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={0.02}
                              max={0.35}
                              step={0.01}
                              value={mod.bevelAmount ?? 0.12}
                              onChange={(e) =>
                                store.updateModifier(activeObj.id, mod.id, {
                                  bevelAmount: parseFloat(e.target.value),
                                })
                              }
                              className="w-full"
                            />
                          </div>
                        )}

                        {mod.type === 'solidify' && (
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-400">
                              <span>Thickness</span>
                              <span className="font-mono-num">{(mod.thickness ?? 0.12).toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={0.02}
                              max={0.5}
                              step={0.02}
                              value={mod.thickness ?? 0.12}
                              onChange={(e) =>
                                store.updateModifier(activeObj.id, mod.id, {
                                  thickness: parseFloat(e.target.value),
                                })
                              }
                              className="w-full"
                            />
                          </div>
                        )}

                        {mod.type === 'decimate' && (
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-400">
                              <span>Detail Ratio</span>
                              <span className="font-mono-num">{(mod.ratio ?? 0.5).toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={0.1}
                              max={0.95}
                              step={0.05}
                              value={mod.ratio ?? 0.5}
                              onChange={(e) =>
                                store.updateModifier(activeObj.id, mod.id, {
                                  ratio: parseFloat(e.target.value),
                                })
                              }
                              className="w-full"
                            />
                          </div>
                        )}

                        {mod.type === 'smooth' && (
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-400">
                              <span>Iterations</span>
                              <span className="font-mono-num">{mod.iterations ?? 2}</span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={8}
                              step={1}
                              value={mod.iterations ?? 2}
                              onChange={(e) =>
                                store.updateModifier(activeObj.id, mod.id, {
                                  iterations: parseInt(e.target.value, 10),
                                })
                              }
                              className="w-full"
                            />
                          </div>
                        )}

                        {mod.type === 'wireframe' && (
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-400">
                              <span>Strut Thickness</span>
                              <span className="font-mono-num">{(mod.wireThickness ?? 0.035).toFixed(3)}</span>
                            </div>
                            <input
                              type="range"
                              min={0.01}
                              max={0.12}
                              step={0.005}
                              value={mod.wireThickness ?? 0.035}
                              onChange={(e) =>
                                store.updateModifier(activeObj.id, mod.id, {
                                  wireThickness: parseFloat(e.target.value),
                                })
                              }
                              className="w-full"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-gray-500 text-center py-6">Select a Mesh object to stack modifiers.</div>
            )
          )}

          {/* 5. LIGHTING & ENVIRONMENT */}
          {store.activeRightTab === 'lighting' && (
            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Environment Preset</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['studio', 'sunset', 'night', 'daylight', 'void'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => store.setEnvironmentPreset(p)}
                      className={`py-1.5 rounded capitalize border text-[11px] ${
                        store.environment.preset === p
                          ? 'bg-[#eb7a26] border-[#eb7a26] text-white'
                          : 'bg-[#262933] border-[#343846] text-gray-300'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-[#2e323e] pt-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-gray-300">Background Color</span>
                  <input
                    type="color"
                    value={store.environment.bgColor}
                    onChange={(e) => store.updateEnvironment({ bgColor: e.target.value })}
                    className="w-10 h-6 bg-transparent border-0 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-gray-300">
                    <span>HDR Reflections</span>
                    <span className="font-mono-num">{store.environment.envIntensity.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={store.environment.envIntensity}
                    onChange={(e) => store.updateEnvironment({ envIntensity: parseFloat(e.target.value) })}
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-gray-300">
                    <span>Exposure</span>
                    <span className="font-mono-num">{store.environment.exposure.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.05}
                    value={store.environment.exposure}
                    onChange={(e) => store.updateEnvironment({ exposure: parseFloat(e.target.value) })}
                    className="w-full"
                  />
                </div>
                <label className="flex items-center justify-between text-gray-300">
                  <span>Real-Time Shadows</span>
                  <input
                    type="checkbox"
                    checked={store.environment.shadowsEnabled}
                    onChange={(e) => store.updateEnvironment({ shadowsEnabled: e.target.checked })}
                  />
                </label>
              </div>

              <div className="border-t border-[#2e323e] pt-2.5">
                <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Add Light Source</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['directional', 'point', 'spot', 'ambient'] as const).map((lt) => (
                    <button
                      key={lt}
                      onClick={() => store.addLight(lt)}
                      className="py-1.5 rounded bg-[#262933] hover:bg-[#323644] border border-[#343846] capitalize text-gray-200"
                    >
                      + {lt}
                    </button>
                  ))}
                </div>
              </div>

              {activeObj?.lightData && (
                <div className="border-t border-[#2e323e] pt-2.5 space-y-2">
                  <div className="text-[11px] font-semibold text-amber-300">
                    Selected Light ({activeObj.lightData.lightType})
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-300">Light Color</span>
                    <input
                      type="color"
                      value={activeObj.lightData.color}
                      onChange={(e) => store.updateLightData(activeObj.id, { color: e.target.value })}
                      className="w-10 h-6 bg-transparent border-0 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-gray-300">
                      <span>Intensity</span>
                      <span className="font-mono-num">{activeObj.lightData.intensity.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={0.1}
                      value={activeObj.lightData.intensity}
                      onChange={(e) =>
                        store.updateLightData(activeObj.id, { intensity: parseFloat(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                  <label className="flex items-center justify-between text-gray-300">
                    <span>Cast Shadows</span>
                    <input
                      type="checkbox"
                      checked={activeObj.lightData.castShadow}
                      onChange={(e) =>
                        store.updateLightData(activeObj.id, { castShadow: e.target.checked })
                      }
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* 6. CAMERA SETTINGS */}
          {store.activeRightTab === 'camera' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-gray-400">Active Viewport Camera</span>
                <button
                  onClick={() => store.addCamera()}
                  className="px-2 py-1 rounded bg-[#262933] hover:bg-[#323644] text-[11px] text-amber-300 border border-[#343846]"
                >
                  + Camera
                </button>
              </div>

              <div className="space-y-1">
                <button
                  onClick={() => store.setActiveCamera(null)}
                  className={`w-full text-left px-2.5 py-1.5 rounded border text-xs ${
                    store.activeCameraId === null
                      ? 'bg-[#eb7a26]/20 border-[#eb7a26] text-white'
                      : 'bg-[#262933] border-[#343846] text-gray-300'
                  }`}
                >
                  Free Orbit Camera
                </button>
                {store.objects
                  .filter((o) => o.type === 'camera')
                  .map((cam) => (
                    <button
                      key={cam.id}
                      onClick={() => {
                        store.setActiveCamera(cam.id);
                        store.selectObject(cam.id);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded border text-xs ${
                        store.activeCameraId === cam.id
                          ? 'bg-[#eb7a26]/20 border-[#eb7a26] text-white'
                          : 'bg-[#262933] border-[#343846] text-gray-300'
                      }`}
                    >
                      {cam.name}
                    </button>
                  ))}
              </div>

              <div className="border-t border-[#2e323e] pt-2.5">
                <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Projection</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['perspective', 'orthographic'] as const).map((proj) => (
                    <button
                      key={proj}
                      onClick={() => store.setViewProjection(proj)}
                      className={`py-1.5 rounded capitalize border text-xs ${
                        store.viewProjection === proj
                          ? 'bg-[#eb7a26] border-[#eb7a26] text-white'
                          : 'bg-[#262933] border-[#343846] text-gray-300'
                      }`}
                    >
                      {proj}
                    </button>
                  ))}
                </div>
              </div>

              {activeObj?.cameraData && (
                <div className="border-t border-[#2e323e] pt-2.5 space-y-2">
                  <div className="text-[11px] font-semibold text-amber-300">Camera Lens & DOF</div>
                  <div>
                    <div className="flex justify-between text-[11px] text-gray-300">
                      <span>Field of View (FOV)</span>
                      <span className="font-mono-num">{activeObj.cameraData.fov}°</span>
                    </div>
                    <input
                      type="range"
                      min={18}
                      max={100}
                      step={1}
                      value={activeObj.cameraData.fov}
                      onChange={(e) =>
                        store.updateCameraData(activeObj.id, { fov: parseInt(e.target.value, 10) })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-gray-300">
                      <span>Depth of Field Render Blur</span>
                      <span className="font-mono-num">{store.renderSettings.dofBlur}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={1}
                      value={store.renderSettings.dofBlur}
                      onChange={(e) =>
                        store.updateRenderSettings({ dofBlur: parseInt(e.target.value, 10) })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 7. RIGGING & BONE POSE */}
          {store.activeRightTab === 'rigging' && (
            <div className="space-y-3">
              <button
                onClick={() => store.addBipedRig()}
                className="w-full py-2 rounded bg-[#eb7a26] hover:bg-[#d96b1a] text-white font-semibold"
              >
                + Add Biped Armature Rig
              </button>

              {activeObj?.type === 'rig' && activeObj.bones ? (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold text-gray-400">Armature Bones</div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {activeObj.bones.map((b) => (
                      <button
                        key={b.id}
                        onClick={() => store.selectBone(b.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded border text-xs ${
                          store.selectedBoneId === b.id
                            ? 'bg-[#eb7a26]/20 border-[#eb7a26] text-white'
                            : 'bg-[#262933] border-[#343846] text-gray-300'
                        }`}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const bone = activeObj.bones.find((b) => b.id === store.selectedBoneId) || activeObj.bones[0];
                    if (!bone) return null;
                    return (
                      <div className="border-t border-[#2e323e] pt-2 space-y-2">
                        <div className="text-[11px] font-semibold text-amber-300">
                          Pose: {bone.name}
                        </div>
                        {(['X', 'Y', 'Z'] as const).map((ax, idx) => {
                          const deg = Math.round(THREE.MathUtils.radToDeg(bone.rotation[idx]));
                          return (
                            <div key={ax}>
                              <div className="flex justify-between text-[11px] text-gray-300">
                                <span>Rotate {ax}</span>
                                <span className="font-mono-num">{deg}°</span>
                              </div>
                              <input
                                type="range"
                                min={-120}
                                max={120}
                                step={2}
                                value={deg}
                                onChange={(e) => {
                                  const next = [...bone.rotation] as [number, number, number];
                                  next[idx] = THREE.MathUtils.degToRad(parseFloat(e.target.value));
                                  store.updateBoneRotation(activeObj.id, bone.id, next);
                                }}
                                className="w-full"
                              />
                            </div>
                          );
                        })}
                        <button
                          onClick={() => store.insertKeyframe(activeObj.id)}
                          className="w-full py-1.5 rounded bg-[#262933] hover:bg-[#323644] border border-[#eb7a26]/60 text-amber-300"
                        >
                          Keyframe Bone Pose (Frame {store.currentFrame})
                        </button>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="text-gray-400 text-xs">
                  Create or select a Biped Armature Rig to pose joints and record skeletal keyframes.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
