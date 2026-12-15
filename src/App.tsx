import React, { Component, Suspense, lazy, useEffect, useState } from 'react';
import { TopMenuBar } from './components/TopMenuBar';
import { LeftToolShelf } from './components/LeftToolShelf';
import { Viewport3D, viewportBridge } from './components/Viewport3D';
import { RightInspector } from './components/RightInspector';
import { TimelineBar } from './components/TimelineBar';
import { MobileStudioUI } from './components/MobileStudioUI';
import { useStudioStore } from './store/useStudioStore';
import { saveProjectToIndexedDB } from './utils/projectStorage';

// Lazy-load secondary overlay modules so startup bundle evaluation stays resilient
const AIStudioModal = lazy(() =>
  import('./components/AIStudioModal').then((m) => ({ default: m.AIStudioModal }))
);
const AIAssistantDrawer = lazy(() =>
  import('./components/AIAssistantDrawer').then((m) => ({ default: m.AIAssistantDrawer }))
);
const StudioModals = lazy(() =>
  import('./components/StudioModals').then((m) => ({ default: m.StudioModals }))
);

interface ErrorBoundaryProps {
  name?: string;
  compact?: boolean;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class StudioErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`[StudioErrorBoundary:${this.props.name || 'Root'}]`, error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      if (this.props.compact) {
        return (
          <div className="w-full h-full min-h-[120px] bg-[#17191e] border border-[#323642] text-gray-200 flex flex-col items-center justify-center p-4 text-center gap-2">
            <div className="text-xs font-semibold text-amber-400">
              {this.props.name || 'Panel'} encountered an error
            </div>
            <p className="text-[11px] text-gray-400 max-w-xs break-words">
              {this.state.error.message || 'Render error'}
            </p>
            <div className="flex gap-2">
              <button
                onClick={this.handleReset}
                className="px-3 py-1.5 rounded-lg bg-[#eb7a26] text-white text-xs font-semibold"
              >
                Retry
              </button>
              <button
                onClick={() => window.location.reload()}
                className="px-3 py-1.5 rounded-lg bg-[#262933] text-gray-200 text-xs"
              >
                Reload
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="fixed inset-0 w-full h-full bg-[#141518] text-gray-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#1b1d23] border border-[#323642] rounded-2xl p-5 space-y-3 shadow-2xl">
            <div className="text-sm font-semibold text-amber-400">
              3D Studio Recovery ({this.props.name || 'Application'})
            </div>
            <p className="text-xs text-gray-300 break-words leading-relaxed">
              {this.state.error.message || 'An unexpected rendering error occurred.'}
            </p>
            <div className="flex gap-2 pt-1">
              <button
                onClick={this.handleReset}
                className="px-4 py-2 rounded-lg bg-[#eb7a26] text-white text-xs font-semibold"
              >
                Retry View
              </button>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-lg bg-[#262933] text-gray-200 text-xs font-medium"
              >
                Reload Studio
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function getIsCompactViewport(): boolean {
  try {
    return typeof window !== 'undefined' ? window.innerWidth < 1024 : false;
  } catch {
    return false;
  }
}

export default function App() {
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(getIsCompactViewport);

  const forceMobilePreview = useStudioStore((s) => s.forceMobilePreview);
  const statusToast = useStudioStore((s) => s.statusToast);
  const setStatusToast = useStudioStore((s) => s.setStatusToast);
  const activeModal = useStudioStore((s) => s.activeModal);
  const aiAssistantOpen = useStudioStore((s) => s.aiAssistantOpen);

  // Track responsive mobile vs desktop breakpoint
  useEffect(() => {
    const onResize = () => {
      setIsCompactViewport(getIsCompactViewport());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Auto-dismiss status toast
  useEffect(() => {
    if (!statusToast) return;
    const t = setTimeout(() => setStatusToast(null), 2800);
    return () => clearTimeout(t);
  }, [statusToast, setStatusToast]);

  // IndexedDB Autosave every 25 seconds when dirty
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const st = useStudioStore.getState();
        if (!st.dirty) return;
        const thumb =
          viewportBridge.captureRender?.({
            width: 240,
            height: 150,
            format: 'jpeg',
            quality: 0.7,
          }) || undefined;
        const rec = st.exportProjectRecord(thumb);
        await saveProjectToIndexedDB(rec);
        st.markSaved();
      } catch {
        // Ignore silent autosave failures in restricted environments
      }
    }, 25000);
    return () => clearInterval(interval);
  }, []);

  // Global Blender-inspired keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const st = useStudioStore.getState();
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        st.undo();
        return;
      }
      if (ctrl && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        st.redo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const thumb =
          viewportBridge.captureRender?.({
            width: 320,
            height: 200,
            format: 'jpeg',
            quality: 0.75,
          }) || undefined;
        const rec = st.exportProjectRecord(thumb);
        saveProjectToIndexedDB(rec)
          .then(() => {
            st.markSaved();
            st.setStatusToast(`Saved "${rec.name}"`);
          })
          .catch(() => st.setStatusToast('Save failed'));
        return;
      }

      if (e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        st.duplicateSelected();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (st.interactionMode === 'edit') st.editDeleteGeometry();
        else st.deleteSelected();
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        st.setIsPlaying(!st.isPlaying);
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        st.setInteractionMode(st.interactionMode === 'object' ? 'edit' : 'object');
        return;
      }

      if (ctrl || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 'q') st.setActiveTool('select');
      else if (k === 'g') st.setActiveTool('move');
      else if (k === 'r') st.setActiveTool('rotate');
      else if (k === 's') st.setActiveTool('scale');
      else if (k === 't') st.setActiveTool('transform');
      else if (k === 'm') st.setActiveTool('measure');
      else if (k === 'f') viewportBridge.focusSelected?.();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showMobileUI = isCompactViewport || forceMobilePreview;

  return (
    <StudioErrorBoundary name="Studio Root">
      <div className="fixed inset-0 w-full h-full bg-[#141518] text-gray-100 overflow-hidden select-none">
        {showMobileUI ? (
          <StudioErrorBoundary name="Mobile Workspace">
            <MobileStudioUI />
          </StudioErrorBoundary>
        ) : (
          <div className="w-full h-full flex flex-col overflow-hidden">
            <StudioErrorBoundary name="Top Menu" compact>
              <TopMenuBar />
            </StudioErrorBoundary>
            <div className="flex-1 min-h-0 flex overflow-hidden">
              <StudioErrorBoundary name="Tool Shelf" compact>
                <LeftToolShelf />
              </StudioErrorBoundary>
              <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
                <div className="flex-1 min-h-0 relative">
                  <StudioErrorBoundary name="3D Viewport" compact>
                    <Viewport3D />
                  </StudioErrorBoundary>
                </div>
                <StudioErrorBoundary name="Timeline" compact>
                  <TimelineBar />
                </StudioErrorBoundary>
              </main>
              <StudioErrorBoundary name="Inspector" compact>
                <RightInspector />
              </StudioErrorBoundary>
            </div>
          </div>
        )}

        {/* Lazy-mounted Overlays & Studio Modals isolated in their own error boundaries */}
        {activeModal === 'ai_studio' && (
          <StudioErrorBoundary name="AI Studio" compact>
            <Suspense fallback={null}>
              <AIStudioModal />
            </Suspense>
          </StudioErrorBoundary>
        )}
        {aiAssistantOpen && (
          <StudioErrorBoundary name="AI Assistant" compact>
            <Suspense fallback={null}>
              <AIAssistantDrawer />
            </Suspense>
          </StudioErrorBoundary>
        )}
        {activeModal !== null && activeModal !== 'ai_studio' && (
          <StudioErrorBoundary name="Studio Modal" compact>
            <Suspense fallback={null}>
              <StudioModals />
            </Suspense>
          </StudioErrorBoundary>
        )}

        {/* Transient Status Toast */}
        {statusToast && (
          <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] pointer-events-none">
            <div className="bg-[#1b1d23]/95 border border-[#eb7a26]/60 text-white text-xs font-medium px-3.5 py-2 rounded-xl shadow-2xl">
              {statusToast}
            </div>
          </div>
        )}
      </div>
    </StudioErrorBoundary>
  );
}
