import React, { useMemo, useState } from 'react';
import { CanvasViewport } from './components/CanvasViewport.tsx';
import { ExportModal } from './components/ExportModal.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { ToolRail } from './components/ToolRail.tsx';
import { TopBar } from './components/TopBar.tsx';
import { resolveTiling } from './engine/tilingResolver.ts';
import { PatternStoreProvider, usePatternStore } from './store/usePatternStore.ts';
import type { Bounds2D } from './types/pattern.ts';

const DEFAULT_BOUNDS: Bounds2D = {
  minX: -600,
  minY: -450,
  maxX: 600,
  maxY: 450,
};

const StudioWorkspace: React.FC = () => {
  const { state } = usePatternStore();
  const [viewportBounds, setViewportBounds] = useState<Bounds2D>(DEFAULT_BOUNDS);
  const [isExportOpen, setIsExportOpen] = useState(false);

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
        onOpenExport={() => setIsExportOpen(true)}
      />

      <div className="studio-workspace">
        <ToolRail />
        <CanvasViewport
          tiling={tiling}
          onViewportBoundsChange={setViewportBounds}
        />
        <InspectorPanel
          slots={tiling.slots}
          isPeriodic={tiling.isPeriodic}
        />
      </div>

      {isExportOpen && (
        <ExportModal
          slots={tiling.slots}
          isPeriodic={tiling.isPeriodic}
          onClose={() => setIsExportOpen(false)}
        />
      )}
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
