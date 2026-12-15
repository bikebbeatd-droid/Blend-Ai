import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  KeyRound,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';

export const TimelineBar: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [height, setHeight] = useState(146);

  const store = useStudioStore();
  const totalFrames = Math.max(2, store.endFrame - store.startFrame + 1);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;
    const onMove = (mv: MouseEvent) => {
      setHeight(Math.min(280, Math.max(96, startH + (startY - mv.clientY))));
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
      <div className="h-8 bg-[#1b1d23] border-t border-[#2e323e] px-3 flex items-center justify-between shrink-0 z-20">
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => store.setIsPlaying(!store.isPlaying)}
            className="p-1 rounded bg-[#262933] text-gray-200 hover:text-white"
          >
            {store.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <span className="font-mono-num text-gray-300">
            Frame {store.currentFrame} / {store.endFrame}
          </span>
        </div>
        <button
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-1 text-xs text-gray-400 hover:text-white"
        >
          <ChevronUp className="w-3.5 h-3.5" />
          <span>Timeline</span>
        </button>
      </div>
    );
  }

  return (
    <section
      style={{ height }}
      className="bg-[#1b1d23] border-t border-[#2e323e] flex flex-col shrink-0 z-20"
    >
      {/* Top Drag Resize Handle */}
      <div
        onMouseDown={startResize}
        className="h-1 hover:bg-[#eb7a26] cursor-row-resize transition-colors shrink-0"
      />

      {/* Playback & Keyframe Control Bar */}
      <div className="px-3 py-1.5 border-b border-[#2a2e39] flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              store.setIsPlaying(false);
              store.setCurrentFrame(store.startFrame);
            }}
            className="p-1.5 rounded bg-[#262933] hover:bg-[#323644] text-gray-300"
            title="Jump to Start"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => store.setIsPlaying(!store.isPlaying)}
            className={`p-1.5 rounded text-white ${
              store.isPlaying ? 'bg-[#eb7a26]' : 'bg-[#262933] hover:bg-[#323644]'
            }`}
            title="Play / Pause (Space)"
          >
            {store.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => {
              store.setIsPlaying(false);
              store.setCurrentFrame(store.startFrame);
            }}
            className="p-1.5 rounded bg-[#262933] hover:bg-[#323644] text-gray-300"
            title="Stop"
          >
            <Square className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => store.setLoopAnimation(!store.loopAnimation)}
            className={`p-1.5 rounded border ${
              store.loopAnimation
                ? 'bg-[#eb7a26]/20 border-[#eb7a26] text-amber-300'
                : 'bg-[#262933] border-[#343846] text-gray-400'
            }`}
            title="Loop Playback"
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          <div className="ml-2 flex items-center gap-1.5 border-l border-[#2e323e] pl-2">
            <button
              onClick={() => store.insertKeyframe()}
              disabled={!store.activeObjectId}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#eb7a26]/20 hover:bg-[#eb7a26]/30 border border-[#eb7a26]/60 text-amber-300 text-xs disabled:opacity-40"
              title="Insert Keyframe (I)"
            >
              <KeyRound className="w-3 h-3" />
              <span>Keyframe</span>
            </button>
            {store.activeObjectId && (
              <button
                onClick={() => store.addQuickRotationAnimation(store.activeObjectId!, 'rotate_y', store.endFrame)}
                className="px-2 py-1 rounded bg-[#262933] hover:bg-[#323644] text-xs text-gray-200 border border-[#343846]"
              >
                Auto Spin
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono-num">
          <label className="flex items-center gap-1 text-gray-400">
            <span>FPS</span>
            <select
              value={store.fps}
              onChange={(e) => store.setFps(parseInt(e.target.value, 10))}
              className="bg-[#141518] border border-[#323642] rounded px-1.5 py-0.5 text-white"
            >
              <option value={24}>24</option>
              <option value={30}>30</option>
              <option value={60}>60</option>
            </select>
          </label>
          <label className="flex items-center gap-1 text-gray-400">
            <span>Cur</span>
            <input
              type="number"
              value={store.currentFrame}
              onChange={(e) => store.setCurrentFrame(parseInt(e.target.value, 10) || 1)}
              className="w-12 bg-[#141518] border border-[#323642] rounded px-1.5 py-0.5 text-white"
            />
          </label>
          <label className="flex items-center gap-1 text-gray-400">
            <span>End</span>
            <input
              type="number"
              value={store.endFrame}
              onChange={(e) => store.setFrameRange(store.startFrame, parseInt(e.target.value, 10) || 120)}
              className="w-14 bg-[#141518] border border-[#323642] rounded px-1.5 py-0.5 text-white"
            />
          </label>
          <button
            onClick={() => setCollapsed(true)}
            className="p-1 text-gray-400 hover:text-white"
            title="Collapse Timeline"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrub Ruler & Dope Sheet Tracks */}
      <div className="flex-1 flex flex-col overflow-hidden bg-[#15171c]">
        {/* Interactive Scrubber */}
        <div className="px-3 py-1.5 border-b border-[#262a34] flex items-center gap-3">
          <span className="text-[10px] font-mono-num text-gray-400 w-28 shrink-0">Dope Sheet</span>
          <input
            type="range"
            min={store.startFrame}
            max={store.endFrame}
            value={store.currentFrame}
            onChange={(e) => store.setCurrentFrame(parseInt(e.target.value, 10))}
            className="flex-1"
          />
        </div>

        {/* Object Keyframe Rows */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#22252f]">
          {store.tracks.length === 0 ? (
            <div className="px-4 py-3 text-xs text-gray-500">
              Select an object and click <span className="text-amber-400">Keyframe</span> or{' '}
              <span className="text-gray-300">Auto Spin</span> to animate Position, Rotation, Scale, or Bones.
            </div>
          ) : (
            store.tracks.map((track) => {
              const obj = store.objects.find((o) => o.id === track.objectId);
              return (
                <div key={track.objectId} className="flex items-center px-3 py-1.5 gap-3">
                  <div className="w-28 shrink-0 text-xs text-gray-300 truncate">
                    {obj?.name || 'Object'}
                  </div>
                  <div className="relative flex-1 h-5 bg-[#1b1e26] rounded border border-[#2a2e39]">
                    {/* Playhead indicator */}
                    <div
                      style={{
                        left: `${((store.currentFrame - store.startFrame) / Math.max(1, totalFrames - 1)) * 100}%`,
                      }}
                      className="absolute top-0 bottom-0 w-0.5 bg-blue-500 pointer-events-none"
                    />
                    {track.keyframes.map((kf) => {
                      const pct =
                        ((kf.frame - store.startFrame) / Math.max(1, totalFrames - 1)) * 100;
                      return (
                        <button
                          key={kf.frame}
                          onClick={() => store.setCurrentFrame(kf.frame)}
                          onDoubleClick={() => store.deleteKeyframe(track.objectId, kf.frame)}
                          style={{ left: `${pct}%` }}
                          title={`Frame ${kf.frame} (click to jump, double-click to delete)`}
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 bg-[#eb7a26] border border-amber-200 hover:scale-125 transition-transform"
                        />
                      );
                    })}
                  </div>
                  <button
                    onClick={() =>
                      track.keyframes.forEach((k) => store.deleteKeyframe(track.objectId, k.frame))
                    }
                    className="p-1 text-gray-500 hover:text-red-400"
                    title="Clear Track"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
};
