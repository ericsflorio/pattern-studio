import React from 'react';
import {
  Columns2,
  Contrast,
  Crop,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  HelpCircle,
  Magnet,
  Palette,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { usePatternStore } from '../store/usePatternStore.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface TopBarProps {
  tilingDescription: string;
  slotCount: number;
  isPeriodic: boolean;
  onOpenAbout: () => void;
  onOpenExport: () => void;
  onOpenLibrary: () => void;
  onOpenShortcuts: () => void;
  onQuickSave: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  tilingDescription,
  slotCount,
  isPeriodic,
  onOpenAbout,
  onOpenExport,
  onOpenLibrary,
  onOpenShortcuts,
  onQuickSave,
}) => {
  const { state, dispatch } = usePatternStore();
  const {
    camera,
    view,
    config,
    historyPast,
    historyFuture,
    currentProjectName,
    isDirty,
  } = state;

  const zoomPercent = Math.round(camera.zoom * 100);

  const adjustZoom = (factor: number) => {
    const nextZoom = Math.max(0.12, Math.min(8, camera.zoom * factor));
    dispatch({ type: 'SET_CAMERA', camera: { ...camera, zoom: nextZoom } });
  };

  const valueLabel =
    view.valueCheckMode === 'grayscale'
      ? 'B&W'
      : view.valueCheckMode === 'silhouette'
      ? 'Silhouette'
      : 'Value';

  return (
    <header className="top-bar">
      <div className="top-bar-group" style={{ minWidth: 0 }}>
        <button
          type="button"
          className="brand-mark brand-mark-btn"
          onClick={onOpenAbout}
          title="About Pattern Studio, Credits & License"
        >
          <BrandLogo size={18} />
          <span>Pattern Studio</span>
          <span className="brand-badge">v1.0</span>
        </button>

        <button
          className="btn btn-xs"
          onClick={onOpenLibrary}
          title="Open Saved Patterns Library & .pattern.json backup"
          style={{ maxWidth: 180 }}
        >
          <FolderOpen size={13} color="#38bdf8" />
          <span
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {currentProjectName}
          </span>
          {isDirty && (
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#f59e0b',
                flexShrink: 0,
              }}
              title="Unsaved changes in library"
            />
          )}
        </button>

        <button
          className="btn btn-xs"
          onClick={onQuickSave}
          title="Save project to Local Library (Ctrl+S)"
        >
          <Save size={13} />
          <span>Save</span>
        </button>

        <div className="status-pill" title={tilingDescription} style={{ maxWidth: 210 }}>
          {tilingDescription} • {slotCount} {slotCount === 1 ? 'Slot' : 'Slots'} •{' '}
          {isPeriodic ? 'Periodic' : 'Quasi'}
        </div>
      </div>

      <div className="top-bar-group">
        <button
          className="btn btn-xs"
          disabled={historyPast.length === 0}
          onClick={() => dispatch({ type: 'UNDO' })}
          title="Undo (Ctrl+Z)"
        >
          <Undo2 size={13} />
        </button>
        <button
          className="btn btn-xs"
          disabled={historyFuture.length === 0}
          onClick={() => dispatch({ type: 'REDO' })}
          title="Redo (Ctrl+Y)"
        >
          <Redo2 size={13} />
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '0 6px',
            borderLeft: '1px solid var(--border-subtle)',
            borderRight: '1px solid var(--border-subtle)',
          }}
          title="Opacity of neighbor tiles around the active tile"
        >
          <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
            Ghost
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={view.ghostOpacity}
            onChange={(e) =>
              dispatch({
                type: 'UPDATE_VIEW',
                patch: { ghostOpacity: parseFloat(e.target.value) },
              })
            }
            style={{ width: 52 }}
          />
          <span className="mono" style={{ fontSize: 10.5, width: 30, textAlign: 'right' }}>
            {Math.round(view.ghostOpacity * 100)}%
          </span>
        </div>

        <button
          className={`btn btn-xs ${view.snapEnabled ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_VIEW',
              patch: { snapEnabled: !view.snapEnabled },
            })
          }
          title="Snap to center, vertices, and midpoints (N)"
        >
          <Magnet size={13} />
          <span>Snap</span>
        </button>

        <button
          className={`btn btn-xs ${config.clipToSlot ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_CONFIG',
              patch: { clipToSlot: !config.clipToSlot },
              recordHistory: true,
            })
          }
          title="Toggle between seamless edge wrap or clipped to tile"
        >
          <Crop size={13} />
          <span>{config.clipToSlot ? 'Clipped' : 'Seamless'}</span>
        </button>

        <button
          className={`btn btn-xs ${view.showGuides ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_VIEW',
              patch: { showGuides: !view.showGuides },
            })
          }
          title="Show/hide guides and outlines (G)"
        >
          {view.showGuides ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>

        <button
          className={`btn btn-xs ${config.demoMotif !== 'none' ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'CYCLE_DEMO_MOTIF' })}
          title="Cycle test motif (M)"
        >
          <Sparkles size={13} />
        </button>

        <button
          className={`btn btn-xs ${config.alternatingColoring ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_CONFIG',
              patch: { alternatingColoring: !config.alternatingColoring },
            })
          }
          title="Escher-style alternating figure-ground coloring (C)"
        >
          <Palette size={13} />
        </button>

        <button
          className={`btn btn-xs ${view.valueCheckMode !== 'off' ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'CYCLE_VALUE_CHECK' })}
          title="Value / Silhouette Check: Normal → Grayscale → High Contrast (K)"
        >
          <Contrast size={13} />
          <span>{valueLabel}</span>
        </button>

        <button
          className={`btn btn-xs ${view.splitView ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_SPLIT_VIEW' })}
          title="Split View: Close-up Editor + Live Macro Preview side by side (\)"
        >
          <Columns2 size={13} />
          <span>Split</span>
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            paddingLeft: 5,
            paddingRight: 5,
            borderLeft: '1px solid var(--border-subtle)',
            borderRight: '1px solid var(--border-subtle)',
          }}
        >
          <button
            className="btn btn-xs"
            onClick={() => adjustZoom(0.8)}
            title="Zoom out"
          >
            <ZoomOut size={12} />
          </button>
          <span
            className="mono"
            style={{ fontSize: 10.5, minWidth: 34, textAlign: 'center' }}
          >
            {zoomPercent}%
          </span>
          <button
            className="btn btn-xs"
            onClick={() => adjustZoom(1.25)}
            title="Zoom in"
          >
            <ZoomIn size={12} />
          </button>
          <button
            className="btn btn-xs"
            onClick={() => dispatch({ type: 'RESET_CAMERA' })}
            title="Reset camera (0)"
          >
            <RotateCcw size={12} />
          </button>
        </div>

        <button
          className="btn btn-xs"
          onClick={onOpenShortcuts}
          title="View all keyboard shortcuts"
        >
          <HelpCircle size={13} />
        </button>

        <button
          className="btn btn-primary btn-xs"
          style={{ padding: '5px 9px', fontSize: 11.5 }}
          onClick={onOpenExport}
          title="Export PNG in multiple sizes, Photoshop Template, or Vector SVG"
        >
          <Download size={13} />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
