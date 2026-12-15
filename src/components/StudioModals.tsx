import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  FileCode2,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Plus,
  Save,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { viewportBridge } from './Viewport3D';
import {
  exportSceneAsGLB,
  exportSceneAsGLTF,
  exportSceneAsOBJ,
  exportSceneAsSTL,
  import3DModelFile,
  triggerDownload,
} from '../engine/importExport';
import {
  deleteProjectFromIndexedDB,
  listProjectsFromIndexedDB,
  loadProjectFromIndexedDB,
  saveProjectToIndexedDB,
} from '../utils/projectStorage';
import type { ProjectRecord } from '../types/studio';

const RESOLUTION_PRESETS = [
  { label: '720p HD (1280×720)', width: 1280, height: 720 },
  { label: '1080p Full HD (1920×1080)', width: 1920, height: 1080 },
  { label: '1440p QHD (2560×1440)', width: 2560, height: 1440 },
  { label: '4K UHD (3840×2160)', width: 3840, height: 2160 },
  { label: 'Square Studio (1600×1600)', width: 1600, height: 1600 },
];

export const StudioModals: React.FC = () => {
  const store = useStudioStore();
  const modal = store.activeModal;

  // Render modal state
  const [rendering, setRendering] = useState(false);

  // Import/Export modal state
  const [ioBusy, setIoBusy] = useState(false);
  const [ioError, setIoError] = useState<string | null>(null);
  const modelFileRef = useRef<HTMLInputElement>(null);
  const projectFileRef = useRef<HTMLInputElement>(null);

  // Projects modal state
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [projectNameEdit, setProjectNameEdit] = useState(store.projectName);
  const [saveAsName, setSaveAsName] = useState('');
  const [newProjName, setNewProjName] = useState('');

  // 3D Text modal state
  const [textInput, setTextInput] = useState('3D STUDIO');

  const refreshProjects = async () => {
    setLoadingProjects(true);
    try {
      const list = await listProjectsFromIndexedDB();
      setProjects(list);
    } catch {
      setProjects([]);
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    if (modal === 'projects') {
      setProjectNameEdit(store.projectName);
      setSaveAsName(`${store.projectName} Copy`);
      refreshProjects();
    }
    if (modal === 'import_export') {
      setIoError(null);
    }
  }, [modal, store.projectName]);

  if (
    modal !== 'render' &&
    modal !== 'import_export' &&
    modal !== 'projects' &&
    modal !== 'text_add'
  ) {
    return null;
  }

  const close = () => store.setActiveModal(null);

  // --- RENDER MODAL ---
  if (modal === 'render') {
    const rs = store.renderSettings;

    const handleRenderImage = () => {
      setRendering(true);
      requestAnimationFrame(() => {
        const url = viewportBridge.captureRender?.({
          width: rs.width,
          height: rs.height,
          format: rs.format,
          quality: rs.quality,
          dofBlur: rs.dofBlur,
        });
        if (url) {
          store.setRenderPreviewUrl(url);
          store.setStatusToast(`Rendered ${rs.width}×${rs.height} ${rs.format.toUpperCase()}`);
        } else {
          store.setStatusToast('Viewport renderer unavailable');
        }
        setRendering(false);
      });
    };

    const handleDownloadRender = () => {
      const url = store.renderPreviewUrl;
      if (!url) return;
      fetch(url)
        .then((r) => r.blob())
        .then((blob) => {
          triggerDownload(
            blob,
            `${store.projectName.replace(/\s+/g, '_')}_${rs.width}x${rs.height}.${rs.format}`
          );
        });
    };

    return (
      <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-4xl max-h-[92vh] bg-[#1a1c22] border border-[#323642] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2e323e] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-[#eb7a26]" />
              <div>
                <h2 className="text-sm font-semibold text-white">Studio Render Engine</h2>
                <p className="text-[11px] text-gray-400">
                  Real-Time WebGL Viewport vs Offline High-Resolution Still Render
                </p>
              </div>
            </div>
            <button
              onClick={close}
              className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-[#2a2d37]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Preview Canvas */}
            <div className="lg:col-span-8 bg-[#0f1014] border border-[#2c303b] rounded-xl flex flex-col items-center justify-center min-h-[260px] p-3">
              {store.renderPreviewUrl ? (
                <img
                  src={store.renderPreviewUrl}
                  alt="Rendered Studio Output"
                  className="max-h-[460px] w-auto object-contain rounded-lg border border-[#2e323e]"
                />
              ) : (
                <div className="text-center space-y-2 text-gray-400 p-6">
                  <ImageIcon className="w-10 h-10 mx-auto text-gray-500" />
                  <div className="text-xs font-medium text-gray-300">
                    Click &ldquo;Render Still Image&rdquo; to capture an offline studio frame
                  </div>
                  <div className="text-[11px] text-gray-500">
                    Editor gizmos, grids, and selection outlines are automatically hidden during capture.
                  </div>
                </div>
              )}
            </div>

            {/* Settings Column */}
            <div className="lg:col-span-4 space-y-3 text-xs">
              <div className="bg-[#141518] border border-[#2c303b] rounded-xl p-3 space-y-2">
                <div className="text-[11px] font-semibold text-gray-300">Render Pipeline Mode</div>
                <div className="text-[11px] text-gray-400 leading-relaxed">
                  <span className="text-amber-300 font-medium">Real-Time Viewport:</span> Interactive WebGL2 ACES PBR with live gizmos.
                  <br />
                  <span className="text-blue-300 font-medium">Offline Frame Render:</span> Clean offscreen pass at full target resolution ({rs.width}×{rs.height}) with optional Depth-of-Field blur.
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-gray-400">Output Resolution</label>
                <select
                  value={`${rs.width}x${rs.height}`}
                  onChange={(e) => {
                    const [w, h] = e.target.value.split('x').map(Number);
                    store.updateRenderSettings({ width: w, height: h });
                  }}
                  className="w-full bg-[#141518] border border-[#323642] rounded-lg px-2.5 py-2 text-white outline-none"
                >
                  {RESOLUTION_PRESETS.map((p) => (
                    <option key={p.label} value={`${p.width}x${p.height}`}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-gray-400">Format</label>
                  <select
                    value={rs.format}
                    onChange={(e) =>
                      store.updateRenderSettings({ format: e.target.value as 'png' | 'jpeg' })
                    }
                    className="w-full bg-[#141518] border border-[#323642] rounded-lg px-2 py-2 text-white outline-none"
                  >
                    <option value="png">PNG (Lossless)</option>
                    <option value="jpeg">JPEG</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-gray-400">
                    Quality ({Math.round(rs.quality * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.05}
                    value={rs.quality}
                    onChange={(e) =>
                      store.updateRenderSettings({ quality: parseFloat(e.target.value) })
                    }
                    className="w-full mt-2"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-gray-300">
                  <span>Depth of Field Blur</span>
                  <span className="font-mono-num">{rs.dofBlur.toFixed(1)} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={rs.dofBlur}
                  onChange={(e) =>
                    store.updateRenderSettings({ dofBlur: parseFloat(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <label className="flex items-center justify-between bg-[#141518] border border-[#2c303b] rounded-lg px-3 py-2 text-gray-200 cursor-pointer">
                <span>Cast Real-Time Shadows</span>
                <input
                  type="checkbox"
                  checked={store.environment.shadowsEnabled}
                  onChange={(e) =>
                    store.updateEnvironment({ shadowsEnabled: e.target.checked })
                  }
                />
              </label>

              <div className="pt-2 space-y-2">
                <button
                  onClick={handleRenderImage}
                  disabled={rendering}
                  className="w-full py-2.5 rounded-xl bg-[#eb7a26] hover:bg-[#f28a38] text-white font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  {rendering ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  <span>{rendering ? 'Rendering...' : 'Render Still Image'}</span>
                </button>

                <button
                  onClick={handleDownloadRender}
                  disabled={!store.renderPreviewUrl}
                  className="w-full py-2 rounded-xl bg-[#262933] hover:bg-[#323644] text-gray-100 font-medium flex items-center justify-center gap-2 disabled:opacity-40"
                >
                  <Download className="w-4 h-4" />
                  <span>Save {rs.format.toUpperCase()} File</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- IMPORT / EXPORT HUB MODAL ---
  if (modal === 'import_export') {
    const handleImportModel = async (file: File) => {
      setIoBusy(true);
      setIoError(null);
      try {
        const objs = await import3DModelFile(file);
        store.importObjects(objs);
        close();
      } catch (err) {
        setIoError(err instanceof Error ? err.message : 'Failed to import 3D file.');
      } finally {
        setIoBusy(false);
      }
    };

    const handleImportProjectJson = async (file: File) => {
      setIoBusy(true);
      setIoError(null);
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as ProjectRecord;
        if (!Array.isArray(parsed.objects)) {
          throw new Error('Invalid .3dai.json project file format.');
        }
        store.loadProject(parsed);
        close();
      } catch (err) {
        setIoError(err instanceof Error ? err.message : 'Failed to load project JSON.');
      } finally {
        setIoBusy(false);
      }
    };

    const exportImage = (format: 'png' | 'jpeg') => {
      const url = viewportBridge.captureRender?.({
        width: store.renderSettings.width,
        height: store.renderSettings.height,
        format,
        quality: 0.95,
        dofBlur: store.renderSettings.dofBlur,
      });
      if (!url) {
        setIoError('Viewport capture is unavailable.');
        return;
      }
      fetch(url)
        .then((r) => r.blob())
        .then((b) => triggerDownload(b, `${store.projectName.replace(/\s+/g, '_')}.${format}`));
      store.setStatusToast(`Exported ${format.toUpperCase()}`);
    };

    const exportProjectJson = () => {
      const thumb =
        viewportBridge.captureRender?.({ width: 320, height: 200, format: 'jpeg', quality: 0.75 }) ||
        undefined;
      const rec = store.exportProjectRecord(thumb);
      triggerDownload(
        new Blob([JSON.stringify(rec, null, 2)], { type: 'application/json' }),
        `${store.projectName.replace(/\s+/g, '_')}.3dai.json`
      );
      store.setStatusToast('Exported .3dai.json project bundle');
    };

    return (
      <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-2xl max-h-[90vh] bg-[#1a1c22] border border-[#323642] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2e323e] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Download className="w-5 h-5 text-[#eb7a26]" />
              <h2 className="text-sm font-semibold text-white">Import &amp; Export Pipeline</h2>
            </div>
            <button
              onClick={close}
              className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-[#2a2d37]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
            {/* Import 3D Models */}
            <div className="bg-[#141518] border border-[#2c303b] rounded-xl p-4 space-y-3">
              <div className="text-sm font-semibold text-white">Import Editable 3D Geometry</div>
              <p className="text-gray-400">
                Upload <span className="text-gray-200 font-mono-num">.glb, .gltf, .obj, .stl, .fbx</span> models to place them in your scene with full Edit Mode, Sculpting, Material, and Modifier support.
              </p>
              <input
                ref={modelFileRef}
                type="file"
                accept=".glb,.gltf,.obj,.stl,.fbx"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImportModel(file);
                  e.target.value = '';
                }}
              />
              <input
                ref={projectFileRef}
                type="file"
                accept=".json,.3dai.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImportProjectJson(file);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={ioBusy}
                  onClick={() => modelFileRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-[#eb7a26] hover:bg-[#f28a38] text-white font-semibold flex items-center gap-2 disabled:opacity-50"
                >
                  {ioBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  <span>Import 3D Model File</span>
                </button>
                <button
                  disabled={ioBusy}
                  onClick={() => projectFileRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-[#262933] hover:bg-[#323644] text-gray-200 font-medium flex items-center gap-2"
                >
                  <FileCode2 className="w-4 h-4" />
                  <span>Open .3dai.json File</span>
                </button>
              </div>
              {ioError && (
                <div className="text-red-300 bg-red-950/50 border border-red-700/50 rounded-lg px-3 py-2">
                  {ioError}
                </div>
              )}
            </div>

            {/* Export 3D Scene */}
            <div className="bg-[#141518] border border-[#2c303b] rounded-xl p-4 space-y-3">
              <div className="text-sm font-semibold text-white">Export 3D Scene &amp; Assets</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  onClick={() =>
                    exportSceneAsGLB(store.objects, `${store.projectName.replace(/\s+/g, '_')}.glb`)
                  }
                  className="py-2.5 px-3 rounded-xl bg-[#262933] hover:bg-[#323644] border border-[#343846] text-white font-medium text-left"
                >
                  <div className="font-semibold">Binary GLB (.glb)</div>
                  <div className="text-[10px] text-gray-400">Standard PBR 3D asset</div>
                </button>
                <button
                  onClick={() =>
                    exportSceneAsGLTF(store.objects, `${store.projectName.replace(/\s+/g, '_')}.gltf`)
                  }
                  className="py-2.5 px-3 rounded-xl bg-[#262933] hover:bg-[#323644] border border-[#343846] text-white font-medium text-left"
                >
                  <div className="font-semibold">GLTF JSON (.gltf)</div>
                  <div className="text-[10px] text-gray-400">Inspectable glTF scene</div>
                </button>
                <button
                  onClick={() =>
                    exportSceneAsOBJ(store.objects, `${store.projectName.replace(/\s+/g, '_')}.obj`)
                  }
                  className="py-2.5 px-3 rounded-xl bg-[#262933] hover:bg-[#323644] border border-[#343846] text-white font-medium text-left"
                >
                  <div className="font-semibold">Wavefront OBJ (.obj)</div>
                  <div className="text-[10px] text-gray-400">Universal mesh format</div>
                </button>
                <button
                  onClick={() =>
                    exportSceneAsSTL(store.objects, `${store.projectName.replace(/\s+/g, '_')}.stl`)
                  }
                  className="py-2.5 px-3 rounded-xl bg-[#262933] hover:bg-[#323644] border border-[#343846] text-white font-medium text-left"
                >
                  <div className="font-semibold">Binary STL (.stl)</div>
                  <div className="text-[10px] text-gray-400">3D printing &amp; CAD</div>
                </button>
                <button
                  onClick={() => exportImage('png')}
                  className="py-2.5 px-3 rounded-xl bg-[#262933] hover:bg-[#323644] border border-[#343846] text-white font-medium text-left"
                >
                  <div className="font-semibold">Render PNG (.png)</div>
                  <div className="text-[10px] text-gray-400">Lossless studio frame</div>
                </button>
                <button
                  onClick={() => exportImage('jpeg')}
                  className="py-2.5 px-3 rounded-xl bg-[#262933] hover:bg-[#323644] border border-[#343846] text-white font-medium text-left"
                >
                  <div className="font-semibold">Render JPEG (.jpg)</div>
                  <div className="text-[10px] text-gray-400">Compressed preview</div>
                </button>
              </div>

              <button
                onClick={exportProjectJson}
                className="w-full py-2.5 px-3 rounded-xl bg-[#1f222b] hover:bg-[#2a2e3a] border border-[#323642] text-amber-300 font-medium flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>Download Full Editable Project (.3dai.json)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- PROJECTS MANAGER MODAL (IndexedDB) ---
  if (modal === 'projects') {
    const handleSaveCurrent = async () => {
      store.renameProject(projectNameEdit);
      const thumb =
        viewportBridge.captureRender?.({ width: 320, height: 200, format: 'jpeg', quality: 0.75 }) ||
        undefined;
      const rec = store.exportProjectRecord(thumb);
      rec.name = projectNameEdit.trim() || store.projectName;
      await saveProjectToIndexedDB(rec);
      store.markSaved();
      store.setStatusToast(`Saved "${rec.name}"`);
      refreshProjects();
    };

    const handleSaveAs = async () => {
      const customName = saveAsName.trim() || `${store.projectName} Copy`;
      const thumb =
        viewportBridge.captureRender?.({ width: 320, height: 200, format: 'jpeg', quality: 0.75 }) ||
        undefined;
      const rec = store.exportProjectRecord(thumb);
      rec.id = `proj_${Math.random().toString(36).slice(2, 9)}`;
      rec.name = customName;
      rec.createdAt = Date.now();
      rec.updatedAt = Date.now();
      await saveProjectToIndexedDB(rec);
      store.loadProject(rec);
      store.setStatusToast(`Saved As "${customName}"`);
      refreshProjects();
    };

    const handleOpen = async (id: string) => {
      const rec = await loadProjectFromIndexedDB(id);
      if (rec) {
        store.loadProject(rec);
        close();
      }
    };

    const handleDelete = async (id: string) => {
      await deleteProjectFromIndexedDB(id);
      refreshProjects();
    };

    const handleCreateNew = () => {
      store.newProject(newProjName.trim() || 'Untitled Studio Scene');
      close();
    };

    return (
      <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-3xl max-h-[90vh] bg-[#1a1c22] border border-[#323642] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2e323e] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-5 h-5 text-[#eb7a26]" />
              <div>
                <h2 className="text-sm font-semibold text-white">Local Project Storage (IndexedDB)</h2>
                <p className="text-[11px] text-gray-400">
                  Autosaved locally in your browser with full geometry, keyframes &amp; materials
                </p>
              </div>
            </div>
            <button
              onClick={close}
              className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-[#2a2d37]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {/* Active Project Controls */}
            <div className="bg-[#141518] border border-[#2c303b] rounded-xl p-3 space-y-3">
              <div className="text-[11px] font-semibold text-gray-400">Current Active Project</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={projectNameEdit}
                  onChange={(e) => setProjectNameEdit(e.target.value)}
                  placeholder="Project Name"
                  className="flex-1 bg-[#1e2027] border border-[#343846] rounded-lg px-3 py-2 text-white outline-none focus:border-[#eb7a26]"
                />
                <button
                  onClick={handleSaveCurrent}
                  className="px-4 py-2 rounded-lg bg-[#eb7a26] hover:bg-[#f28a38] text-white font-semibold flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save &amp; Rename</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[#252833]">
                <div className="flex gap-1.5">
                  <input
                    value={saveAsName}
                    onChange={(e) => setSaveAsName(e.target.value)}
                    placeholder="Save As copy name..."
                    className="flex-1 bg-[#1e2027] border border-[#343846] rounded-lg px-2.5 py-1.5 text-white outline-none"
                  />
                  <button
                    onClick={handleSaveAs}
                    className="px-3 py-1.5 rounded-lg bg-[#262933] hover:bg-[#323644] text-gray-200 font-medium whitespace-nowrap"
                  >
                    Save As
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="New project name..."
                    className="flex-1 bg-[#1e2027] border border-[#343846] rounded-lg px-2.5 py-1.5 text-white outline-none"
                  />
                  <button
                    onClick={handleCreateNew}
                    className="px-3 py-1.5 rounded-lg bg-[#262933] hover:bg-[#323644] text-amber-300 font-medium flex items-center gap-1 whitespace-nowrap"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>New</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Recent Projects List */}
            <div>
              <div className="text-[11px] font-semibold text-gray-400 mb-2">
                Saved &amp; Recent Projects ({projects.length})
              </div>
              {loadingProjects ? (
                <div className="py-8 flex items-center justify-center text-gray-400 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading IndexedDB projects...</span>
                </div>
              ) : projects.length === 0 ? (
                <div className="bg-[#141518] border border-[#2c303b] rounded-xl p-6 text-center text-gray-400">
                  No saved projects yet. Click &ldquo;Save &amp; Rename&rdquo; above to store your current scene locally.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {projects.map((p) => {
                    const isCurrent = p.id === store.projectId;
                    return (
                      <div
                        key={p.id}
                        className={`bg-[#141518] border rounded-xl p-2.5 flex gap-3 items-center ${
                          isCurrent ? 'border-[#eb7a26]' : 'border-[#2c303b]'
                        }`}
                      >
                        <div className="w-20 h-14 bg-[#0f1014] border border-[#2a2d37] rounded-lg overflow-hidden shrink-0 flex items-center justify-center">
                          {p.thumbnailDataUrl ? (
                            <img
                              src={p.thumbnailDataUrl}
                              alt={p.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <FolderOpen className="w-5 h-5 text-gray-600" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-white truncate">{p.name}</div>
                          <div className="text-[10px] text-gray-400 font-mono-num">
                            {p.objects.length} objects • {new Date(p.updatedAt).toLocaleString()}
                          </div>
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <button
                              onClick={() => handleOpen(p.id)}
                              className="px-2.5 py-1 rounded bg-[#eb7a26] hover:bg-[#f28a38] text-white text-[11px] font-medium"
                            >
                              Open
                            </button>
                            <button
                              onClick={() => handleDelete(p.id)}
                              className="p-1 rounded bg-[#262933] hover:bg-red-900/50 text-red-400"
                              title="Delete Project"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- ADD 3D TEXT MODAL ---
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#1a1c22] border border-[#323642] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#2e323e] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4 text-[#eb7a26]" />
            <h2 className="text-sm font-semibold text-white">Add 3D Extruded Text Mesh</h2>
          </div>
          <button
            onClick={close}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#2a2d37]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <div>
            <label className="block text-gray-400 mb-1">Text Content (A–Z, 0–9)</label>
            <input
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && textInput.trim()) {
                  store.addPrimitive('text', { textString: textInput.trim() });
                  close();
                }
              }}
              placeholder="3D STUDIO"
              className="w-full bg-[#141518] border border-[#323642] rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-[#eb7a26]"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={close}
              className="px-3 py-2 rounded-lg bg-[#262933] text-gray-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                store.addPrimitive('text', { textString: textInput.trim() || '3D' });
                close();
              }}
              className="px-4 py-2 rounded-lg bg-[#eb7a26] hover:bg-[#f28a38] text-white font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create 3D Text</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
