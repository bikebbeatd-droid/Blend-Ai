import React, { useState } from 'react';
import { Bot, Loader2, Send, Sparkles, X } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import type { AIAssistantAction, EnvironmentPreset, LightType, MaterialPreset, ModifierType, PrimitiveType } from '../types/studio';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  executedActions?: string[];
  isError?: boolean;
}

const STARTER_COMMANDS = [
  'Create a red sports car',
  'Make the object metallic',
  'Add a camera',
  'Create a sunset environment',
  'Animate this object rotating',
  'Explain how to model a house',
];

export const AIAssistantDrawer: React.FC = () => {
  const store = useStudioStore();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Ask me to create 3D models, change materials, set up lighting/cameras, animate objects, or guide your modeling workflow.',
    },
  ]);

  if (!store.aiAssistantOpen) return null;

  const executeActions = async (actions: AIAssistantAction[]): Promise<string[]> => {
    const executed: string[] = [];
    for (const act of actions) {
      const p = act.payload || {};
      try {
        if (act.type === 'generate_3d_model' && typeof p.prompt === 'string') {
          const r = await fetch('/api/ai/generate-3d', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: p.prompt, mode: 'text-to-3d', detailLevel: 'high' }),
          });
          const d = await r.json();
          if (r.ok && d.ok && d.blueprint) {
            store.insertBlueprint(d.blueprint);
            executed.push(`Generated 3D: ${d.blueprint.title}`);
          }
        } else if (act.type === 'add_primitive') {
          const prim = (p.primitive as PrimitiveType) || 'cube';
          store.addPrimitive(prim, { name: p.name as string | undefined });
          executed.push(`Added ${prim}`);
        } else if (act.type === 'update_material') {
          const targetId = store.activeObjectId || store.objects.find((o) => o.type === 'mesh')?.id;
          if (targetId) {
            if (p.preset) store.applyMaterialPreset(targetId, p.preset as MaterialPreset);
            const patch: Record<string, unknown> = {};
            if (p.color) patch.color = p.color;
            if (typeof p.metalness === 'number') patch.metalness = p.metalness;
            if (typeof p.roughness === 'number') patch.roughness = p.roughness;
            if (typeof p.opacity === 'number') patch.opacity = p.opacity;
            if (typeof p.transparent === 'boolean') patch.transparent = p.transparent;
            if (typeof p.transmission === 'number') patch.transmission = p.transmission;
            if (Object.keys(patch).length > 0) store.updateObjectMaterial(targetId, patch);
            executed.push(act.label || 'Updated Material');
          }
        } else if (act.type === 'add_light') {
          store.addLight(((p.lightType as LightType) || 'point'), {
            color: p.color as string | undefined,
            intensity: typeof p.intensity === 'number' ? p.intensity : undefined,
          });
          executed.push(act.label || 'Added Light');
        } else if (act.type === 'add_camera') {
          store.addCamera(p.name as string | undefined);
          executed.push('Added Camera');
        } else if (act.type === 'set_environment') {
          const env = (p.environmentPreset as EnvironmentPreset) || 'sunset';
          store.setEnvironmentPreset(env);
          executed.push(`Environment: ${env}`);
        } else if (act.type === 'animate_object') {
          const targetId = store.activeObjectId || store.objects.find((o) => o.type === 'mesh')?.id;
          if (targetId) {
            const animType = (p.animationType as 'rotate_y' | 'bounce' | 'orbit') || 'rotate_y';
            store.addQuickRotationAnimation(
              targetId,
              animType,
              typeof p.durationFrames === 'number' ? p.durationFrames : 120
            );
            executed.push(`Animated (${animType})`);
          }
        } else if (act.type === 'apply_modifier') {
          const targetId = store.activeObjectId || store.objects.find((o) => o.type === 'mesh')?.id;
          if (targetId && p.modifierType) {
            store.addModifier(targetId, p.modifierType as ModifierType);
            executed.push(`Added ${String(p.modifierType)} modifier`);
          }
        }
      } catch (err) {
        console.warn('Action execution error:', err);
      }
    }
    return executed;
  };

  const sendPrompt = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || loading) return;
    if (!textOverride) setInput('');

    const nextHistory: ChatMessage[] = [...messages, { role: 'user', text }];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const sceneContext = {
        projectName: store.projectName,
        mode: store.interactionMode,
        activeObjectId: store.activeObjectId,
        environment: store.environment.preset,
        objects: store.objects.map((o) => ({
          id: o.id,
          name: o.name,
          type: o.type,
          materialColor: o.material?.color,
        })),
      };

      const resp = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          sceneContext,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await resp.json();

      if (!resp.ok || !data.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.error || 'AI Assistant could not reach Gemini API.',
            isError: true,
          },
        ]);
        return;
      }

      const actions: AIAssistantAction[] = Array.isArray(data.actions) ? data.actions : [];
      const executed = actions.length > 0 ? await executeActions(actions) : [];

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply,
          executedActions: executed,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Network error.',
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-96 bg-[#1b1d23] border-l border-[#323642] shadow-2xl flex flex-col">
      <div className="px-4 py-3 border-b border-[#2e323e] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-semibold text-white">AI Modeling Assistant</span>
        </div>
        <button
          onClick={() => store.setAiAssistantOpen(false)}
          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-gray-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Starter Commands */}
      <div className="px-3 py-2 border-b border-[#2a2e39] flex gap-1.5 overflow-x-auto">
        {STARTER_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            onClick={() => sendPrompt(cmd)}
            className="px-2.5 py-1.5 rounded-lg bg-[#252832] hover:bg-[#323644] border border-[#343846] text-[11px] text-gray-200 whitespace-nowrap shrink-0"
          >
            {cmd}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`rounded-xl p-3 ${
              m.role === 'user'
                ? 'bg-[#eb7a26]/20 border border-[#eb7a26]/40 text-white ml-6'
                : m.isError
                  ? 'bg-red-950/40 border border-red-800/50 text-red-200 mr-4'
                  : 'bg-[#141518] border border-[#2e323e] text-gray-200 mr-4'
            }`}
          >
            <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>
            {m.executedActions && m.executedActions.length > 0 && (
              <div className="mt-2 pt-2 border-t border-[#2e323e] flex flex-wrap gap-1.5 text-[11px] text-amber-300">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{m.executedActions.join(' · ')}</span>
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-gray-400 px-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#eb7a26]" />
            <span>Thinking & updating scene...</span>
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt();
        }}
        className="p-3 pb-safe border-t border-[#2e323e] flex gap-2 bg-[#16181d]"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask AI to build, texture, light, animate..."
          className="flex-1 min-h-[42px] bg-[#141518] border border-[#323642] rounded-xl px-3 text-xs text-white outline-none focus:border-[#eb7a26]"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="min-w-[44px] min-h-[42px] rounded-xl bg-[#eb7a26] hover:bg-[#d96b1a] disabled:opacity-45 text-white flex items-center justify-center"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
