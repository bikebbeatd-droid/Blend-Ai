import React, { useState } from 'react';
import * as THREE from 'three';
import {
  Bot,
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Focus,
  Layers,
  Maximize2,
  Monitor,
  MousePointer2,
  Move,
  Paintbrush,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { Viewport3D, viewportBridge } from './Viewport3D';
import { saveProjectToIndexedDB } from '../utils/projectStorage';
import { exportSceneAsGLB, exportSceneAsOBJ, exportSceneAsSTL, triggerDownload } from '../engine/importExport';
import type { MaterialPreset, ModifierType, SculptBrushType } from '../types/studio';

const MOBILE_MATERIAL_PRESETS: Array<{ id: MaterialPreset; label: string; color: string }> = [
  { id: 'wood', label: 'Wood', color: '#b87d4b' },
  { id: 'metal', label: 'Metal', color: '#9aa4b2' },
  { id: 'glass', label: 'Glass', color: '#bce8f7' },
  { id: 'plastic', label: 'Plastic', color: '#eb7a26' },
  { id: 'stone', label: 'Stone', color: '#7c8088' },
  { id: 'concrete', label: 'Concrete', color: '#8e9296' },
  { id: 'fabric', label: 'Fabric', color: '#4f6d8c' },
  { id: 'gold', label: 'Gold', color: '#ffd15c' },
  { id: 'chrome', label: 'Chrome', color: '#f1f5f9' },
];

const SCULPT_BRUSHES: SculptBrushType[] = [
  'draw',
  'smooth',
  'grab',
  'inflate',
  'flatten',
  'crease',
  'pinch',
  'clay',
];

export const MobileStudioUI: React.FC = () => {
  const store = useStudioStore();
  const [toolbarOpen, setToolbarOpen] = useState(true);
  const [toolbarRightSide, setToolbarRightSide] = useState(false);
  const [inspectSubTab, setInspectSubTab] = useState<'scene' | 'transform' | 'material' | 'modifiers' | 'light'>('scene');

  const activeObj = store.objects.find((o) => o.id === store.activeObjectId) || null;
  const sheet = store.mobileSheetTab;

  const toggleSheet = (tab: NonNullable<typeof sheet>) => {
    store.setMobileSheetTab(sheet === tab ? null : tab);
  };

  const handleSave = async () => {
    try {
      const thumb =
        viewportBridge.captureRender?.({ width: 320, height: 200, format: 'jpeg', quality: 0.75 }) || undefined;
      const rec = store.exportProjectRecord(thumb);
      await saveProjectToIndexedDB(rec);
      store.markSaved();
      store.setStatusToast('Saved project locally');
    } catch (err) {
      store.setStatusToast(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleQuickPng = () => {
    const url = viewportBridge.captureRender?.({
      width: 1280,
      height: 720,
      format: 'png',
      quality: 1,
    });
    if (url) {
      fetch(url)
        .then((r) => r.blob())
        .then((b) => triggerDownload(b, `${store.projectName.replace(/\s+/g, '_')}.png`));
      store.setStatusToast('Exported PNG render');
    }
  };

  const nudgeObject = (axis: 0 | 1 | 2, delta: number) => {
    if (!activeObj) return;
    if (store.interactionMode === 'edit') {
      const d: [number, number, number] = [0, 0, 0];
      d[axis] = delta;
      store.editTransformSelection(d);
      return;
    }
    const p = [...activeObj.transform.position] as [number, number, number];
    const r = [...activeObj.transform.rotation] as [number, number, number];
    const sc = [...activeObj.transform.scale] as [number, number, number];

    if (store.activeTool === 'rotate') {
      r[axis] += delta * 0.35;
      store.updateObjectTransform(activeObj.id, { rotation: r }, true);
    } else if (store.activeTool === 'scale') {
      sc[axis] = Math.max(0.05, sc[axis] + delta);
      store.updateObjectTransform(activeObj.id, { scale: sc }, true);
    } else {
      p[axis] += delta;
      store.updateObjectTransform(activeObj.id, { position: p }, true);
    }
  };

  return (
    <div className="relative w-full h-full flex flex-col bg-[#141518] overflow-hidden">
      {/* Compact Mobile Top App Bar (48px) */}
      <header className="h-12 pt-safe bg-[#1b1d23] border-b border-[#2e323e] px-2 flex items-center justify-between gap-1.5 shrink-0 z-30">
        <div className="flex items-center gap-1 min-w-0">
          <button
            onClick={() => store.setActiveModal('projects')}
            className="min-h-[40px] px-2 flex items-center gap-1.5 rounded-lg text-xs font-semibold text-white truncate max-w-[130px] active:bg-[#2a2d37]"
          >
            <Box className="w-4 h-4 text-[#eb7a26] shrink-0" />
            <span className="truncate">{store.projectName}</span>
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center bg-[#141518] border border-[#2e323e] rounded-lg p-0.5 shrink-0">
          {(['object', 'edit', 'sculpt'] as const).map((m) => (
            <button
              key={m}
              onClick={() => store.setInteractionMode(m)}
              className={`min-h-[32px] px-2 rounded-md text-[11px] font-medium capitalize transition-colors ${
                store.interactionMode === m ? 'bg-[#eb7a26] text-white' : 'text-gray-400'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Undo / Redo / Desktop Switch */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => store.undo()}
            disabled={store.past.length === 0}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-gray-300 disabled:opacity-35 active:bg-[#2a2d37]"
            aria-label="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => store.redo()}
            disabled={store.future.length === 0}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-gray-300 disabled:opacity-35 active:bg-[#2a2d37]"
            aria-label="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          {store.forceMobilePreview && (
            <button
              onClick={() => store.setForceMobilePreview(false)}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-amber-300 active:bg-[#2a2d37]"
              title="Back to Desktop UI"
            >
              <Monitor className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Full-Screen Touch 3D Viewport */}
      <div className="relative flex-1 min-h-0">
        <Viewport3D />

        {/* Movable & Collapsible Floating Touch Toolbar */}
        <div
          className={`absolute top-12 ${toolbarRightSide ? 'right-2' : 'left-2'} z-20 flex flex-col gap-1 bg-[#1b1d23]/90 border border-[#323642] rounded-xl p-1 shadow-lg`}
        >
          <div className="flex items-center justify-between gap-1">
            <button
              onClick={() => setToolbarOpen(!toolbarOpen)}
              className="min-w-[44px] min-h-[36px] flex items-center justify-center rounded-lg text-gray-300 active:bg-[#2e323e]"
              title={toolbarOpen ? 'Collapse Tools' : 'Expand Tools'}
            >
              {toolbarOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
          {toolbarOpen && (
            <>
              {(
                [
                  { id: 'select', icon: MousePointer2, label: 'Select' },
                  { id: 'move', icon: Move, label: 'Move' },
                  { id: 'rotate', icon: RotateCw, label: 'Rotate' },
                  { id: 'scale', icon: Maximize2, label: 'Scale' },
                  { id: 'sculpt', icon: Paintbrush, label: 'Sculpt' },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = store.activeTool === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => store.setActiveTool(t.id)}
                    aria-label={t.label}
                    className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-colors ${
                      active ? 'bg-[#eb7a26] text-white' : 'text-gray-300 active:bg-[#2e323e]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}
              <button
                onClick={() => viewportBridge.focusSelected?.()}
                aria-label="Focus Selected"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-300 active:bg-[#2e323e]"
              >
                <Focus className="w-4 h-4" />
              </button>
              <button
                onClick={() => setToolbarRightSide(!toolbarRightSide)}
                className="min-w-[44px] min-h-[32px] text-[10px] font-mono-num text-gray-400 rounded-lg active:bg-[#2e323e]"
              >
                {toolbarRightSide ? '← L' : 'R →'}
              </button>
            </>
          )}
        </div>

        {/* Touch Hint / Active Transform Nudge Pill (only when Move/Rotate/Scale or Edit Mode active) */}
        {activeObj && (store.interactionMode === 'edit' || ['move', 'rotate', 'scale'].includes(store.activeTool)) && (
          <div className="absolute bottom-2 left-2 right-2 z-20 flex items-center justify-center pointer-events-none">
            <div className="pointer-events-auto flex items-center gap-1 bg-[#1b1d23]/95 border border-[#323642] rounded-xl px-2 py-1.5 shadow-xl overflow-x-auto max-w-full">
              {store.interactionMode === 'edit' && (
                <>
                  <button
                    onClick={() => store.editExtrude(0.35)}
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#eb7a26] text-white text-xs font-semibold shrink-0"
                  >
                    Extrude
                  </button>
                  <button
                    onClick={() => store.editBevel(0.14)}
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#262933] text-gray-200 text-xs shrink-0"
                  >
                    Bevel
                  </button>
                </>
              )}
              {(['X', 'Y', 'Z'] as const).map((ax, i) => (
                <div key={ax} className="flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={() => nudgeObject(i as 0 | 1 | 2, -0.25)}
                    className="min-w-[38px] min-h-[38px] rounded-lg bg-[#262933] text-xs font-mono-num text-gray-200 active:bg-[#323644]"
                  >
                    -{ax}
                  </button>
                  <button
                    onClick={() => nudgeObject(i as 0 | 1 | 2, 0.25)}
                    className="min-w-[38px] min-h-[38px] rounded-lg bg-[#262933] text-xs font-mono-num text-gray-200 active:bg-[#323644]"
                  >
                    +{ax}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Slide-Up Bottom Sheet Drawer */}
        {sheet && (
          <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/55">
            <div
              className="flex-1"
              onClick={() => store.setMobileSheetTab(null)}
            />
            <div className="bg-[#1b1d23] border-t border-[#323642] rounded-t-2xl max-h-[68vh] flex flex-col shadow-2xl">
              {/* Sheet Drag Handle & Header */}
              <div className="px-4 pt-2 pb-2.5 border-b border-[#2e323e] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-1 bg-[#4b5060] rounded-full" />
                  <span className="text-sm font-semibold text-white capitalize">{sheet}</span>
                </div>
                <button
                  onClick={() => store.setMobileSheetTab(null)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Sheet Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
                {/* ADD SHEET */}
                {sheet === 'add' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-gray-400 mb-2">3D Primitives & Meshes</div>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            ['cube', 'Cube'],
                            ['sphere', 'Sphere'],
                            ['cylinder', 'Cylinder'],
                            ['cone', 'Cone'],
                            ['torus', 'Torus'],
                            ['plane', 'Plane'],
                            ['vase', 'Vase'],
                            ['gear', 'Gear'],
                            ['arch', 'Arch'],
                          ] as const
                        ).map(([p, label]) => (
                          <button
                            key={p}
                            onClick={() => {
                              store.addPrimitive(p);
                              store.setMobileSheetTab(null);
                            }}
                            className="min-h-[48px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100 font-medium active:bg-[#eb7a26]"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-gray-400 mb-2">Lights, Cameras & Rigs</div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => {
                            store.addLight('directional');
                            store.setMobileSheetTab(null);
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          + Sun Light
                        </button>
                        <button
                          onClick={() => {
                            store.addLight('point');
                            store.setMobileSheetTab(null);
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          + Point Light
                        </button>
                        <button
                          onClick={() => {
                            store.addCamera();
                            store.setMobileSheetTab(null);
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          + Scene Camera
                        </button>
                        <button
                          onClick={() => {
                            store.addBipedRig();
                            store.setMobileSheetTab(null);
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          + Character Rig
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* TOOLS & SCULPT SHEET */}
                {sheet === 'tools' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-gray-400 mb-2">Edit Mode Geometry</div>
                      <div className="grid grid-cols-3 gap-2">
                        {(['vertex', 'edge', 'face'] as const).map((sub) => (
                          <button
                            key={sub}
                            onClick={() => {
                              store.setInteractionMode('edit');
                              store.setEditSubMode(sub);
                            }}
                            className={`min-h-[44px] rounded-xl capitalize border font-medium ${
                              store.interactionMode === 'edit' && store.editSubMode === sub
                                ? 'bg-[#eb7a26] border-[#eb7a26] text-white'
                                : 'bg-[#262933] border-[#343846] text-gray-200'
                            }`}
                          >
                            {sub}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        <button
                          onClick={() => {
                            store.setInteractionMode('edit');
                            store.editExtrude(0.35);
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          Extrude
                        </button>
                        <button
                          onClick={() => {
                            store.setInteractionMode('edit');
                            store.editInset(0.25);
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          Inset
                        </button>
                        <button
                          onClick={() => {
                            store.setInteractionMode('edit');
                            store.editBevel(0.14);
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          Bevel
                        </button>
                        <button
                          onClick={() => {
                            store.setInteractionMode('edit');
                            store.editSubdivide();
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          Subdivide
                        </button>
                        <button
                          onClick={() => {
                            store.setInteractionMode('edit');
                            store.editLoopCut('y');
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          Loop Cut
                        </button>
                        <button
                          onClick={() => {
                            store.setInteractionMode('edit');
                            store.editMergeVertices();
                          }}
                          className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100"
                        >
                          Merge Verts
                        </button>
                      </div>
                    </div>

                    <div className="border-t border-[#2e323e] pt-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-gray-400">Sculpt Brushes</span>
                        <button
                          onClick={() => store.subdivideForSculpt()}
                          className="min-h-[36px] px-3 rounded-lg bg-[#262933] text-amber-300 border border-[#343846]"
                        >
                          Subdivide Mesh
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {SCULPT_BRUSHES.map((b) => (
                          <button
                            key={b}
                            onClick={() => {
                              store.setInteractionMode('sculpt');
                              store.updateSculptSettings({ brush: b });
                            }}
                            className={`min-h-[44px] rounded-xl capitalize border text-xs ${
                              store.interactionMode === 'sculpt' && store.sculptSettings.brush === b
                                ? 'bg-[#eb7a26] border-[#eb7a26] text-white'
                                : 'bg-[#262933] border-[#343846] text-gray-200'
                            }`}
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-3 mt-3">
                        <div>
                          <div className="flex justify-between text-gray-300 mb-1">
                            <span>Size</span>
                            <span className="font-mono-num">{store.sculptSettings.radius.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={1.5}
                            step={0.05}
                            value={store.sculptSettings.radius}
                            onChange={(e) =>
                              store.updateSculptSettings({ radius: parseFloat(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-gray-300 mb-1">
                            <span>Strength</span>
                            <span className="font-mono-num">{store.sculptSettings.strength.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={1.0}
                            step={0.05}
                            value={store.sculptSettings.strength}
                            onChange={(e) =>
                              store.updateSculptSettings({ strength: parseFloat(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* INSPECT SHEET */}
                {sheet === 'inspect' && (
                  <div className="space-y-3">
                    <div className="flex gap-1 bg-[#141518] p-1 rounded-xl border border-[#2e323e] overflow-x-auto">
                      {(
                        [
                          ['scene', 'Scene'],
                          ['transform', 'Transform'],
                          ['material', 'Material'],
                          ['modifiers', 'Modifiers'],
                          ['light', 'Environment'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          onClick={() => setInspectSubTab(id)}
                          className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap ${
                            inspectSubTab === id ? 'bg-[#eb7a26] text-white' : 'text-gray-400'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {inspectSubTab === 'scene' && (
                      <div className="space-y-1.5">
                        {store.objects.map((o) => {
                          const sel = store.selectedObjectIds.includes(o.id);
                          return (
                            <div
                              key={o.id}
                              onClick={() => store.selectObject(o.id)}
                              className={`min-h-[46px] px-3 rounded-xl flex items-center justify-between border ${
                                sel
                                  ? 'bg-[#eb7a26]/20 border-[#eb7a26] text-white'
                                  : 'bg-[#252832] border-[#323642] text-gray-200'
                              }`}
                            >
                              <span className="truncate font-medium">{o.name}</span>
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    store.toggleObjectVisibility(o.id);
                                  }}
                                  className="min-w-[40px] min-h-[40px] flex items-center justify-center"
                                >
                                  {o.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-gray-500" />}
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    store.selectObject(o.id);
                                    store.deleteSelected();
                                  }}
                                  className="min-w-[40px] min-h-[40px] flex items-center justify-center text-red-400"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {inspectSubTab === 'transform' && activeObj && (
                      <div className="space-y-3">
                        {(['position', 'rotation', 'scale'] as const).map((prop) => {
                          const isRot = prop === 'rotation';
                          const vals = activeObj.transform[prop];
                          return (
                            <div key={prop} className="space-y-1">
                              <div className="capitalize text-gray-400 font-semibold">{prop}</div>
                              <div className="grid grid-cols-3 gap-2">
                                {(['X', 'Y', 'Z'] as const).map((ax, idx) => (
                                  <div
                                    key={ax}
                                    className="bg-[#141518] border border-[#323642] rounded-xl px-2.5 py-2 flex items-center gap-1.5"
                                  >
                                    <span className="text-gray-400 font-mono-num">{ax}</span>
                                    <input
                                      type="number"
                                      step={isRot ? 5 : 0.1}
                                      value={
                                        isRot
                                          ? Number(THREE.MathUtils.radToDeg(vals[idx]).toFixed(1))
                                          : Number(vals[idx].toFixed(2))
                                      }
                                      onChange={(e) => {
                                        const num = parseFloat(e.target.value) || 0;
                                        const next = [...vals] as [number, number, number];
                                        next[idx] = isRot ? THREE.MathUtils.degToRad(num) : num;
                                        store.updateObjectTransform(activeObj.id, { [prop]: next });
                                      }}
                                      className="w-full bg-transparent text-white font-mono-num outline-none"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {inspectSubTab === 'material' && activeObj?.material && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-2">
                          {MOBILE_MATERIAL_PRESETS.map((p) => (
                            <button
                              key={p.id}
                              onClick={() => store.applyMaterialPreset(activeObj.id, p.id)}
                              className="min-h-[44px] px-2 rounded-xl bg-[#262933] border border-[#343846] flex items-center gap-2 text-gray-200"
                            >
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: p.color }}
                              />
                              <span>{p.label}</span>
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-gray-200">Base Color</span>
                          <input
                            type="color"
                            value={activeObj.material.color}
                            onChange={(e) =>
                              store.updateObjectMaterial(activeObj.id, { color: e.target.value })
                            }
                            className="w-14 h-9 bg-transparent border-0"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-gray-300">
                            <span>Metallic</span>
                            <span className="font-mono-num">{activeObj.material.metalness.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={activeObj.material.metalness}
                            onChange={(e) =>
                              store.updateObjectMaterial(activeObj.id, {
                                metalness: parseFloat(e.target.value),
                              })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-gray-300">
                            <span>Roughness</span>
                            <span className="font-mono-num">{activeObj.material.roughness.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={activeObj.material.roughness}
                            onChange={(e) =>
                              store.updateObjectMaterial(activeObj.id, {
                                roughness: parseFloat(e.target.value),
                              })
                            }
                            className="w-full"
                          />
                        </div>
                      </div>
                    )}

                    {inspectSubTab === 'modifiers' && activeObj?.type === 'mesh' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              'subdivision',
                              'mirror',
                              'array',
                              'bevel',
                              'solidify',
                              'decimate',
                              'smooth',
                              'wireframe',
                            ] as ModifierType[]
                          ).map((m) => (
                            <button
                              key={m}
                              onClick={() => store.addModifier(activeObj.id, m)}
                              className="min-h-[44px] rounded-xl bg-[#262933] border border-[#343846] capitalize text-gray-100"
                            >
                              + {m}
                            </button>
                          ))}
                        </div>
                        {(activeObj.modifiers || []).map((mod) => (
                          <div
                            key={mod.id}
                            className="bg-[#141518] border border-[#2e323e] rounded-xl p-3 flex items-center justify-between"
                          >
                            <span className="font-medium text-white">{mod.name}</span>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => store.applyModifierToMesh(activeObj.id, mod.id)}
                                className="min-h-[36px] px-3 rounded-lg bg-[#eb7a26] text-white"
                              >
                                Apply
                              </button>
                              <button
                                onClick={() => store.removeModifier(activeObj.id, mod.id)}
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-red-400"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {inspectSubTab === 'light' && (
                      <div className="grid grid-cols-2 gap-2">
                        {(['studio', 'sunset', 'night', 'daylight', 'void'] as const).map((env) => (
                          <button
                            key={env}
                            onClick={() => store.setEnvironmentPreset(env)}
                            className={`min-h-[46px] rounded-xl capitalize border ${
                              store.environment.preset === env
                                ? 'bg-[#eb7a26] border-[#eb7a26] text-white'
                                : 'bg-[#262933] border-[#343846] text-gray-200'
                            }`}
                          >
                            {env}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* AI SHEET */}
                {sheet === 'ai' && (
                  <div className="space-y-3">
                    <button
                      onClick={() => {
                        store.setMobileSheetTab(null);
                        store.setActiveModal('ai_studio');
                      }}
                      className="w-full min-h-[52px] rounded-xl bg-[#eb7a26] text-white font-semibold flex items-center justify-center gap-2 text-sm"
                    >
                      <Sparkles className="w-5 h-5" />
                      <span>Open AI 3D Generator</span>
                    </button>
                    <button
                      onClick={() => {
                        store.setMobileSheetTab(null);
                        store.setAiAssistantOpen(true);
                      }}
                      className="w-full min-h-[52px] rounded-xl bg-[#262933] border border-[#343846] text-blue-300 font-semibold flex items-center justify-center gap-2 text-sm"
                    >
                      <Bot className="w-5 h-5" />
                      <span>Open AI Modeling Assistant</span>
                    </button>
                  </div>
                )}

                {/* TIMELINE & PROJECTS / EXPORT SHEET */}
                {sheet === 'timeline' && (
                  <div className="space-y-4">
                    <div className="bg-[#141518] border border-[#2e323e] rounded-xl p-3 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">Animation Timeline</span>
                        <span className="font-mono-num text-amber-300">
                          Frame {store.currentFrame} / {store.endFrame}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={store.startFrame}
                        max={store.endFrame}
                        value={store.currentFrame}
                        onChange={(e) => store.setCurrentFrame(parseInt(e.target.value, 10))}
                        className="w-full"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          onClick={() => store.setIsPlaying(!store.isPlaying)}
                          className="min-h-[44px] rounded-xl bg-[#eb7a26] text-white font-semibold flex items-center justify-center gap-1"
                        >
                          {store.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                          <span>{store.isPlaying ? 'Pause' : 'Play'}</span>
                        </button>
                        <button
                          onClick={() => {
                            store.setIsPlaying(false);
                            store.setCurrentFrame(store.startFrame);
                          }}
                          className="min-h-[44px] rounded-xl bg-[#262933] text-gray-200 flex items-center justify-center gap-1"
                        >
                          <Square className="w-4 h-4" />
                          <span>Stop</span>
                        </button>
                        <button
                          onClick={() => store.insertKeyframe()}
                          className="min-h-[44px] rounded-xl bg-[#262933] border border-[#eb7a26]/60 text-amber-300"
                        >
                          + Keyframe
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={handleSave}
                        className="min-h-[48px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100 flex items-center justify-center gap-2"
                      >
                        <Save className="w-4 h-4 text-amber-400" />
                        <span>Save Project</span>
                      </button>
                      <button
                        onClick={() => {
                          store.setMobileSheetTab(null);
                          store.setActiveModal('projects');
                        }}
                        className="min-h-[48px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100 flex items-center justify-center gap-2"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>Projects</span>
                      </button>
                      <button
                        onClick={handleQuickPng}
                        className="min-h-[48px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100 flex items-center justify-center gap-2"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Render PNG</span>
                      </button>
                      <button
                        onClick={() => exportSceneAsGLB(store.objects, `${store.projectName}.glb`)}
                        className="min-h-[48px] rounded-xl bg-[#262933] border border-[#343846] text-gray-100 flex items-center justify-center gap-2"
                      >
                        <Download className="w-4 h-4" />
                        <span>Export GLB</span>
                      </button>
                      <button
                        onClick={() => exportSceneAsOBJ(store.objects, `${store.projectName}.obj`)}
                        className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-200"
                      >
                        Export OBJ
                      </button>
                      <button
                        onClick={() => exportSceneAsSTL(store.objects, `${store.projectName}.stl`)}
                        className="min-h-[46px] rounded-xl bg-[#262933] border border-[#343846] text-gray-200"
                      >
                        Export STL
                      </button>
                      <button
                        onClick={() => {
                          store.setMobileSheetTab(null);
                          store.setActiveModal('import_export');
                        }}
                        className="col-span-2 min-h-[48px] rounded-xl bg-[#262933] border border-[#343846] text-amber-300 font-medium"
                      >
                        Import 3D Model (GLB / GLTF / OBJ / STL / FBX)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Ergonomic Thumb-Zone Mobile Bottom Tab Bar */}
      <nav className="h-16 pb-safe bg-[#1b1d23] border-t border-[#2e323e] grid grid-cols-5 items-center shrink-0 z-40">
        {(
          [
            { id: 'add', label: 'Add', icon: Plus },
            { id: 'tools', label: 'Model', icon: Wrench },
            { id: 'inspect', label: 'Inspect', icon: Sliders },
            { id: 'ai', label: 'AI 3D', icon: Sparkles },
            { id: 'timeline', label: 'Scene', icon: Film },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = sheet === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => toggleSheet(tab.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-[#eb7a26]' : 'text-gray-400 active:text-white'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
