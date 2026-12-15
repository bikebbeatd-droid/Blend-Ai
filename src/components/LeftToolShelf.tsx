import React from 'react';
import {
  ArrowUpRight,
  BoxSelect,
  Compass,
  Expand,
  Maximize2,
  MousePointer2,
  Move,
  Paintbrush,
  RotateCw,
  Ruler,
  Scissors,
  Slice,
  SquareDot,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import type { ActiveTool, SculptBrushType } from '../types/studio';

const TOOLS: Array<{
  id: ActiveTool;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'select', label: 'Select', shortcut: 'Q', icon: MousePointer2 },
  { id: 'move', label: 'Move', shortcut: 'G', icon: Move },
  { id: 'rotate', label: 'Rotate', shortcut: 'R', icon: RotateCw },
  { id: 'scale', label: 'Scale', shortcut: 'S', icon: Maximize2 },
  { id: 'transform', label: 'Transform', shortcut: 'T', icon: Compass },
  { id: 'extrude', label: 'Extrude', shortcut: 'E', icon: ArrowUpRight },
  { id: 'inset', label: 'Inset', shortcut: 'I', icon: SquareDot },
  { id: 'loopcut', label: 'Loop Cut', shortcut: 'Ctrl+R', icon: Slice },
  { id: 'knife', label: 'Knife', shortcut: 'K', icon: Scissors },
  { id: 'bevel', label: 'Bevel', shortcut: 'Ctrl+B', icon: BoxSelect },
  { id: 'sculpt', label: 'Sculpt', shortcut: 'Shift+S', icon: Paintbrush },
  { id: 'measure', label: 'Measure', shortcut: 'M', icon: Ruler },
];

const SCULPT_BRUSHES: Array<{ id: SculptBrushType; label: string }> = [
  { id: 'draw', label: 'Draw' },
  { id: 'smooth', label: 'Smooth' },
  { id: 'grab', label: 'Grab' },
  { id: 'inflate', label: 'Inflate' },
  { id: 'flatten', label: 'Flatten' },
  { id: 'crease', label: 'Crease' },
  { id: 'pinch', label: 'Pinch' },
  { id: 'clay', label: 'Clay' },
];

export const LeftToolShelf: React.FC = () => {
  const activeTool = useStudioStore((s) => s.activeTool);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const interactionMode = useStudioStore((s) => s.interactionMode);
  const editSubMode = useStudioStore((s) => s.editSubMode);
  const setEditSubMode = useStudioStore((s) => s.setEditSubMode);
  const sculptSettings = useStudioStore((s) => s.sculptSettings);
  const updateSculptSettings = useStudioStore((s) => s.updateSculptSettings);
  const store = useStudioStore();

  const handleToolClick = (toolId: ActiveTool) => {
    setActiveTool(toolId);
    // Execute immediate modeling action if user clicks an Edit operator directly
    if (toolId === 'extrude') store.editExtrude(0.35);
    else if (toolId === 'inset') store.editInset(0.25);
    else if (toolId === 'loopcut') store.editLoopCut('y');
    else if (toolId === 'knife') store.editKnifeCut();
    else if (toolId === 'bevel') store.editBevel(0.14);
  };

  return (
    <aside className="flex h-full shrink-0 z-20">
      {/* Primary Vertical Icon Toolbar */}
      <div className="w-11 bg-[#1b1d23] border-r border-[#2e323e] flex flex-col items-center py-2 gap-1 overflow-y-auto">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              onClick={() => handleToolClick(tool.id)}
              title={`${tool.label} (${tool.shortcut})`}
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${
                isActive
                  ? 'bg-[#eb7a26] text-white'
                  : 'text-gray-400 hover:bg-[#2a2d37] hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      {/* Contextual Secondary Drawer for Edit Mode or Sculpt Mode */}
      {interactionMode === 'edit' && (
        <div className="w-48 bg-[#1e2027] border-r border-[#2e323e] p-2.5 flex flex-col gap-3 overflow-y-auto">
          <div>
            <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Selection Mode</div>
            <div className="grid grid-cols-3 gap-1 bg-[#141518] p-1 rounded border border-[#2e323e]">
              {(['vertex', 'edge', 'face'] as const).map((sub) => (
                <button
                  key={sub}
                  onClick={() => setEditSubMode(sub)}
                  className={`py-1 rounded text-[11px] font-medium capitalize transition-colors ${
                    editSubMode === sub
                      ? 'bg-[#eb7a26] text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
            <div className="mt-1.5 text-[10px] font-mono-num text-gray-400">
              {editSubMode === 'vertex' && `${store.selectedVertices.length} vertices selected`}
              {editSubMode === 'edge' && `${store.selectedEdges.length} edges selected`}
              {editSubMode === 'face' && `${store.selectedFaces.length} faces selected`}
            </div>
          </div>

          <div className="border-t border-[#2e323e] pt-2.5">
            <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Geometry Operators</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => store.editExtrude(0.35)}
                className="px-2 py-1.5 rounded bg-[#262933] hover:bg-[#323644] text-xs text-gray-200 border border-[#343846]"
              >
                Extrude
              </button>
              <button
                onClick={() => store.editInset(0.25)}
                className="px-2 py-1.5 rounded bg-[#262933] hover:bg-[#323644] text-xs text-gray-200 border border-[#343846]"
              >
                Inset
              </button>
              <button
                onClick={() => store.editBevel(0.14)}
                className="px-2 py-1.5 rounded bg-[#262933] hover:bg-[#323644] text-xs text-gray-200 border border-[#343846]"
              >
                Bevel
              </button>
              <button
                onClick={() => store.editSubdivide()}
                className="px-2 py-1.5 rounded bg-[#262933] hover:bg-[#323644] text-xs text-gray-200 border border-[#343846]"
              >
                Subdivide
              </button>
              <button
                onClick={() => store.editLoopCut('y')}
                className="px-2 py-1.5 rounded bg-[#262933] hover:bg-[#323644] text-xs text-gray-200 border border-[#343846]"
              >
                Loop Cut Y
              </button>
              <button
                onClick={() => store.editKnifeCut()}
                className="px-2 py-1.5 rounded bg-[#262933] hover:bg-[#323644] text-xs text-gray-200 border border-[#343846]"
              >
                Knife Slice
              </button>
              <button
                onClick={() => store.editMergeVertices()}
                className="px-2 py-1.5 rounded bg-[#262933] hover:bg-[#323644] text-xs text-gray-200 border border-[#343846]"
              >
                Merge
              </button>
              <button
                onClick={() => store.editDeleteGeometry()}
                className="px-2 py-1.5 rounded bg-red-950/60 hover:bg-red-900/70 text-xs text-red-200 border border-red-800/60"
              >
                Delete
              </button>
            </div>
          </div>

          <div className="border-t border-[#2e323e] pt-2.5">
            <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Nudge Selection</div>
            <div className="grid grid-cols-3 gap-1">
              {(['X+', 'X-', 'Y+', 'Y-', 'Z+', 'Z-'] as const).map((dir) => {
                const step = 0.2;
                const d: [number, number, number] =
                  dir === 'X+'
                    ? [step, 0, 0]
                    : dir === 'X-'
                      ? [-step, 0, 0]
                      : dir === 'Y+'
                        ? [0, step, 0]
                        : dir === 'Y-'
                          ? [0, -step, 0]
                          : dir === 'Z+'
                            ? [0, 0, step]
                            : [0, 0, -step];
                return (
                  <button
                    key={dir}
                    onClick={() => store.editTransformSelection(d)}
                    className="py-1 rounded bg-[#262933] hover:bg-[#323644] text-[11px] font-mono-num text-gray-200 border border-[#343846]"
                  >
                    {dir}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-1 mt-1.5">
              <button
                onClick={() => store.editTransformSelection([0, 0, 0], [1.15, 1.15, 1.15])}
                className="py-1 rounded bg-[#262933] hover:bg-[#323644] text-[11px] text-gray-200 border border-[#343846]"
              >
                Scale +15%
              </button>
              <button
                onClick={() => store.editTransformSelection([0, 0, 0], [0.85, 0.85, 0.85])}
                className="py-1 rounded bg-[#262933] hover:bg-[#323644] text-[11px] text-gray-200 border border-[#343846]"
              >
                Scale -15%
              </button>
            </div>
          </div>
        </div>
      )}

      {interactionMode === 'sculpt' && (
        <div className="w-48 bg-[#1e2027] border-r border-[#2e323e] p-2.5 flex flex-col gap-3 overflow-y-auto">
          <div>
            <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Sculpt Brushes</div>
            <div className="grid grid-cols-2 gap-1">
              {SCULPT_BRUSHES.map((b) => (
                <button
                  key={b.id}
                  onClick={() => updateSculptSettings({ brush: b.id })}
                  className={`px-2 py-1.5 rounded text-xs font-medium transition-colors border ${
                    sculptSettings.brush === b.id
                      ? 'bg-[#eb7a26] border-[#eb7a26] text-white'
                      : 'bg-[#262933] border-[#343846] text-gray-300 hover:text-white'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#2e323e] pt-2.5 space-y-2">
            <div>
              <div className="flex justify-between text-[11px] text-gray-300 mb-1">
                <span>Radius</span>
                <span className="font-mono-num">{sculptSettings.radius.toFixed(2)} m</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.5}
                step={0.05}
                value={sculptSettings.radius}
                onChange={(e) => updateSculptSettings({ radius: parseFloat(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-gray-300 mb-1">
                <span>Strength</span>
                <span className="font-mono-num">{sculptSettings.strength.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1.0}
                step={0.05}
                value={sculptSettings.strength}
                onChange={(e) => updateSculptSettings({ strength: parseFloat(e.target.value) })}
                className="w-full"
              />
            </div>

            <label className="flex items-center justify-between text-xs text-gray-300 pt-1">
              <span>Invert Direction (-)</span>
              <input
                type="checkbox"
                checked={sculptSettings.invert}
                onChange={(e) => updateSculptSettings({ invert: e.target.checked })}
              />
            </label>
          </div>

          <div className="border-t border-[#2e323e] pt-2.5">
            <div className="text-[11px] font-semibold text-gray-400 mb-1.5">Mirror Symmetry</div>
            <div className="grid grid-cols-3 gap-1">
              {(['X', 'Y', 'Z'] as const).map((ax) => {
                const key = `symmetry${ax}` as 'symmetryX' | 'symmetryY' | 'symmetryZ';
                const active = sculptSettings[key];
                return (
                  <button
                    key={ax}
                    onClick={() => updateSculptSettings({ [key]: !active })}
                    className={`py-1 rounded text-xs font-mono-num border ${
                      active
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-[#262933] border-[#343846] text-gray-400'
                    }`}
                  >
                    {ax}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            onClick={() => store.subdivideForSculpt()}
            className="mt-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded bg-[#262933] hover:bg-[#323644] text-xs font-medium text-amber-300 border border-[#3b4052]"
          >
            <Expand className="w-3.5 h-3.5" />
            <span>Subdivide Mesh</span>
          </button>
        </div>
      )}
    </aside>
  );
};
