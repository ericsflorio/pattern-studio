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
  { id: 'select', label: 'Select / Transform', shortcut: 'V', icon: <MousePointer2 size={17} /> },
  { id: 'node', label: 'Edit Bezier Nodes', shortcut: 'A', icon: <Spline size={17} /> },
  { id: 'escher', label: 'Sculpt Escher Edge', shortcut: 'E', icon: <Puzzle size={17} /> },
  { id: 'tile-rotate', label: 'Rotate Individual Tile', shortcut: 'W', icon: <RotateCw size={17} /> },
  { id: 'pan', label: 'Pan Camera', shortcut: 'H', icon: <Hand size={17} /> },
];

const DRAW_TOOLS: ToolButtonDef[] = [
  { id: 'pen', label: 'Pen (Bezier Curves)', shortcut: 'P', icon: <PenTool size={17} /> },
  { id: 'freehand', label: 'Freehand → Bezier', shortcut: 'B', icon: <Pencil size={17} /> },
];

const PRIMITIVE_TOOLS: ToolButtonDef[] = [
  { id: 'rect', label: 'Rectangle / Square', shortcut: 'R', icon: <Square size={16} /> },
  { id: 'ellipse', label: 'Ellipse / Circle', shortcut: 'O', icon: <Circle size={16} /> },
  { id: 'triangle', label: 'Triangle', shortcut: 'T', icon: <Triangle size={16} /> },
  { id: 'polygon', label: 'Regular Polygon', shortcut: 'Y', icon: <Hexagon size={16} /> },
  { id: 'star', label: 'Star', shortcut: 'S', icon: <Star size={16} /> },
  { id: 'line', label: 'Straight Line', shortcut: 'L', icon: <Minus size={16} /> },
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
      title = 'Sculpt Escher Edge (E) — select an Escher pattern in the Mesh tab';
    } else if (tool.id === 'tile-rotate' && !canTileRotate) {
      title =
        'Rotate Individual Tile (W) — available for Base Grids and symmetric Multi-Polygons';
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
    <aside className="tool-rail" aria-label="Tools">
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
