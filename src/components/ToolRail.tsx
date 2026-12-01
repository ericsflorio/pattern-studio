import React from 'react';
import {
  Circle,
  Compass,
  Eye,
  Hand,
  Hexagon,
  Minus,
  MousePointer2,
  PenTool,
  Pencil,
  Puzzle,
  RotateCw,
  Spline,
  Square,
  Star,
  Triangle,
} from 'lucide-react';
import { usePatternStore } from '../store/usePatternStore.ts';
import type { ActiveTool } from '../types/pattern.ts';

interface ToolButtonDef {
  id: ActiveTool;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}

const NAV_TOOLS: ToolButtonDef[] = [
  { id: 'select', label: 'Selecionar / Transformar', shortcut: 'V', icon: <MousePointer2 size={17} /> },
  { id: 'node', label: 'Editar Nós Bezier', shortcut: 'A', icon: <Spline size={17} /> },
  { id: 'escher', label: 'Esculpir Borda Escher', shortcut: 'E', icon: <Puzzle size={17} /> },
  { id: 'tile-rotate', label: 'Girar Tile Individualmente', shortcut: 'W', icon: <RotateCw size={17} /> },
  { id: 'pan', label: 'Mover Câmera (Pan)', shortcut: 'H', icon: <Hand size={17} /> },
];

const DRAW_TOOLS: ToolButtonDef[] = [
  { id: 'pen', label: 'Caneta (Curvas Bezier)', shortcut: 'P', icon: <PenTool size={17} /> },
  { id: 'freehand', label: 'Mão Livre → Bezier', shortcut: 'B', icon: <Pencil size={17} /> },
];

const PRIMITIVE_TOOLS: ToolButtonDef[] = [
  { id: 'rect', label: 'Retângulo / Quadrado', shortcut: 'R', icon: <Square size={16} /> },
  { id: 'ellipse', label: 'Elipse / Círculo', shortcut: 'O', icon: <Circle size={16} /> },
  { id: 'triangle', label: 'Triângulo', shortcut: 'T', icon: <Triangle size={16} /> },
  { id: 'polygon', label: 'Polígono Regular', shortcut: 'Y', icon: <Hexagon size={16} /> },
  { id: 'star', label: 'Estrela', shortcut: 'S', icon: <Star size={16} /> },
  { id: 'line', label: 'Linha Reta', shortcut: 'L', icon: <Minus size={16} /> },
];

export const ToolRail: React.FC = () => {
  const { state, dispatch } = usePatternStore();

  const renderTool = (tool: ToolButtonDef) => (
    <button
      key={tool.id}
      className={`rail-btn ${state.activeTool === tool.id ? 'active' : ''}`}
      onClick={() => dispatch({ type: 'SET_TOOL', tool: tool.id })}
      title={`${tool.label} (${tool.shortcut})`}
    >
      {tool.icon}
    </button>
  );

  return (
    <aside className="tool-rail" aria-label="Ferramentas">
      {NAV_TOOLS.map(renderTool)}
      <div className="tool-divider" />
      {DRAW_TOOLS.map(renderTool)}
      <div className="tool-divider" />
      {PRIMITIVE_TOOLS.map(renderTool)}

      <div className="rail-spacer" />
      <div className="tool-divider" />

      <button
        className="rail-btn"
        onClick={() => dispatch({ type: 'RESET_CAMERA' })}
        title="Centralizar Câmera e Zoom 100% (0)"
      >
        <Compass size={16} />
      </button>

      <button
        className={`rail-btn ${state.view.showGuides ? 'active' : ''}`}
        onClick={() =>
          dispatch({
            type: 'UPDATE_VIEW',
            patch: { showGuides: !state.view.showGuides },
          })
        }
        title="Alternar Guias de Simetria (G)"
      >
        <Eye size={16} />
      </button>

      <div className="rail-badge" title="Pattern Studio v1.0">
        v1.0
      </div>
    </aside>
  );
};
