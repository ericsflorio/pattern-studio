import React, { createContext, useContext, useMemo, useReducer } from 'react';
import { createLayerId } from '../engine/bezierUtils.ts';
import {
  createRandomEscherCurve,
  createStraightEscherCurve,
  getEscherMasterEdges,
} from '../engine/escherEngine.ts';
import type {
  ActiveTool,
  BezierAnchor,
  Bounds2D,
  CameraState,
  ColorSwatch,
  DemoMotifStyle,
  PatternConfig,
  PatternLayer,
  TileMatrixCell,
  TileRotationConfig,
  Vec2,
  ViewSettings,
} from '../types/pattern.ts';

const MAX_HISTORY = 60;

export const DEFAULT_SWATCHES: ColorSwatch[] = [
  { id: 'sw-sky', name: 'Azul Céu', hex: '#38bdf8' },
  { id: 'sw-coral', name: 'Coral', hex: '#f97316' },
  { id: 'sw-emerald', name: 'Esmeralda', hex: '#10b981' },
  { id: 'sw-amber', name: 'Dourado', hex: '#fbbf24' },
  { id: 'sw-violet', name: 'Violeta', hex: '#a78bfa' },
  { id: 'sw-cream', name: 'Creme', hex: '#f8fafc' },
];

export interface PatternEditorState {
  config: PatternConfig;
  historyPast: PatternConfig[];
  historyFuture: PatternConfig[];
  camera: CameraState;
  selectedSlotId: string;
  selectedLayerId: string | null;
  selectedAnchorIndex: number | null;
  selectedEscherNode: { curveKey: string; anchorIndex: number } | null;
  clipboardLayer: PatternLayer | null;
  activeTool: ActiveTool;
  freehandSmoothness: number;
  view: ViewSettings;
  currentProjectId: string | null;
  currentProjectName: string;
  isDirty: boolean;
}

function createEmptyMatrixCells(size: 2 | 3): TileMatrixCell[] {
  const count = size * size;
  return Array.from({ length: count }, (_, idx) => ({
    rotationSteps: idx % 4,
    flipX: false,
    flipY: false,
  }));
}

export const INITIAL_TILE_ROTATION: TileRotationConfig = {
  rule: 'none',
  stepX: 1,
  stepY: 0,
  checkerStep: 1,
  seed: 42,
  allowRandomFlip: false,
  targetSlotId: 'all',
  overrides: {},
};

export const DEFAULT_ALTERNATING_PALETTE = [
  '#26466d',
  '#d97745',
  '#2a7b6f',
  '#6b4d8a',
  '#c49b3b',
  '#b84a62',
];

export const INITIAL_PATTERN_CONFIG: PatternConfig = {
  category: 'multi-polygon',
  gridType: 'square',
  wallpaperGroup: 'p4m',
  useWallpaperPreset: true,
  multiPolygonPreset: 'arch-4-8-8',
  escherPreset: 'escher-hex-c3',
  escherEdgeCurves: {},
  escherVertices: {},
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
  tileRotation: { ...INITIAL_TILE_ROTATION, overrides: {} },
  patternExtent: 10,
  backgroundColor: '#12141c',
  slotColors: {
    'slot-a': '#26466d',
    'slot-b': '#1c6b72',
    'slot-c': '#7a4b3a',
  },
  alternatingColoring: false,
  alternatingColorCount: 3,
  alternatingPalette: [...DEFAULT_ALTERNATING_PALETTE],
  demoMotif: 'rings',
  layers: [],
  swatches: DEFAULT_SWATCHES,
  clipToSlot: false,
  exportBleedRatio: 0.15,
};

const INITIAL_STATE: PatternEditorState = {
  config: INITIAL_PATTERN_CONFIG,
  historyPast: [],
  historyFuture: [],
  camera: { x: 0, y: 0, zoom: 1 },
  selectedSlotId: 'slot-a',
  selectedLayerId: null,
  selectedAnchorIndex: null,
  selectedEscherNode: null,
  clipboardLayer: null,
  activeTool: 'select',
  freehandSmoothness: 4,
  view: {
    showGuides: true,
    ghostOpacity: 0.88,
    showSlotOutlines: true,
    snapEnabled: true,
    splitView: false,
    valueCheckMode: 'off',
  },
  currentProjectId: null,
  currentProjectName: 'Novo Pattern',
  isDirty: false,
};

function withHistory(
  state: PatternEditorState,
  nextConfig: PatternConfig
): PatternEditorState {
  const nextPast = [...state.historyPast, state.config];
  if (nextPast.length > MAX_HISTORY) {
    nextPast.shift();
  }
  return {
    ...state,
    config: nextConfig,
    historyPast: nextPast,
    historyFuture: [],
    isDirty: true,
  };
}

function cloneLayer(layer: PatternLayer): PatternLayer {
  return JSON.parse(JSON.stringify(layer)) as PatternLayer;
}

type Action =
  | { type: 'UPDATE_CONFIG'; patch: Partial<PatternConfig>; recordHistory?: boolean }
  | { type: 'SET_SLOT_COLOR'; slotId: string; color: string }
  | { type: 'SET_ALTERNATING_PALETTE_COLOR'; index: number; color: string }
  | { type: 'TOGGLE_MATRIX_ENABLED'; enabled: boolean }
  | { type: 'SET_MATRIX_SIZE'; size: 2 | 3 }
  | { type: 'CYCLE_MATRIX_CELL_ROTATION'; index: number; order?: number }
  | { type: 'TOGGLE_MATRIX_CELL_FLIP'; index: number; axis: 'x' | 'y' }
  | { type: 'UPDATE_TILE_ROTATION'; patch: Partial<TileRotationConfig> }
  | { type: 'STEP_TILE_OVERRIDE'; instanceKey: string; delta: number; order: number }
  | { type: 'CLEAR_TILE_OVERRIDE'; instanceKey: string }
  | { type: 'CLEAR_ALL_TILE_OVERRIDES' }
  | { type: 'SET_PATTERN_EXTENT'; extent: number }
  | { type: 'SET_CAMERA'; camera: CameraState }
  | { type: 'RESET_CAMERA' }
  | { type: 'SELECT_SLOT'; slotId: string }
  | { type: 'SELECT_LAYER'; layerId: string | null; anchorIndex?: number | null }
  | { type: 'SELECT_ANCHOR'; index: number | null }
  | { type: 'SELECT_ESCHER_NODE'; node: { curveKey: string; anchorIndex: number } | null }
  | { type: 'SET_TOOL'; tool: ActiveTool }
  | { type: 'SET_FREEHAND_SMOOTHNESS'; value: number }
  | { type: 'UPDATE_VIEW'; patch: Partial<ViewSettings> }
  | { type: 'CYCLE_DEMO_MOTIF' }
  | { type: 'PUSH_HISTORY_SNAPSHOT' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'ADD_LAYER'; layer: PatternLayer }
  | { type: 'UPDATE_LAYER'; layerId: string; patch: Partial<PatternLayer> }
  | { type: 'UPDATE_LAYER_TRANSIENT'; layerId: string; patch: Partial<PatternLayer> }
  | { type: 'DELETE_LAYER'; layerId: string }
  | { type: 'DUPLICATE_LAYER'; layerId: string }
  | { type: 'REORDER_LAYER'; layerId: string; direction: 'up' | 'down' }
  | { type: 'COPY_SELECTED_LAYER' }
  | { type: 'PASTE_LAYER' }
  | { type: 'ADD_SWATCH'; hex?: string; name?: string }
  | { type: 'UPDATE_SWATCH'; id: string; patch: Partial<ColorSwatch> }
  | { type: 'DELETE_SWATCH'; id: string }
  | { type: 'UPDATE_ESCHER_EDGE'; curveKey: string; anchors: BezierAnchor[] }
  | { type: 'UPDATE_ESCHER_EDGE_TRANSIENT'; curveKey: string; anchors: BezierAnchor[] }
  | { type: 'UPDATE_ESCHER_VERTICES'; preset: PatternConfig['escherPreset']; vertices: Vec2[] }
  | { type: 'UPDATE_ESCHER_VERTICES_TRANSIENT'; preset: PatternConfig['escherPreset']; vertices: Vec2[] }
  | { type: 'RESET_ESCHER_VERTICES' }
  | { type: 'RESET_ESCHER_EDGES' }
  | { type: 'RANDOMIZE_ESCHER_EDGES' }
  | { type: 'APPLY_ESCHER_PALETTE'; palette: string[]; count: 2 | 3 | 4 }
  | {
      type: 'REPLACE_BITMAP_DATA';
      layerId: string;
      dataUrl: string;
      naturalWidth: number;
      naturalHeight: number;
      fileName?: string;
    }
  | {
      type: 'REALIGN_BITMAP_TO_SLOT';
      layerId: string;
      slotBounds: Bounds2D;
      bleedRatio: number;
    }
  | {
      type: 'LOAD_PROJECT';
      projectId: string | null;
      name: string;
      config: PatternConfig;
      markClean?: boolean;
    }
  | { type: 'NEW_PROJECT' }
  | {
      type: 'SET_PROJECT_META';
      projectId?: string | null;
      name?: string;
      isDirty?: boolean;
    }
  | { type: 'TOGGLE_SPLIT_VIEW' }
  | { type: 'CYCLE_VALUE_CHECK' };

const MOTIF_ORDER: DemoMotifStyle[] = ['rings', 'directional', 'botanical', 'none'];

function reducer(state: PatternEditorState, action: Action): PatternEditorState {
  switch (action.type) {
    case 'UPDATE_CONFIG': {
      const next: PatternConfig = { ...state.config, ...action.patch };
      const topologyChanged =
        (action.patch.category !== undefined && action.patch.category !== state.config.category) ||
        (action.patch.gridType !== undefined && action.patch.gridType !== state.config.gridType) ||
        (action.patch.wallpaperGroup !== undefined && action.patch.wallpaperGroup !== state.config.wallpaperGroup) ||
        (action.patch.useWallpaperPreset !== undefined && action.patch.useWallpaperPreset !== state.config.useWallpaperPreset) ||
        (action.patch.multiPolygonPreset !== undefined && action.patch.multiPolygonPreset !== state.config.multiPolygonPreset) ||
        (action.patch.escherPreset !== undefined && action.patch.escherPreset !== state.config.escherPreset);
      if (topologyChanged) {
        next.tileRotation = {
          ...next.tileRotation,
          targetSlotId: 'all',
          overrides: {},
        };
      }
      return action.recordHistory ? withHistory(state, next) : { ...state, config: next };
    }

    case 'SET_SLOT_COLOR':
      return withHistory(state, {
        ...state.config,
        slotColors: { ...state.config.slotColors, [action.slotId]: action.color },
      });

    case 'SET_ALTERNATING_PALETTE_COLOR': {
      const nextPalette = [...state.config.alternatingPalette];
      while (nextPalette.length <= action.index) {
        nextPalette.push(
          DEFAULT_ALTERNATING_PALETTE[nextPalette.length % DEFAULT_ALTERNATING_PALETTE.length]
        );
      }
      nextPalette[action.index] = action.color;
      return {
        ...state,
        config: { ...state.config, alternatingPalette: nextPalette },
      };
    }

    case 'TOGGLE_MATRIX_ENABLED':
      return withHistory(state, {
        ...state.config,
        tileMatrix: { ...state.config.tileMatrix, enabled: action.enabled },
        tileRotation: {
          ...state.config.tileRotation,
          rule: action.enabled ? 'matrix' : 'none',
        },
      });

    case 'SET_MATRIX_SIZE':
      return withHistory(state, {
        ...state.config,
        tileMatrix: {
          ...state.config.tileMatrix,
          size: action.size,
          cells: createEmptyMatrixCells(action.size),
        },
      });

    case 'CYCLE_MATRIX_CELL_ROTATION': {
      const mod = Math.max(2, Math.round(action.order ?? 12));
      const cells = state.config.tileMatrix.cells.map((c, idx) =>
        idx === action.index ? { ...c, rotationSteps: (c.rotationSteps + 1) % mod } : c
      );
      return withHistory(state, {
        ...state.config,
        tileMatrix: { ...state.config.tileMatrix, cells },
      });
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
      return withHistory(state, {
        ...state.config,
        tileMatrix: { ...state.config.tileMatrix, cells },
      });
    }

    case 'UPDATE_TILE_ROTATION': {
      const nextRot: TileRotationConfig = {
        ...state.config.tileRotation,
        ...action.patch,
      };
      return withHistory(state, {
        ...state.config,
        tileRotation: nextRot,
        tileMatrix: {
          ...state.config.tileMatrix,
          enabled: nextRot.rule === 'matrix',
        },
      });
    }

    case 'STEP_TILE_OVERRIDE': {
      const order = Math.max(1, Math.round(action.order));
      if (order <= 1) return state;
      const curOverrides = { ...state.config.tileRotation.overrides };
      const prev = curOverrides[action.instanceKey] ?? 0;
      const nextVal = (((prev + action.delta) % order) + order) % order;
      if (nextVal === 0) {
        delete curOverrides[action.instanceKey];
      } else {
        if (!(action.instanceKey in curOverrides)) {
          const keys = Object.keys(curOverrides);
          if (keys.length >= 2000) {
            delete curOverrides[keys[0]];
          }
        }
        curOverrides[action.instanceKey] = nextVal;
      }
      return withHistory(state, {
        ...state.config,
        tileRotation: {
          ...state.config.tileRotation,
          overrides: curOverrides,
        },
      });
    }

    case 'CLEAR_TILE_OVERRIDE': {
      if (!(action.instanceKey in state.config.tileRotation.overrides)) return state;
      const curOverrides = { ...state.config.tileRotation.overrides };
      delete curOverrides[action.instanceKey];
      return withHistory(state, {
        ...state.config,
        tileRotation: {
          ...state.config.tileRotation,
          overrides: curOverrides,
        },
      });
    }

    case 'CLEAR_ALL_TILE_OVERRIDES':
      return withHistory(state, {
        ...state.config,
        tileRotation: {
          ...state.config.tileRotation,
          overrides: {},
        },
      });

    case 'SET_PATTERN_EXTENT':
      return {
        ...state,
        config: {
          ...state.config,
          patternExtent: Math.max(0, Math.min(40, Math.round(action.extent))),
        },
      };

    case 'SET_CAMERA':
      return { ...state, camera: action.camera };

    case 'RESET_CAMERA':
      return { ...state, camera: { x: 0, y: 0, zoom: 1 } };

    case 'SELECT_SLOT':
      return { ...state, selectedSlotId: action.slotId };

    case 'SELECT_LAYER':
      return {
        ...state,
        selectedLayerId: action.layerId,
        selectedAnchorIndex: action.anchorIndex ?? null,
      };

    case 'SELECT_ANCHOR':
      return { ...state, selectedAnchorIndex: action.index };

    case 'SELECT_ESCHER_NODE':
      return { ...state, selectedEscherNode: action.node };

    case 'SET_TOOL':
      return { ...state, activeTool: action.tool };

    case 'SET_FREEHAND_SMOOTHNESS':
      return { ...state, freehandSmoothness: Math.max(1, Math.min(12, action.value)) };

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

    case 'PUSH_HISTORY_SNAPSHOT': {
      const nextPast = [...state.historyPast, state.config];
      if (nextPast.length > MAX_HISTORY) nextPast.shift();
      return { ...state, historyPast: nextPast, historyFuture: [] };
    }

    case 'UNDO': {
      if (state.historyPast.length === 0) return state;
      const previous = state.historyPast[state.historyPast.length - 1];
      const nextPast = state.historyPast.slice(0, -1);
      const layerStillExists =
        state.selectedLayerId &&
        previous.layers.some((l) => l.id === state.selectedLayerId);
      return {
        ...state,
        config: previous,
        historyPast: nextPast,
        historyFuture: [state.config, ...state.historyFuture].slice(0, MAX_HISTORY),
        selectedLayerId: layerStillExists ? state.selectedLayerId : null,
        selectedAnchorIndex: null,
        selectedEscherNode: null,
      };
    }

    case 'REDO': {
      if (state.historyFuture.length === 0) return state;
      const next = state.historyFuture[0];
      const nextFuture = state.historyFuture.slice(1);
      const layerStillExists =
        state.selectedLayerId &&
        next.layers.some((l) => l.id === state.selectedLayerId);
      return {
        ...state,
        config: next,
        historyPast: [...state.historyPast, state.config].slice(-MAX_HISTORY),
        historyFuture: nextFuture,
        selectedLayerId: layerStillExists ? state.selectedLayerId : null,
        selectedAnchorIndex: null,
        selectedEscherNode: null,
      };
    }

    case 'ADD_LAYER': {
      const shouldHideDemo =
        state.config.layers.length === 0 && state.config.demoMotif !== 'none';
      const nextConfig: PatternConfig = {
        ...state.config,
        demoMotif: shouldHideDemo ? 'none' : state.config.demoMotif,
        layers: [...state.config.layers, action.layer],
      };
      return {
        ...withHistory(state, nextConfig),
        selectedSlotId: action.layer.slotId,
        selectedLayerId: action.layer.id,
        selectedAnchorIndex: null,
      };
    }

    case 'UPDATE_LAYER': {
      const nextLayers = state.config.layers.map((l) =>
        l.id === action.layerId ? ({ ...l, ...action.patch } as PatternLayer) : l
      );
      return withHistory(state, { ...state.config, layers: nextLayers });
    }

    case 'UPDATE_LAYER_TRANSIENT': {
      const nextLayers = state.config.layers.map((l) =>
        l.id === action.layerId ? ({ ...l, ...action.patch } as PatternLayer) : l
      );
      return {
        ...state,
        config: { ...state.config, layers: nextLayers },
      };
    }

    case 'DELETE_LAYER': {
      const nextLayers = state.config.layers.filter((l) => l.id !== action.layerId);
      const nextSelected =
        state.selectedLayerId === action.layerId
          ? (nextLayers[nextLayers.length - 1]?.id ?? null)
          : state.selectedLayerId;
      return {
        ...withHistory(state, { ...state.config, layers: nextLayers }),
        selectedLayerId: nextSelected,
        selectedAnchorIndex: null,
      };
    }

    case 'DUPLICATE_LAYER': {
      const source = state.config.layers.find((l) => l.id === action.layerId);
      if (!source) return state;
      const copy = cloneLayer(source);
      copy.id = createLayerId();
      copy.name = `${source.name} (cópia)`;
      copy.transform = {
        ...copy.transform,
        x: copy.transform.x + 16,
        y: copy.transform.y + 16,
      };
      const idx = state.config.layers.findIndex((l) => l.id === action.layerId);
      const nextLayers = [...state.config.layers];
      nextLayers.splice(idx + 1, 0, copy);
      return {
        ...withHistory(state, { ...state.config, layers: nextLayers }),
        selectedLayerId: copy.id,
        selectedAnchorIndex: null,
      };
    }

    case 'REORDER_LAYER': {
      const idx = state.config.layers.findIndex((l) => l.id === action.layerId);
      if (idx < 0) return state;
      const targetIdx = action.direction === 'up' ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= state.config.layers.length) return state;
      const nextLayers = [...state.config.layers];
      const [moved] = nextLayers.splice(idx, 1);
      nextLayers.splice(targetIdx, 0, moved);
      return withHistory(state, { ...state.config, layers: nextLayers });
    }

    case 'COPY_SELECTED_LAYER': {
      const found = state.config.layers.find((l) => l.id === state.selectedLayerId);
      if (!found) return state;
      return { ...state, clipboardLayer: cloneLayer(found) };
    }

    case 'PASTE_LAYER': {
      if (!state.clipboardLayer) return state;
      const pasted = cloneLayer(state.clipboardLayer);
      pasted.id = createLayerId();
      pasted.slotId = state.selectedSlotId;
      pasted.name = `${pasted.name} (colado)`;
      pasted.transform = {
        ...pasted.transform,
        x: pasted.transform.x + 18,
        y: pasted.transform.y + 18,
      };
      return {
        ...withHistory(state, {
          ...state.config,
          layers: [...state.config.layers, pasted],
        }),
        selectedLayerId: pasted.id,
        selectedAnchorIndex: null,
      };
    }

    case 'ADD_SWATCH': {
      const id = createLayerId('sw');
      const nextSwatches = [
        ...state.config.swatches,
        {
          id,
          name: action.name ?? `Cor ${state.config.swatches.length + 1}`,
          hex: action.hex ?? '#ec4899',
        },
      ];
      return withHistory(state, { ...state.config, swatches: nextSwatches });
    }

    case 'UPDATE_SWATCH': {
      const nextSwatches = state.config.swatches.map((s) =>
        s.id === action.id ? { ...s, ...action.patch } : s
      );
      const nextLayers = action.patch.hex
        ? state.config.layers.map((l) => ({
            ...l,
            fillColor: l.fillSwatchId === action.id ? action.patch.hex! : l.fillColor,
            strokeColor: l.strokeSwatchId === action.id ? action.patch.hex! : l.strokeColor,
          }))
        : state.config.layers;
      return {
        ...state,
        config: {
          ...state.config,
          swatches: nextSwatches,
          layers: nextLayers,
        },
      };
    }

    case 'DELETE_SWATCH': {
      const removed = state.config.swatches.find((s) => s.id === action.id);
      const nextSwatches = state.config.swatches.filter((s) => s.id !== action.id);
      const nextLayers = state.config.layers.map((l) => ({
        ...l,
        fillColor:
          l.fillSwatchId === action.id && removed ? removed.hex : l.fillColor,
        fillSwatchId: l.fillSwatchId === action.id ? null : l.fillSwatchId,
        strokeColor:
          l.strokeSwatchId === action.id && removed ? removed.hex : l.strokeColor,
        strokeSwatchId: l.strokeSwatchId === action.id ? null : l.strokeSwatchId,
      }));
      return withHistory(state, {
        ...state.config,
        swatches: nextSwatches,
        layers: nextLayers,
      });
    }

    case 'UPDATE_ESCHER_EDGE':
      return withHistory(state, {
        ...state.config,
        escherEdgeCurves: {
          ...state.config.escherEdgeCurves,
          [action.curveKey]: action.anchors,
        },
      });

    case 'UPDATE_ESCHER_EDGE_TRANSIENT':
      return {
        ...state,
        config: {
          ...state.config,
          escherEdgeCurves: {
            ...state.config.escherEdgeCurves,
            [action.curveKey]: action.anchors,
          },
        },
      };

    case 'UPDATE_ESCHER_VERTICES':
      return withHistory(state, {
        ...state.config,
        escherVertices: {
          ...(state.config.escherVertices ?? {}),
          [action.preset]: action.vertices,
        },
      });

    case 'UPDATE_ESCHER_VERTICES_TRANSIENT':
      return {
        ...state,
        config: {
          ...state.config,
          escherVertices: {
            ...(state.config.escherVertices ?? {}),
            [action.preset]: action.vertices,
          },
        },
      };

    case 'RESET_ESCHER_VERTICES': {
      const nextVerts = { ...(state.config.escherVertices ?? {}) };
      delete nextVerts[state.config.escherPreset];
      return withHistory(state, {
        ...state.config,
        escherVertices: nextVerts,
      });
    }

    case 'RESET_ESCHER_EDGES': {
      const masters = getEscherMasterEdges(state.config.escherPreset);
      const nextCurves = { ...state.config.escherEdgeCurves };
      for (const m of masters) {
        nextCurves[m.curveKey] = createStraightEscherCurve(m.ruleKind);
      }
      return {
        ...withHistory(state, { ...state.config, escherEdgeCurves: nextCurves }),
        selectedEscherNode: null,
      };
    }

    case 'RANDOMIZE_ESCHER_EDGES': {
      const masters = getEscherMasterEdges(state.config.escherPreset);
      const nextCurves = { ...state.config.escherEdgeCurves };
      for (const m of masters) {
        nextCurves[m.curveKey] = createRandomEscherCurve(m.ruleKind);
      }
      return {
        ...withHistory(state, { ...state.config, escherEdgeCurves: nextCurves }),
        selectedEscherNode: null,
      };
    }

    case 'APPLY_ESCHER_PALETTE':
      return withHistory(state, {
        ...state.config,
        alternatingColoring: true,
        alternatingColorCount: action.count,
        alternatingPalette: action.palette,
      });

    case 'REPLACE_BITMAP_DATA': {
      const nextLayers = state.config.layers.map((l) =>
        l.id === action.layerId && l.kind === 'bitmap'
          ? {
              ...l,
              dataUrl: action.dataUrl,
              naturalWidth: action.naturalWidth,
              naturalHeight: action.naturalHeight,
              fileName: action.fileName ?? l.fileName,
            }
          : l
      );
      return withHistory(state, { ...state.config, layers: nextLayers });
    }

    case 'REALIGN_BITMAP_TO_SLOT': {
      const cx = (action.slotBounds.minX + action.slotBounds.maxX) * 0.5;
      const cy = (action.slotBounds.minY + action.slotBounds.maxY) * 0.5;
      const w = action.slotBounds.maxX - action.slotBounds.minX;
      const h = action.slotBounds.maxY - action.slotBounds.minY;
      const nextLayers = state.config.layers.map((l) =>
        l.id === action.layerId && l.kind === 'bitmap'
          ? {
              ...l,
              width: w,
              height: h,
              autoAligned: true,
              bleedRatio: action.bleedRatio,
              transform: { x: cx, y: cy, scaleX: 1, scaleY: 1, rotation: 0 },
            }
          : l
      );
      return withHistory(state, { ...state.config, layers: nextLayers });
    }

    case 'LOAD_PROJECT':
      return {
        ...state,
        config: action.config,
        historyPast: [],
        historyFuture: [],
        camera: { x: 0, y: 0, zoom: 1 },
        selectedSlotId: 'slot-a',
        selectedLayerId: null,
        selectedAnchorIndex: null,
        selectedEscherNode: null,
        currentProjectId: action.projectId,
        currentProjectName: action.name,
        isDirty: action.markClean ? false : true,
      };

    case 'NEW_PROJECT':
      return {
        ...INITIAL_STATE,
        config: JSON.parse(JSON.stringify(INITIAL_PATTERN_CONFIG)) as PatternConfig,
        view: { ...state.view },
      };

    case 'SET_PROJECT_META':
      return {
        ...state,
        currentProjectId:
          action.projectId !== undefined ? action.projectId : state.currentProjectId,
        currentProjectName:
          action.name !== undefined ? action.name : state.currentProjectName,
        isDirty: action.isDirty !== undefined ? action.isDirty : state.isDirty,
      };

    case 'TOGGLE_SPLIT_VIEW':
      return {
        ...state,
        view: { ...state.view, splitView: !state.view.splitView },
      };

    case 'CYCLE_VALUE_CHECK': {
      const order: ViewSettings['valueCheckMode'][] = ['off', 'grayscale', 'silhouette'];
      const next =
        order[(order.indexOf(state.view.valueCheckMode) + 1) % order.length];
      return {
        ...state,
        view: { ...state.view, valueCheckMode: next },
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
