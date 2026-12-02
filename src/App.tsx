import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AboutModal } from './components/AboutModal.tsx';
import { CanvasViewport } from './components/CanvasViewport.tsx';
import { ExportModal } from './components/ExportModal.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { MacroPreviewPane } from './components/MacroPreviewPane.tsx';
import { ProjectLibraryModal } from './components/ProjectLibraryModal.tsx';
import { ShortcutsModal } from './components/ShortcutsModal.tsx';
import { ToolRail } from './components/ToolRail.tsx';
import { TopBar } from './components/TopBar.tsx';
import { resolveTiling } from './engine/tilingResolver.ts';
import { normalizeImportedConfig } from './storage/jsonIO.ts';
import {
  createProjectId,
  generateProjectThumbnail,
  getProjectCategoryLabel,
  loadAutosaveDraft,
  saveAutosaveDraft,
  saveProject,
} from './storage/projectDb.ts';
import {
  INITIAL_PATTERN_CONFIG,
  PatternStoreProvider,
  usePatternStore,
} from './store/usePatternStore.ts';
import type { Bounds2D } from './types/pattern.ts';

const DEFAULT_BOUNDS: Bounds2D = {
  minX: -600,
  minY: -450,
  maxX: 600,
  maxY: 450,
};

const StudioWorkspace: React.FC = () => {
  const { state, dispatch } = usePatternStore();
  const [viewportBounds, setViewportBounds] = useState<Bounds2D>(DEFAULT_BOUNDS);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const hydratedRef = useRef(false);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Connect silent desktop server lifecycle heartbeat when launched via Launch_PatternStudio
  useEffect(() => {
    const isDev = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV;
    if (isDev) return;
    let source: EventSource | null = null;
    let cancelled = false;

    const connect = async () => {
      try {
        const res = await fetch('/__app-ping', { cache: 'no-store' });
        if (cancelled || res.headers.get('x-pattern-studio-desktop') !== '1') return;
        source = new EventSource('/__app-heartbeat');
      } catch {
        // Standalone web hosting without desktop server; nothing to track
      }
    };

    const handleBeforeUnload = () => {
      source?.close();
      source = null;
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/__app-close');
      }
    };

    void connect();
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      cancelled = true;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      source?.close();
    };
  }, []);

  // Restore last autosave draft from IndexedDB on initial startup
  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      try {
        const draft = await loadAutosaveDraft();
        if (!cancelled && draft?.config) {
          const normalized = normalizeImportedConfig(
            draft.config,
            INITIAL_PATTERN_CONFIG
          );
          dispatch({
            type: 'LOAD_PROJECT',
            projectId: draft.projectId,
            name: draft.projectName || 'Novo Pattern',
            config: normalized,
            markClean: Boolean(draft.projectId),
          });
        }
      } catch {
        // Ignore IndexedDB unavailability in restricted environments
      } finally {
        if (!cancelled) {
          hydratedRef.current = true;
        }
      }
    };
    void restore();
    return () => {
      cancelled = true;
    };
  }, [dispatch]);

  // Continuous debounced autosave (1.2s after any config change)
  useEffect(() => {
    if (!hydratedRef.current) return;
    const timer = setTimeout(() => {
      void saveAutosaveDraft({
        id: 'current-draft',
        projectId: state.currentProjectId,
        projectName: state.currentProjectName,
        updatedAt: Date.now(),
        config: state.config,
      }).catch(() => undefined);
    }, 1200);
    return () => clearTimeout(timer);
  }, [state.config, state.currentProjectId, state.currentProjectName]);

  const handleQuickSave = useCallback(async () => {
    try {
      const id = state.currentProjectId ?? createProjectId();
      const name = state.currentProjectName.trim() || 'Novo Pattern';
      const now = Date.now();
      const thumbnailDataUrl = await generateProjectThumbnail(state.config);

      await saveProject({
        id,
        name,
        createdAt: now,
        updatedAt: now,
        thumbnailDataUrl,
        categoryLabel: getProjectCategoryLabel(state.config),
        layerCount: state.config.layers.length,
        config: JSON.parse(JSON.stringify(state.config)),
      });

      dispatch({
        type: 'SET_PROJECT_META',
        projectId: id,
        name,
        isDirty: false,
      });
      notify(`Projeto "${name}" salvo na biblioteca!`);
    } catch {
      notify('Erro ao salvar projeto na biblioteca local.');
    }
  }, [state.config, state.currentProjectId, state.currentProjectName, dispatch, notify]);

  const tiling = useMemo(
    () => resolveTiling(state.config, viewportBounds),
    [state.config, viewportBounds]
  );

  return (
    <div className="studio-shell">
      <TopBar
        tilingDescription={tiling.description ?? 'Pattern Studio'}
        slotCount={tiling.slots.length}
        isPeriodic={tiling.isPeriodic}
        onOpenAbout={() => setIsAboutOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
        onOpenLibrary={() => setIsLibraryOpen(true)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onQuickSave={() => void handleQuickSave()}
      />

      <div className="studio-workspace">
        <ToolRail slots={tiling.slots} />
        <div className="canvas-split-container">
          <CanvasViewport
            tiling={tiling}
            onViewportBoundsChange={setViewportBounds}
            onQuickSave={() => void handleQuickSave()}
          />
          {state.view.splitView && <MacroPreviewPane />}
        </div>
        <InspectorPanel
          slots={tiling.slots}
          isPeriodic={tiling.isPeriodic}
          tilingDescription={tiling.description ?? 'Pattern Studio'}
        />
      </div>

      {isExportOpen && (
        <ExportModal
          slots={tiling.slots}
          isPeriodic={tiling.isPeriodic}
          onClose={() => setIsExportOpen(false)}
        />
      )}

      {isLibraryOpen && (
        <ProjectLibraryModal
          onClose={() => setIsLibraryOpen(false)}
          onNotify={notify}
        />
      )}

      {isShortcutsOpen && (
        <ShortcutsModal onClose={() => setIsShortcutsOpen(false)} />
      )}

      {isAboutOpen && (
        <AboutModal onClose={() => setIsAboutOpen(false)} />
      )}

      {toastMsg && <div className="app-toast">{toastMsg}</div>}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <PatternStoreProvider>
      <StudioWorkspace />
    </PatternStoreProvider>
  );
};

export default App;
