import React from 'react';
import {
  Eye,
  EyeOff,
  Grid,
  Palette,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { usePatternStore } from '../store/usePatternStore.ts';

interface TopBarProps {
  tilingDescription: string;
  slotCount: number;
  isPeriodic: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  tilingDescription,
  slotCount,
  isPeriodic,
}) => {
  const { state, dispatch } = usePatternStore();
  const { camera, view, config } = state;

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
          <span className="brand-badge">Fase 1</span>
        </div>

        <div className="status-pill" title={tilingDescription}>
          {tilingDescription} • {slotCount} {slotCount === 1 ? 'Slot' : 'Slots'} •{' '}
          {isPeriodic ? 'Periódico' : 'Quasi-periódico'}
        </div>
      </div>

      <div className="top-bar-group">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 8px',
            borderRight: '1px solid var(--border-subtle)',
          }}
          title="Opacidade dos tiles vizinhos ao redor do tile ativo"
        >
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
            Vizinhos Fantasma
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
            style={{ width: 82 }}
          />
          <span className="mono" style={{ fontSize: 11, width: 34, textAlign: 'right' }}>
            {Math.round(view.ghostOpacity * 100)}%
          </span>
        </div>

        <button
          className={`btn ${view.showGuides ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_VIEW',
              patch: { showGuides: !view.showGuides },
            })
          }
          title="Mostrar/ocultar guias de simetria e bordas (Atalho: G)"
        >
          {view.showGuides ? <Eye size={14} /> : <EyeOff size={14} />}
          <span>Guias</span>
        </button>

        <button
          className={`btn ${config.demoMotif !== 'none' ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'CYCLE_DEMO_MOTIF' })}
          title="Alternar motivo de teste para validar simetria e continuidade (Atalho: M)"
        >
          <Sparkles size={14} />
          <span>Motivo: {config.demoMotif}</span>
        </button>

        <button
          className={`btn ${config.alternatingColoring ? 'active' : ''}`}
          onClick={() =>
            dispatch({
              type: 'UPDATE_CONFIG',
              patch: { alternatingColoring: !config.alternatingColoring },
            })
          }
          title="Coloração alternada figura-fundo estilo Escher (Atalho: C)"
        >
          <Palette size={14} />
          <span>Alternar Cores</span>
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            paddingLeft: 6,
            borderLeft: '1px solid var(--border-subtle)',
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
            style={{ fontSize: 11.5, minWidth: 42, textAlign: 'center' }}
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
      </div>
    </header>
  );
};
