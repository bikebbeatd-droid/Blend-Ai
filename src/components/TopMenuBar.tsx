import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Box,
  Camera,
  ChevronDown,
  Download,
  FolderOpen,
  Monitor,
  Redo2,
  Save,
  Smartphone,
  Sparkles,
  Sun,
  Undo2,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { viewportBridge } from './Viewport3D';
import {
  exportSceneAsGLB,
  exportSceneAsGLTF,
  exportSceneAsOBJ,
  exportSceneAsSTL,
  triggerDownload,
} from '../engine/importExport';
import { saveProjectToIndexedDB } from '../utils/projectStorage';

type MenuKey =
  | 'File'
  | 'Edit'
  | 'View'
  | 'Add'
  | 'Object'
  | 'Mesh'
  | 'Sculpt'
  | 'Animation'
  | 'Rendering'
  | 'AI Studio'
  | 'Export';

export const TopMenuBar: React.FC = () => {
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const projectName = useStudioStore((s) => s.projectName);
  const dirty = useStudioStore((s) => s.dirty);
  const interactionMode = useStudioStore((s) => s.interactionMode);
  const setInteractionMode = useStudioStore((s) => s.setInteractionMode);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const pastLen = useStudioStore((s) => s.past.length);
  const futureLen = useStudioStore((s) => s.future.length);
  const aiAssistantOpen = useStudioStore((s) => s.aiAssistantOpen);
  const setAiAssistantOpen = useStudioStore((s) => s.setAiAssistantOpen);
  const forceMobilePreview = useStudioStore((s) => s.forceMobilePreview);
  const setForceMobilePreview = useStudioStore((s) => s.setForceMobilePreview);

  const store = useStudioStore();

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const handleQuickSave = async () => {
    try {
      const thumb =
        viewportBridge.captureRender?.({
          width: 320,
          height: 200,
          format: 'jpeg',
          quality: 0.75,
        }) || undefined;
      const rec = store.exportProjectRecord(thumb);
      await saveProjectToIndexedDB(rec);
      store.markSaved();
      store.setStatusToast(`Saved "${rec.name}" to IndexedDB`);
    } catch (err) {
      store.setStatusToast(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    setOpenMenu(null);
  };

  const handleQuickPng = () => {
    const url = viewportBridge.captureRender?.({
      width: store.renderSettings.width,
      height: store.renderSettings.height,
      format: 'png',
      quality: 1,
      dofBlur: store.renderSettings.dofBlur,
    });
    if (url) {
      fetch(url)
        .then((r) => r.blob())
        .then((b) => triggerDownload(b, `${store.projectName.replace(/\s+/g, '_')}.png`));
      store.setStatusToast('Exported PNG render');
    }
    setOpenMenu(null);
  };

  const renderMenuItems = (key: MenuKey) => {
    const item = (label: string, onClick: () => void, shortcut?: string, disabled = false) => (
      <button
        key={label}
        disabled={disabled}
        onClick={() => {
          onClick();
          setOpenMenu(null);
        }}
        className="w-full flex items-center justify-between gap-4 px-3 py-1.5 text-left text-xs text-gray-200 hover:bg-[#eb7a26]/20 hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
      >
        <span>{label}</span>
        {shortcut && <span className="text-[10px] font-mono-num text-gray-400">{shortcut}</span>}
      </button>
    );
    const divider = (k: string) => <div key={k} className="my-1 border-t border-[#323642]" />;

    switch (key) {
      case 'File':
        return [
          item('New Project', () => store.newProject()),
          item('Open / Recent Projects', () => store.setActiveModal('projects')),
          divider('f1'),
          item('Save Project', handleQuickSave, 'Ctrl+S'),
          item('Save As / Manage Projects', () => store.setActiveModal('projects')),
          divider('f2'),
          item('Import 3D Model (GLB/OBJ/STL/FBX)', () => store.setActiveModal('import_export')),
        ];
      case 'Edit':
        return [
          item('Undo', undo, 'Ctrl+Z', pastLen === 0),
          item('Redo', redo, 'Ctrl+Y', futureLen === 0),
          divider('e1'),
          item('Duplicate Selected', () => store.duplicateSelected(), 'Shift+D', store.selectedObjectIds.length === 0),
          item('Delete Selected', () => store.deleteSelected(), 'Del', store.selectedObjectIds.length === 0),
        ];
      case 'View':
        return [
          item('Isometric View', () => viewportBridge.setViewPreset?.('iso')),
          item('Front View', () => viewportBridge.setViewPreset?.('front')),
          item('Top View', () => viewportBridge.setViewPreset?.('top')),
          item('Right View', () => viewportBridge.setViewPreset?.('right')),
          item('Focus Selected', () => viewportBridge.focusSelected?.(), 'F'),
          divider('v1'),
          item(
            store.viewProjection === 'perspective' ? 'Switch to Orthographic' : 'Switch to Perspective',
            () => store.setViewProjection(store.viewProjection === 'perspective' ? 'orthographic' : 'perspective')
          ),
          item(
            store.environment.showGrid ? 'Hide Grid' : 'Show Grid',
            () => store.updateEnvironment({ showGrid: !store.environment.showGrid })
          ),
          item(
            store.environment.showWireframeOverlay ? 'Hide Wireframe Overlay' : 'Show Wireframe Overlay',
            () => store.updateEnvironment({ showWireframeOverlay: !store.environment.showWireframeOverlay })
          ),
          divider('v2'),
          item(
            forceMobilePreview ? 'Switch to Desktop Layout' : 'Preview Mobile Touch UI',
            () => setForceMobilePreview(!forceMobilePreview)
          ),
        ];
      case 'Add':
        return [
          item('Cube', () => store.addPrimitive('cube')),
          item('UV Sphere', () => store.addPrimitive('sphere')),
          item('Cylinder', () => store.addPrimitive('cylinder')),
          item('Cone', () => store.addPrimitive('cone')),
          item('Torus', () => store.addPrimitive('torus')),
          item('Plane', () => store.addPrimitive('plane')),
          item('3D Text...', () => store.setActiveModal('text_add')),
          divider('a1'),
          item('Custom: Lathe Vase', () => store.addPrimitive('vase')),
          item('Custom: Mechanical Gear', () => store.addPrimitive('gear')),
          item('Custom: Architectural Arch', () => store.addPrimitive('arch')),
          item('Custom: Torus Knot', () => store.addPrimitive('torusknot')),
          divider('a2'),
          item('Directional Light', () => store.addLight('directional')),
          item('Point Light', () => store.addLight('point')),
          item('Spot Light', () => store.addLight('spot')),
          item('Scene Camera', () => store.addCamera()),
          item('Biped Character Rig', () => store.addBipedRig()),
        ];
      case 'Object':
        return [
          item('Switch to Object Mode', () => setInteractionMode('object')),
          item('Group Selected', () => store.groupSelected(), 'Ctrl+G', store.selectedObjectIds.length === 0),
          item('Ungroup Selected', () => store.ungroupSelected()),
          item('Unparent Selected', () => {
            if (store.activeObjectId) store.parentObject(store.activeObjectId, null);
          }),
          item('Reset Transform', () => {
            if (store.activeObjectId) {
              store.updateObjectTransform(
                store.activeObjectId,
                { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                true
              );
            }
          }),
        ];
      case 'Mesh':
        return [
          item('Switch to Edit Mode', () => setInteractionMode('edit')),
          divider('m1'),
          item('Extrude Faces', () => store.editExtrude(0.35), 'E'),
          item('Inset Faces', () => store.editInset(0.25), 'I'),
          item('Bevel', () => store.editBevel(0.14), 'Ctrl+B'),
          item('Subdivide', () => store.editSubdivide()),
          item('Loop Cut (Y Axis)', () => store.editLoopCut('y'), 'Ctrl+R'),
          item('Loop Cut (X Axis)', () => store.editLoopCut('x')),
          item('Knife Slice', () => store.editKnifeCut(), 'K'),
          item('Merge Selected Vertices', () => store.editMergeVertices(), 'M'),
          item('Delete Selected Geometry', () => store.editDeleteGeometry(), 'X'),
        ];
      case 'Sculpt':
        return [
          item('Switch to Sculpt Mode', () => setInteractionMode('sculpt')),
          item('Subdivide Mesh for Sculpting', () => store.subdivideForSculpt()),
          divider('s1'),
          item('Draw Brush', () => { setInteractionMode('sculpt'); store.updateSculptSettings({ brush: 'draw' }); }),
          item('Smooth Brush', () => { setInteractionMode('sculpt'); store.updateSculptSettings({ brush: 'smooth' }); }),
          item('Grab Brush', () => { setInteractionMode('sculpt'); store.updateSculptSettings({ brush: 'grab' }); }),
          item('Inflate Brush', () => { setInteractionMode('sculpt'); store.updateSculptSettings({ brush: 'inflate' }); }),
          item('Flatten Brush', () => { setInteractionMode('sculpt'); store.updateSculptSettings({ brush: 'flatten' }); }),
          item('Crease Brush', () => { setInteractionMode('sculpt'); store.updateSculptSettings({ brush: 'crease' }); }),
          item('Pinch Brush', () => { setInteractionMode('sculpt'); store.updateSculptSettings({ brush: 'pinch' }); }),
          item('Clay Brush', () => { setInteractionMode('sculpt'); store.updateSculptSettings({ brush: 'clay' }); }),
        ];
      case 'Animation':
        return [
          item(store.isPlaying ? 'Pause Playback' : 'Play Animation', () => store.setIsPlaying(!store.isPlaying), 'Space'),
          item('Stop & Reset Frame 1', () => { store.setIsPlaying(false); store.setCurrentFrame(store.startFrame); }),
          item('Insert Keyframe (Active Object)', () => store.insertKeyframe(), 'I'),
          divider('an1'),
          item('Quick Spin (360° Y)', () => {
            if (store.activeObjectId) store.addQuickRotationAnimation(store.activeObjectId, 'rotate_y', 120);
          }),
          item('Quick Bounce', () => {
            if (store.activeObjectId) store.addQuickRotationAnimation(store.activeObjectId, 'bounce', 90);
          }),
          item('Quick Orbit', () => {
            if (store.activeObjectId) store.addQuickRotationAnimation(store.activeObjectId, 'orbit', 120);
          }),
        ];
      case 'Rendering':
        return [
          item('Open Render Studio', () => store.setActiveModal('render'), 'F12'),
          item('Capture Quick PNG Render', handleQuickPng),
          divider('r1'),
          item('Environment: Studio', () => store.setEnvironmentPreset('studio')),
          item('Environment: Sunset', () => store.setEnvironmentPreset('sunset')),
          item('Environment: Night', () => store.setEnvironmentPreset('night')),
          item('Environment: Daylight', () => store.setEnvironmentPreset('daylight')),
        ];
      case 'AI Studio':
        return [
          item('Open AI 3D Generator', () => store.setActiveModal('ai_studio')),
          item(aiAssistantOpen ? 'Close AI Assistant' : 'Open AI Assistant', () => setAiAssistantOpen(!aiAssistantOpen)),
        ];
      case 'Export':
        return [
          item('Export Binary GLB (.glb)', () => exportSceneAsGLB(store.objects, `${store.projectName}.glb`)),
          item('Export GLTF JSON (.gltf)', () => exportSceneAsGLTF(store.objects, `${store.projectName}.gltf`)),
          item('Export Wavefront OBJ (.obj)', () => exportSceneAsOBJ(store.objects, `${store.projectName}.obj`)),
          item('Export STL Mesh (.stl)', () => exportSceneAsSTL(store.objects, `${store.projectName}.stl`)),
          divider('ex1'),
          item('Export PNG Image', handleQuickPng),
          item('Open Import / Export Hub', () => store.setActiveModal('import_export')),
        ];
    }
  };

  const menus: MenuKey[] = [
    'File',
    'Edit',
    'View',
    'Add',
    'Object',
    'Mesh',
    'Sculpt',
    'Animation',
    'Rendering',
    'AI Studio',
    'Export',
  ];

  return (
    <header
      ref={barRef}
      className="h-10 bg-[#1b1d23] border-b border-[#2e323e] px-2.5 flex items-center justify-between gap-2 shrink-0 z-30"
    >
      {/* Left: Brand + Blender-style Menus */}
      <div className="flex items-center gap-1 min-w-0">
        <div className="flex items-center gap-1.5 pr-2 mr-1 border-r border-[#2e323e] shrink-0">
          <Box className="w-4 h-4 text-[#eb7a26]" />
          <span className="text-xs font-bold tracking-tight text-white whitespace-nowrap">
            3D AI Studio
          </span>
        </div>

        <nav className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
          {menus.map((m) => (
            <div key={m} className="relative">
              <button
                onClick={() => setOpenMenu(openMenu === m ? null : m)}
                onMouseEnter={() => {
                  if (openMenu) setOpenMenu(m);
                }}
                className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                  openMenu === m
                    ? 'bg-[#eb7a26] text-white'
                    : m === 'AI Studio'
                      ? 'text-amber-300 hover:bg-[#2a2d37]'
                      : 'text-gray-300 hover:bg-[#2a2d37] hover:text-white'
                }`}
              >
                {m}
              </button>
              {openMenu === m && (
                <div className="fixed mt-1 min-w-[215px] bg-[#22252e] border border-[#363b48] rounded-md shadow-xl py-1 z-50">
                  {renderMenuItems(m)}
                </div>
              )}
            </div>
          ))}
        </nav>
      </div>

      {/* Center/Right: Interaction Mode, Undo/Redo, Project Name, AI & Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Interaction Mode Selector */}
        <div className="flex items-center bg-[#141518] border border-[#2e323e] rounded p-0.5">
          {(['object', 'edit', 'sculpt'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setInteractionMode(mode)}
              className={`px-2.5 py-0.5 rounded text-[11px] font-medium capitalize transition-colors whitespace-nowrap ${
                interactionMode === mode
                  ? 'bg-[#eb7a26] text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-0.5 border-l border-[#2e323e] pl-1.5">
          <button
            onClick={undo}
            disabled={pastLen === 0}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded text-gray-300 hover:bg-[#2a2d37] hover:text-white disabled:opacity-35 transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={futureLen === 0}
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded text-gray-300 hover:bg-[#2a2d37] hover:text-white disabled:opacity-35 transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Project quick open / save */}
        <div className="hidden xl:flex items-center gap-1 border-l border-[#2e323e] pl-2">
          <button
            onClick={() => store.setActiveModal('projects')}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-gray-300 hover:bg-[#2a2d37] max-w-[160px]"
            title="Manage Projects"
          >
            <FolderOpen className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <span className="truncate">{projectName}{dirty ? ' *' : ''}</span>
          </button>
          <button
            onClick={handleQuickSave}
            className="p-1.5 rounded text-gray-300 hover:bg-[#2a2d37] hover:text-white"
            title="Save Project to IndexedDB"
          >
            <Save className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Primary Action Buttons */}
        <button
          onClick={() => store.setActiveModal('ai_studio')}
          className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#eb7a26] hover:bg-[#d96b1a] text-white text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>AI 3D</span>
        </button>

        <button
          onClick={() => setAiAssistantOpen(!aiAssistantOpen)}
          className={`flex items-center gap-1 px-2 py-1 rounded border text-xs font-medium transition-colors whitespace-nowrap ${
            aiAssistantOpen
              ? 'bg-blue-600/20 border-blue-500 text-blue-300'
              : 'bg-[#252832] border-[#363b48] text-gray-200 hover:bg-[#2f3340]'
          }`}
          title="Toggle AI Assistant"
        >
          <Bot className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Assistant</span>
        </button>

        <button
          onClick={() => store.setActiveModal('render')}
          className="p-1.5 rounded bg-[#252832] border border-[#363b48] text-gray-200 hover:bg-[#2f3340]"
          title="Render Studio"
        >
          <Camera className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => store.setActiveModal('import_export')}
          className="p-1.5 rounded bg-[#252832] border border-[#363b48] text-gray-200 hover:bg-[#2f3340]"
          title="Import / Export"
        >
          <Download className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setForceMobilePreview(!forceMobilePreview)}
          className="p-1.5 rounded bg-[#252832] border border-[#363b48] text-gray-300 hover:text-white"
          title={forceMobilePreview ? 'Switch to Desktop UI' : 'Switch to Mobile Touch UI'}
        >
          {forceMobilePreview ? <Monitor className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
        </button>
      </div>
    </header>
  );
};
