import React from 'react';
import {
  Circle,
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
import type { ActiveTool, TileSlot } from '../types/pattern.ts';

interface ToolRailProps {
  slots: TileSlot[];
}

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

export const ToolRail: React.FC<ToolRailProps> = ({ slots }) => {
  const { state, dispatch } = usePatternStore();
  const { config } = state;

  const canEscher = config.category === 'escher';
  const canTileRotate =
    (config.category === 'multi-polygon' ||
      (config.category === 'grid-symmetry' && !config.useWallpaperPreset)) &&
    slots.some((s) => (s.rotationalSymmetry ?? 1) > 1);

  const renderTool = (tool: ToolButtonDef) => {
    const disabled =
      (tool.id === 'escher' && !canEscher) ||
      (tool.id === 'tile-rotate' && !canTileRotate);

    let title = `${tool.label} (${tool.shortcut})`;
    if (tool.id === 'escher' && !canEscher) {
      title = 'Esculpir Borda Escher (E) — selecione um padrão Escher na aba Malha';
    } else if (tool.id === 'tile-rotate' && !canTileRotate) {
      title =
        'Girar Tile Individualmente (W) — disponível em Grids Base e Multi-Polígonos simétricos';
    }

    return (
      <button
        key={tool.id}
        className={`rail-btn ${state.activeTool === tool.id ? 'active' : ''}`}
        disabled={disabled}
        onClick={() => dispatch({ type: 'SET_TOOL', tool: tool.id })}
        title={title}
      >
        {tool.icon}
      </button>
    );
  };

  return (
    <aside className="tool-rail" aria-label="Ferramentas">
      {NAV_TOOLS.map(renderTool)}
      <div className="tool-divider" />
      {DRAW_TOOLS.map(renderTool)}
      <div className="tool-divider" />
      {PRIMITIVE_TOOLS.map(renderTool)}

      <div className="rail-spacer" />

      <div className="rail-badge" title="Pattern Studio v1.0">
        v1.0
      </div>
    </aside>
  );
};
