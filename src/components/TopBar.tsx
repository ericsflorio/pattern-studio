import React from 'react';
import {
  Crop,
  Download,
  Eye,
  EyeOff,
  Grid,
  Magnet,
  Palette,
  Redo2,
  RotateCcw,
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
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  tilingDescription,
  slotCount,
  isPeriodic,
  onOpenExport,
}) => {
  const { state, dispatch } = usePatternStore();
  const { camera, view, config, historyPast, historyFuture } = state;

  const zoomPercent = Math.round(camera.zoom * 100);

  const adjustZoom = (factor: number) => {
    const nextZoom = Math.max(0.15, Math.min(8, camera.zoom * factor));
    dispatch({ type: 'SET_CAMERA', camera: { ...camera, zoom: nextZoom } });
  };

  return (
    <header className="top-bar">
      <div className="top-bar-group">
        <div className="brand-mark">
          <Grid size={17} color="#38bdf8" />
          <span>Pattern Studio</span>
          <span className="brand-badge">Fase 4</span>
        </div>

        <div className="status-pill" title={tilingDescription}>
          {tilingDescription} • {slotCount} {slotCount === 1 ? 'Slot' : 'Slots'} •{' '}
          {isPeriodic ? 'Periódico' : 'Quasi-periódico'}
        </div>
      </div>

      <div className="top-bar-group">
        <button
          className="btn btn-xs"
          disabled={historyPast.length === 0}
          onClick={() => dispatch({ type: 'UNDO' })}
          title="Desfazer (Ctrl+Z)"
        >
          <Undo2 size={14} />
        </button>
        <button
          className="btn btn-xs"
          disabled={historyFuture.length === 0}
          onClick={() => dispatch({ type: 'REDO' })}
          title="Refazer (Ctrl+Y)"
        >
          <Redo2 size={14} />
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 8px',
            borderLeft: '1px solid var(--border-subtle)',
            borderRight: '1px solid var(--border-subtle)',
          }}
          title="Opacidade dos tiles vizinhos ao redor do tile ativo"
        >
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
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
            style={{ width: 62 }}
          />
          <span className="mono" style={{ fontSize: 11, width: 32, textAlign: 'right' }}>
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
          title="Imã para centro, vértices e pontos médios das arestas (Atalho: N)"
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
          title="Quando desligado, formas que cruzam a borda continuam nos vizinhos (Seamless Wrap)"
        >
          <Crop size={13} />
          <span>{config.clipToSlot ? 'Recortado' : 'Contínuo'}</span>
        </button>

        <button
          className={`btn btn-xs ${view.showGuides ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_VIEW',
              patch: { showGuides: !view.showGuides },
            })
          }
          title="Mostrar/ocultar guias de simetria e bordas (Atalho: G)"
        >
          {view.showGuides ? <Eye size={13} /> : <EyeOff size={13} />}
          <span>Guias</span>
        </button>

        <button
          className={`btn btn-xs ${config.demoMotif !== 'none' ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'CYCLE_DEMO_MOTIF' })}
          title="Alternar motivo de teste (Atalho: M)"
        >
          <Sparkles size={13} />
          <span>{config.demoMotif}</span>
        </button>

        <button
          className={`btn btn-xs ${config.alternatingColoring ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_CONFIG',
              patch: { alternatingColoring: !config.alternatingColoring },
            })
          }
          title="Coloração alternada figura-fundo estilo Escher (Atalho: C)"
        >
          <Palette size={13} />
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            paddingLeft: 6,
            paddingRight: 6,
            borderLeft: '1px solid var(--border-subtle)',
            borderRight: '1px solid var(--border-subtle)',
          }}
        >
          <button
            className="btn btn-xs"
            onClick={() => adjustZoom(0.8)}
            title="Afastar zoom"
          >
            <ZoomOut size={13} />
          </button>
          <span
            className="mono"
            style={{ fontSize: 11, minWidth: 38, textAlign: 'center' }}
          >
            {zoomPercent}%
          </span>
          <button
            className="btn btn-xs"
            onClick={() => adjustZoom(1.25)}
            title="Aproximar zoom"
          >
            <ZoomIn size={13} />
          </button>
          <button
            className="btn btn-xs"
            onClick={() => dispatch({ type: 'RESET_CAMERA' })}
            title="Centralizar câmera (Atalho: 0)"
          >
            <RotateCcw size={13} />
          </button>
        </div>

        <button
          className="btn btn-primary btn-xs"
          style={{ padding: '5px 10px', fontSize: 11.5 }}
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
