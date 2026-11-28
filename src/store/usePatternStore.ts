import React, { createContext, useContext, useMemo, useReducer } from 'react';
import type {
  CameraState,
  DemoMotifStyle,
  PatternConfig,
  TileMatrixCell,
  ViewSettings,
} from '../types/pattern.ts';

export type ActiveTool = 'select' | 'pan';

export interface PatternEditorState {
  config: PatternConfig;
  camera: CameraState;
  selectedSlotId: string;
  activeTool: ActiveTool;
  view: ViewSettings;
}

function createEmptyMatrixCells(size: 2 | 3): TileMatrixCell[] {
  const count = size * size;
  return Array.from({ length: count }, (_, idx) => ({
    // Give a lively default Truchet-like rotation pattern when user enables Matrix
    rotationSteps: idx % 4,
    flipX: false,
    flipY: false,
  }));
}

export const INITIAL_PATTERN_CONFIG: PatternConfig = {
  category: 'multi-polygon',
  gridType: 'square',
  wallpaperGroup: 'p4m',
  useWallpaperPreset: true,
  multiPolygonPreset: 'arch-4-8-8',
  tileSize: 160,
  aspectRatio: 1,
  brickOffset: 0.5,
  shearAngleDeg: 60,
  penroseGenerations: 5,
  tileMatrix: {
    enabled: false,
    size: 2,
    cells: createEmptyMatrixCells(2),
  },
  backgroundColor: '#12141c',
  slotColors: {
    'slot-a': '#26466d',
    'slot-b': '#1c6b72',
    'slot-c': '#7a4b3a',
  },
  alternatingColoring: false,
  alternatingPalette: ['#26466d', '#d97745', '#2a7b6f', '#6b4d8a'],
  demoMotif: 'rings',
};

const INITIAL_STATE: PatternEditorState = {
  config: INITIAL_PATTERN_CONFIG,
  camera: { x: 0, y: 0, zoom: 1 },
  selectedSlotId: 'slot-a',
  activeTool: 'select',
  view: {
    showGuides: true,
    ghostOpacity: 0.88,
    showSlotOutlines: true,
  },
};

type Action =
  | { type: 'UPDATE_CONFIG'; patch: Partial<PatternConfig> }
  | { type: 'SET_SLOT_COLOR'; slotId: string; color: string }
  | { type: 'SET_ALTERNATING_PALETTE_COLOR'; index: number; color: string }
  | { type: 'TOGGLE_MATRIX_ENABLED'; enabled: boolean }
  | { type: 'SET_MATRIX_SIZE'; size: 2 | 3 }
  | { type: 'CYCLE_MATRIX_CELL_ROTATION'; index: number }
  | { type: 'TOGGLE_MATRIX_CELL_FLIP'; index: number; axis: 'x' | 'y' }
  | { type: 'SET_CAMERA'; camera: CameraState }
  | { type: 'RESET_CAMERA' }
  | { type: 'SELECT_SLOT'; slotId: string }
  | { type: 'SET_TOOL'; tool: ActiveTool }
  | { type: 'UPDATE_VIEW'; patch: Partial<ViewSettings> }
  | { type: 'CYCLE_DEMO_MOTIF' };

const MOTIF_ORDER: DemoMotifStyle[] = ['rings', 'directional', 'botanical', 'none'];

function reducer(state: PatternEditorState, action: Action): PatternEditorState {
  switch (action.type) {
    case 'UPDATE_CONFIG':
      return {
        ...state,
        config: { ...state.config, ...action.patch },
      };

    case 'SET_SLOT_COLOR':
      return {
        ...state,
        config: {
          ...state.config,
          slotColors: { ...state.config.slotColors, [action.slotId]: action.color },
        },
      };

    case 'SET_ALTERNATING_PALETTE_COLOR': {
      const nextPalette = [...state.config.alternatingPalette];
      nextPalette[action.index] = action.color;
      return {
        ...state,
        config: { ...state.config, alternatingPalette: nextPalette },
      };
    }

    case 'TOGGLE_MATRIX_ENABLED':
      return {
        ...state,
        config: {
          ...state.config,
          tileMatrix: { ...state.config.tileMatrix, enabled: action.enabled },
        },
      };

    case 'SET_MATRIX_SIZE': {
      return {
        ...state,
        config: {
          ...state.config,
          tileMatrix: {
            ...state.config.tileMatrix,
            size: action.size,
            cells: createEmptyMatrixCells(action.size),
          },
        },
      };
    }

    case 'CYCLE_MATRIX_CELL_ROTATION': {
      const cells = state.config.tileMatrix.cells.map((c, idx) =>
        idx === action.index ? { ...c, rotationSteps: (c.rotationSteps + 1) % 6 } : c
      );
      return {
        ...state,
        config: {
          ...state.config,
          tileMatrix: { ...state.config.tileMatrix, cells },
        },
      };
    }

    case 'TOGGLE_MATRIX_CELL_FLIP': {
      const cells = state.config.tileMatrix.cells.map((c, idx) =>
        idx === action.index
          ? {
              ...c,
              flipX: action.axis === 'x' ? !c.flipX : c.flipX,
              flipY: action.axis === 'y' ? !c.flipY : c.flipY,
            }
          : c
      );
      return {
        ...state,
        config: {
          ...state.config,
          tileMatrix: { ...state.config.tileMatrix, cells },
        },
      };
    }

    case 'SET_CAMERA':
      return { ...state, camera: action.camera };

    case 'RESET_CAMERA':
      return { ...state, camera: { x: 0, y: 0, zoom: 1 } };

    case 'SELECT_SLOT':
      return { ...state, selectedSlotId: action.slotId };

    case 'SET_TOOL':
      return { ...state, activeTool: action.tool };

    case 'UPDATE_VIEW':
      return { ...state, view: { ...state.view, ...action.patch } };

    case 'CYCLE_DEMO_MOTIF': {
      const idx = MOTIF_ORDER.indexOf(state.config.demoMotif);
      const next = MOTIF_ORDER[(idx + 1) % MOTIF_ORDER.length];
      return {
        ...state,
        config: { ...state.config, demoMotif: next },
      };
    }

    default:
      return state;
  }
}

interface StoreContextValue {
  state: PatternEditorState;
  dispatch: React.Dispatch<Action>;
}

const PatternStoreContext = createContext<StoreContextValue | null>(null);

export const PatternStoreProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return React.createElement(PatternStoreContext.Provider, { value }, children);
};

export function usePatternStore(): StoreContextValue {
  const ctx = useContext(PatternStoreContext);
  if (!ctx) {
    throw new Error('usePatternStore must be used inside PatternStoreProvider');
  }
  return ctx;
}
