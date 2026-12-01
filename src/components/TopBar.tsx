import React from 'react';
import {
  Columns2,
  Contrast,
  Crop,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Grid,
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
      ? 'P&B'
      : view.valueCheckMode === 'silhouette'
      ? 'Silhueta'
      : 'Valor';

  return (
    <header className="top-bar">
      <div className="top-bar-group" style={{ minWidth: 0 }}>
        <button
          type="button"
          className="brand-mark brand-mark-btn"
          onClick={onOpenAbout}
          title="Sobre o Pattern Studio, Créditos e Licença"
        >
          <Grid size={17} color="#38bdf8" />
          <span>Pattern Studio</span>
          <span className="brand-badge">v1.0</span>
        </button>

        <button
          className="btn btn-xs"
          onClick={onOpenLibrary}
          title="Abrir Biblioteca de Patterns salvos e backup .pattern.json"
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
              title="Alterações ainda não salvas na biblioteca"
            />
          )}
        </button>

        <button
          className="btn btn-xs"
          onClick={onQuickSave}
          title="Salvar projeto na Biblioteca Interna (Ctrl+S)"
        >
          <Save size={13} />
          <span>Salvar</span>
        </button>

        <div className="status-pill" title={tilingDescription} style={{ maxWidth: 210 }}>
          {tilingDescription} • {slotCount} {slotCount === 1 ? 'Slot' : 'Slots'} •{' '}
          {isPeriodic ? 'Periódico' : 'Quasi'}
        </div>
      </div>

      <div className="top-bar-group">
        <button
          className="btn btn-xs"
          disabled={historyPast.length === 0}
          onClick={() => dispatch({ type: 'UNDO' })}
          title="Desfazer (Ctrl+Z)"
        >
          <Undo2 size={13} />
        </button>
        <button
          className="btn btn-xs"
          disabled={historyFuture.length === 0}
          onClick={() => dispatch({ type: 'REDO' })}
          title="Refazer (Ctrl+Y)"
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
          title="Opacidade dos tiles vizinhos ao redor do tile ativo"
        >
          <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
            Fantasma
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
          title="Imã para centro, vértices e pontos médios (N)"
        >
          <Magnet size={13} />
          <span>Imã</span>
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
          title="Alterna entre formas contínuas nas bordas (Seamless) ou recortadas ao tile"
        >
          <Crop size={13} />
          <span>{config.clipToSlot ? 'Recort.' : 'Contínuo'}</span>
        </button>

        <button
          className={`btn btn-xs ${view.showGuides ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_VIEW',
              patch: { showGuides: !view.showGuides },
            })
          }
          title="Mostrar/ocultar guias e bordas (G)"
        >
          {view.showGuides ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>

        <button
          className={`btn btn-xs ${config.demoMotif !== 'none' ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'CYCLE_DEMO_MOTIF' })}
          title="Alternar motivo de teste (M)"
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
          title="Coloração alternada figura-fundo estilo Escher (C)"
        >
          <Palette size={13} />
        </button>

        <button
          className={`btn btn-xs ${view.valueCheckMode !== 'off' ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'CYCLE_VALUE_CHECK' })}
          title="Teste de Valor / Silhueta: Normal → Escala de Cinza → Alto Contraste (K)"
        >
          <Contrast size={13} />
          <span>{valueLabel}</span>
        </button>

        <button
          className={`btn btn-xs ${view.splitView ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_SPLIT_VIEW' })}
          title="Split View: Editor de perto + Preview Panorâmico lado a lado (\)"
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
            title="Afastar zoom"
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
            title="Aproximar zoom"
          >
            <ZoomIn size={12} />
          </button>
          <button
            className="btn btn-xs"
            onClick={() => dispatch({ type: 'RESET_CAMERA' })}
            title="Centralizar câmera (0)"
          >
            <RotateCcw size={12} />
          </button>
        </div>

        <button
          className="btn btn-xs"
          onClick={onOpenShortcuts}
          title="Ver todos os atalhos de teclado"
        >
          <HelpCircle size={13} />
        </button>

        <button
          className="btn btn-primary btn-xs"
          style={{ padding: '5px 9px', fontSize: 11.5 }}
          onClick={onOpenExport}
          title="Exportar PNG em múltiplos tamanhos, Template Photoshop ou SVG vetorial"
        >
          <Download size={13} />
          <span>Exportar</span>
        </button>
      </div>
    </header>
  );
};
