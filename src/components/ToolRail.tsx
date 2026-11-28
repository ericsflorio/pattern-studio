import React from 'react';
import { Compass, Eye, Hand, MousePointer2 } from 'lucide-react';
import { usePatternStore } from '../store/usePatternStore.ts';

export const ToolRail: React.FC = () => {
  const { state, dispatch } = usePatternStore();

  return (
    <aside className="tool-rail" aria-label="Ferramentas">
      <button
        className={`rail-btn ${state.activeTool === 'select' ? 'active' : ''}`}
        onClick={() => dispatch({ type: 'SET_TOOL', tool: 'select' })}
        title="Selecionar Slot / Polígono (Atalho: V)"
      >
        <MousePointer2 size={17} />
      </button>

      <button
        className={`rail-btn ${state.activeTool === 'pan' ? 'active' : ''}`}
        onClick={() => dispatch({ type: 'SET_TOOL', tool: 'pan' })}
        title="Mover Câmera / Pan (Atalho: H ou segurar Espaço)"
      >
        <Hand size={17} />
      </button>

      <button
        className="rail-btn"
        onClick={() => dispatch({ type: 'RESET_CAMERA' })}
        title="Centralizar Câmera e Zoom 100% (Atalho: 0)"
      >
        <Compass size={17} />
      </button>

      <button
        className={`rail-btn ${state.view.showGuides ? 'active' : ''}`}
        onClick={() =>
          dispatch({
            type: 'UPDATE_VIEW',
            patch: { showGuides: !state.view.showGuides },
          })
        }
        title="Alternar Guias de Simetria (Atalho: G)"
      >
        <Eye size={17} />
      </button>

      <div className="rail-spacer" />

      <div
        className="rail-badge"
        title="Fase 1: Estrutura, Grids, Simetrias e Multi-Polígonos. Ferramentas de desenho entram na Fase 2."
      >
        F1
      </div>
    </aside>
  );
};
