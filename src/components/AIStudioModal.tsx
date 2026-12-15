import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ImagePlus, Loader2, Sparkles, Wand2, Wrench, X } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { buildManualTemplateBlueprint, type ManualTemplateId } from '../engine/blueprintBuilder';
import { getTriangleCount, getVertexCount } from '../engine/geometryOps';
import type { ModifierType } from '../types/studio';

const PROMPT_SUGGESTIONS = [
  'Create a realistic sports car',
  'Create a medieval castle',
  'Create a Roblox-style character',
  'Create a futuristic city',
  'Create a realistic tree',
  'Create a dragon',
  'Create a gaming desk',
];

const MANUAL_FALLBACKS: Array<{ id: ManualTemplateId; label: string }> = [
  { id: 'sports_car', label: 'Sports Car' },
  { id: 'castle_tower', label: 'Medieval Castle' },
  { id: 'stylized_character', label: 'Blocky Character' },
  { id: 'pine_tree', label: 'Pine Tree' },
  { id: 'gaming_desk', label: 'Gaming Desk' },
];

export const AIStudioModal: React.FC = () => {
  const store = useStudioStore();
  const [tab, setTab] = useState<'text-to-3d' | 'image-to-3d' | 'character' | 'environment' | 'enhance'>('text-to-3d');
  const [prompt, setPrompt] = useState('Create a realistic sports car');
  const [detailLevel, setDetailLevel] = useState<'standard' | 'high'>('high');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/png');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [apiStatus, setApiStatus] = useState<{ available: boolean; model: string; reason: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/ai/status')
      .then((r) => r.json())
      .then((d) => setApiStatus(d))
      .catch(() =>
        setApiStatus({
          available: false,
          model: 'gemini-4-hydrogen',
          reason: 'Unable to reach AI backend endpoint.',
        })
      );
  }, []);

  if (store.activeModal !== 'ai_studio') return null;

  const activeObj = store.objects.find((o) => o.id === store.activeObjectId) || null;

  const handleImagePick = (file: File) => {
    setImageMime(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => setImagePreview(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleGenerate = async () => {
    setLoading(true);
    setErrorMsg(null);
    setSetupRequired(false);

    try {
      if (tab === 'enhance') {
        if (!activeObj) {
          setErrorMsg('Select a 3D object in the scene first to enhance or optimize it.');
          setLoading(false);
          return;
        }
        const summary = {
          name: activeObj.name,
          type: activeObj.type,
          material: activeObj.material,
          vertices: activeObj.meshData ? getVertexCount(activeObj.meshData) : 0,
          triangles: activeObj.meshData ? getTriangleCount(activeObj.meshData) : 0,
          modifiers: (activeObj.modifiers || []).map((m) => m.type),
        };
        const resp = await fetch('/api/ai/enhance-object', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ objectSummary: summary, task: 'enhance' }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          setErrorMsg(data.error || 'Enhancement failed.');
          setSetupRequired(Boolean(data.setupRequired));
          return;
        }
        const res = data.result;
        store.pushHistory();
        if (res.materialUpdates && activeObj.material) {
          store.updateObjectMaterial(activeObj.id, res.materialUpdates);
        }
        if (Array.isArray(res.recommendedModifiers)) {
          res.recommendedModifiers.slice(0, 2).forEach((rm: { type: ModifierType }) => {
            store.addModifier(activeObj.id, rm.type);
          });
        }
        if (Array.isArray(res.detailParts) && res.detailParts.length > 0) {
          store.insertBlueprint({
            title: `${activeObj.name} Details`,
            category: 'Enhancement',
            description: res.summary || 'AI detail parts',
            parts: res.detailParts,
          });
        }
        store.setStatusToast(res.summary || `Enhanced ${activeObj.name}`);
        store.setActiveModal(null);
        return;
      }

      const resp = await fetch('/api/ai/generate-3d', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          mode: tab,
          imageBase64: tab === 'image-to-3d' ? imagePreview : undefined,
          imageMimeType: imageMime,
          detailLevel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || 'AI 3D generation failed.');
        setSetupRequired(Boolean(data.setupRequired));
        return;
      }
      store.insertBlueprint(data.blueprint);
      store.setActiveModal(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error reaching AI backend.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualBuild = (tpl: ManualTemplateId) => {
    const bp = buildManualTemplateBlueprint(tpl);
    store.insertBlueprint(bp);
    store.setActiveModal(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-2xl bg-[#1b1d23] border border-[#323642] rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#2e323e] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#eb7a26]" />
            <div>
              <h2 className="text-sm font-bold text-white">AI 3D Creation Studio</h2>
              <p className="text-[11px] text-gray-400">
                Text-to-3D · Image-to-3D · Characters · Environments · Enhancement
              </p>
            </div>
          </div>
          <button
            onClick={() => store.setActiveModal(null)}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-gray-400 hover:text-white hover:bg-[#2a2d37]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Real API Connection Status Banner */}
        {apiStatus && (
          <div
            className={`px-4 py-2 text-xs flex items-center justify-between border-b border-[#2e323e] ${
              apiStatus.available ? 'bg-emerald-950/30 text-emerald-300' : 'bg-amber-950/30 text-amber-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {apiStatus.available ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{apiStatus.reason}</span>
            </div>
            <span className="font-mono-num text-[10px] opacity-80">{apiStatus.model}</span>
          </div>
        )}

        {/* Mode Tabs */}
        <div className="px-4 pt-3 flex gap-1 overflow-x-auto">
          {(
            [
              ['text-to-3d', 'Text-to-3D'],
              ['image-to-3d', 'Image-to-3D'],
              ['character', 'AI Character'],
              ['environment', 'AI Environment'],
              ['enhance', 'Enhance / Optimize'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => {
                setTab(id);
                setErrorMsg(null);
              }}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                tab === id
                  ? 'bg-[#eb7a26] text-white'
                  : 'bg-[#252832] text-gray-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {tab === 'image-to-3d' && (
            <div className="space-y-2">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border border-dashed border-[#3f4454] hover:border-[#eb7a26] rounded-xl p-4 flex flex-col items-center justify-center gap-2 cursor-pointer bg-[#141518]"
              >
                {imagePreview ? (
                  <img
                    src={imagePreview}
                    alt="Reference preview"
                    className="max-h-40 rounded-lg object-contain"
                  />
                ) : (
                  <>
                    <ImagePlus className="w-7 h-7 text-gray-400" />
                    <span className="text-gray-300">Tap to upload a reference image (PNG / JPG)</span>
                  </>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleImagePick(e.target.files[0])}
              />
            </div>
          )}

          {tab === 'enhance' ? (
            <div className="bg-[#141518] border border-[#2e323e] rounded-xl p-4 space-y-2">
              <div className="font-semibold text-white">Selected Object Enhancement</div>
              {activeObj ? (
                <div className="text-gray-300 space-y-1">
                  <div>
                    Target: <span className="text-[#eb7a26] font-semibold">{activeObj.name}</span>
                  </div>
                  {activeObj.meshData && (
                    <div className="font-mono-num text-[11px] text-gray-400">
                      Vertices: {getVertexCount(activeObj.meshData)} · Triangles:{' '}
                      {getTriangleCount(activeObj.meshData)}
                    </div>
                  )}
                  <p className="text-gray-400 pt-1">
                    AI will analyze geometry & materials to add complementary detail parts, PBR surface refinements, and optimal modifiers.
                  </p>
                </div>
              ) : (
                <div className="text-amber-300">
                  No object selected. Select a mesh in the viewport or outliner first.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-gray-300 font-medium mb-1.5">
                  Describe the 3D asset or scene to synthesize
                </label>
                <textarea
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g. Create a futuristic cyberpunk hovercraft with glowing thrusters"
                  className="w-full bg-[#141518] border border-[#323642] rounded-xl p-3 text-sm text-white outline-none focus:border-[#eb7a26]"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PROMPT_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => setPrompt(s)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#252832] hover:bg-[#323644] border border-[#343846] text-[11px] text-gray-300"
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between bg-[#141518] border border-[#2e323e] rounded-xl px-3 py-2">
                <span className="text-gray-300">Part Density</span>
                <div className="flex gap-1">
                  {(['standard', 'high'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      onClick={() => setDetailLevel(lvl)}
                      className={`px-3 py-1 rounded-md capitalize text-xs ${
                        detailLevel === lvl ? 'bg-[#eb7a26] text-white' : 'text-gray-400'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="bg-red-950/50 border border-red-700/60 rounded-xl p-3 text-red-200 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>AI Service Notice</span>
              </div>
              <p>{errorMsg}</p>
              {setupRequired && (
                <p className="text-[11px] text-red-300/90">
                  Tip: Set <code className="font-mono-num">GEMINI_API_KEY</code> in AI Studio Settings &gt; Secrets, or use the manual parametric builders below.
                </p>
              )}
            </div>
          )}

          {/* Working Manual Parametric Fallback Builders */}
          <div className="border-t border-[#2e323e] pt-3 space-y-2">
            <div className="flex items-center gap-1.5 text-gray-400 font-medium">
              <Wrench className="w-3.5 h-3.5" />
              <span>Offline Parametric Assembly Builders (Instant Local Alternative)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MANUAL_FALLBACKS.map((fb) => (
                <button
                  key={fb.id}
                  onClick={() => handleManualBuild(fb.id)}
                  className="min-h-[36px] px-3 rounded-lg bg-[#252832] hover:bg-[#323644] border border-[#343846] text-gray-200"
                >
                  Build {fb.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#2e323e] flex items-center justify-end gap-2 bg-[#16181d]">
          <button
            onClick={() => store.setActiveModal(null)}
            className="min-h-[42px] px-4 rounded-xl bg-[#252832] hover:bg-[#323644] text-xs font-medium text-gray-200"
          >
            Cancel
          </button>
          <button
            disabled={loading || (tab !== 'enhance' && tab !== 'image-to-3d' && !prompt.trim())}
            onClick={handleGenerate}
            className="min-h-[42px] px-5 rounded-xl bg-[#eb7a26] hover:bg-[#d96b1a] disabled:opacity-45 text-xs font-semibold text-white flex items-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            <span>{loading ? 'Synthesizing 3D...' : tab === 'enhance' ? 'Enhance Selected' : 'Generate 3D Model'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
