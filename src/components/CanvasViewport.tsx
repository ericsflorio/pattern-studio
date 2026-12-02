import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createLayerId,
  fitFreehandToBezier,
  getAnchorMode,
  getGhostHandleOffset,
  getLayerLocalBounds,
  getLayerTransformMatrix,
  hitTestBezierSegment,
  hitTestLayer,
  insertNodeOnAnchors,
  recenterPathLayer,
  recomputeAutoSmoothAnchors,
  setAnchorMode,
  splitBezierSegment,
  updateAnchorHandle,
} from '../engine/bezierUtils.ts';
import { renderPatternCanvas } from '../engine/canvasRenderer.ts';
import {
  getDefaultEscherNormVertices,
  hasAnyMovableEscherVertex,
  moveEscherVertex,
  slotToNormalizedDelta,
  slotToNormalizedPoint,
} from '../engine/escherEngine.ts';
import { readImageFile } from '../engine/imageCache.ts';
import {
  applyMat,
  matInvert,
  matMultiply,
  matRotate,
  pointInPolygon,
  vecDist,
} from '../engine/math2d.ts';
import { extractPatternStudioMeta } from '../export/pngMetadata.ts';
import { usePatternStore } from '../store/usePatternStore.ts';
import type {
  ActiveTool,
  BezierAnchor,
  BezierNodeMode,
  BitmapLayer,
  Bounds2D,
  EscherEdgeGuide,
  EscherPresetId,
  PathLayer,
  PatternLayer,
  PrimitiveKind,
  PrimitiveLayer,
  TileInstance,
  TileSlot,
  TilingResult,
  Vec2,
} from '../types/pattern.ts';

interface CanvasViewportProps {
  tiling: TilingResult;
  onViewportBoundsChange: (bounds: Bounds2D) => void;
  onQuickSave?: () => void;
}

const ESCHER_SNAP_STEP = 0.05;

function snapStep(value: number, step = ESCHER_SNAP_STEP): number {
  return Math.round(value / step) * step;
}

function snapEscherEdgePoint(pt: Vec2, isShift: boolean): Vec2 {
  if (!isShift) return pt;
  return {
    x: Math.max(0.01, Math.min(0.99, snapStep(pt.x))),
    y: snapStep(pt.y),
  };
}

function snapEscherHandlePoint(pt: Vec2, isShift: boolean): Vec2 {
  if (!isShift) return pt;
  return {
    x: snapStep(pt.x),
    y: snapStep(pt.y),
  };
}

function snapEscherVertexNorm(
  preset: EscherPresetId,
  pt: Vec2,
  isShift: boolean
): Vec2 {
  if (!isShift) return pt;
  if (preset === 'escher-hex-c3' || preset === 'escher-hex-t') {
    const r = snapStep(Math.hypot(pt.x, pt.y));
    const angleStep = Math.PI / 12; // 15 deg
    const angle = Math.round(Math.atan2(pt.y, pt.x) / angleStep) * angleStep;
    return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  }
  return { x: snapStep(pt.x), y: snapStep(pt.y) };
}

function normalizedPointToSlot(start: Vec2, end: Vec2, normPt: Vec2): Vec2 {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return {
    x: start.x + dx * normPt.x - dy * normPt.y,
    y: start.y + dy * normPt.x + dx * normPt.y,
  };
}

const PRIMITIVE_TOOLS: readonly PrimitiveKind[] = [
  'rect',
  'ellipse',
  'triangle',
  'polygon',
  'star',
  'line',
];

const PRIMITIVE_NAMES: Record<PrimitiveKind, string> = {
  rect: 'Retângulo',
  ellipse: 'Elipse',
  triangle: 'Triângulo',
  polygon: 'Polígono',
  star: 'Estrela',
  line: 'Linha',
};

function isPrimitiveTool(t: ActiveTool): t is PrimitiveKind {
  return (PRIMITIVE_TOOLS as readonly string[]).includes(t);
}

type GizmoHandle =
  | 'rotate'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

type DragMode =
  | { kind: 'none' }
  | { kind: 'pan'; startX: number; startY: number; camX: number; camY: number }
  | {
      kind: 'move-layer';
      layerId: string;
      slotId: string;
      startSlotPt: Vec2;
      origX: number;
      origY: number;
    }
  | {
      kind: 'rotate-layer';
      layerId: string;
      slotId: string;
      centerWorld: Vec2;
      startAngle: number;
      origRot: number;
    }
  | {
      kind: 'scale-layer';
      layerId: string;
      slotId: string;
      handle: GizmoHandle;
      origScaleX: number;
      origScaleY: number;
      origX: number;
      origY: number;
      bounds: Bounds2D;
    }
  | {
      kind: 'draw-primitive';
      primitive: PrimitiveKind;
      slotId: string;
      startSlotPt: Vec2;
    }
  | {
      kind: 'draw-freehand';
      slotId: string;
      points: Vec2[];
    }
  | {
      kind: 'pen-handle';
      slotId: string;
    }
  | {
      kind: 'drag-anchor';
      layerId: string;
      slotId: string;
      anchorIndex: number;
    }
  | {
      kind: 'drag-handle';
      layerId: string;
      slotId: string;
      anchorIndex: number;
      which: 'in' | 'out';
    }
  | {
      kind: 'escher-anchor';
      guide: EscherEdgeGuide;
      anchorIndex: number;
      normAnchors: BezierAnchor[];
    }
  | {
      kind: 'escher-handle';
      guide: EscherEdgeGuide;
      anchorIndex: number;
      which: 'in' | 'out';
      normAnchors: BezierAnchor[];
    }
  | {
      kind: 'escher-vertex';
      preset: EscherPresetId;
      slotId: string;
      vertexIndex: number;
      startNormVerts: Vec2[];
    };

/** Snaps a slot-local point to the slot's center, vertices, or edge midpoints. */
function snapSlotPoint(
  slotPt: Vec2,
  slot: TileSlot | undefined,
  zoom: number,
  enabled: boolean
): { point: Vec2; snapped: boolean } {
  if (!enabled || !slot) return { point: slotPt, snapped: false };
  const threshold = 10 / Math.max(0.2, zoom);
  const candidates: Vec2[] = [{ x: 0, y: 0 }];
  for (let i = 0; i < slot.polygon.length; i++) {
    const a = slot.polygon[i];
    const b = slot.polygon[(i + 1) % slot.polygon.length];
    candidates.push(a);
    candidates.push({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
  }
  let best = slotPt;
  let bestD = threshold;
  let snapped = false;
  for (const c of candidates) {
    const d = vecDist(slotPt, c);
    if (d < bestD) {
      bestD = d;
      best = c;
      snapped = true;
    }
  }
  return { point: best, snapped };
}

/** Extracts normalized (u, v) anchors from a Master EscherEdgeGuide. */
function guideToNormalizedAnchors(guide: EscherEdgeGuide): BezierAnchor[] {
  return guide.anchorsSlot.map((a) => ({
    pos: slotToNormalizedPoint(guide.start, guide.end, a.pos),
    inHandle: slotToNormalizedDelta(guide.start, guide.end, a.inHandle),
    outHandle: slotToNormalizedDelta(guide.start, guide.end, a.outHandle),
    symmetric: a.symmetric,
    mode: a.mode,
  }));
}

const NODE_MODE_OPTIONS: ReadonlyArray<{
  mode: BezierNodeMode;
  label: string;
  hint: string;
}> = [
  { mode: 'auto-corner', label: 'Quina', hint: 'Quebrado Automático: quina seca sem alças' },
  { mode: 'free', label: 'Livre', hint: 'Quebrado Assimétrico: alças com ângulo e tamanho independentes' },
  { mode: 'smooth-symmetric', label: 'Simétrico', hint: 'Suave Simétrico: alças alinhadas com mesmo comprimento' },
  { mode: 'smooth-aligned', label: 'Alinhado', hint: 'Suave Assimétrico: alças na mesma direção, tamanhos livres' },
  { mode: 'auto-smooth', label: 'Auto', hint: 'Suave Automático: curvatura calculada pelos vizinhos' },
];

export const CanvasViewport: React.FC<CanvasViewportProps> = ({
  tiling,
  onViewportBoundsChange,
  onQuickSave,
}) => {
  const { state, dispatch } = usePatternStore();
  const {
    config,
    camera,
    view,
    selectedSlotId,
    selectedLayerId,
    selectedAnchorIndex,
    selectedEscherNode,
    activeTool,
    freehandSmoothness,
  } = state;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 900, height: 650 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [cursorWorld, setCursorWorld] = useState<Vec2>({ x: 0, y: 0 });
  const [snapWorldPt, setSnapWorldPt] = useState<Vec2 | null>(null);
  const [imageLoadVersion, setImageLoadVersion] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [hoveredTileKey, setHoveredTileKey] = useState<string | null>(null);
  const [selectedEscherVertex, setSelectedEscherVertex] = useState<{
    slotId: string;
    vertexIndex: number;
  } | null>(null);

  useEffect(() => {
    setSelectedEscherVertex(null);
  }, [config.escherPreset, config.category]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3500);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const [draftLayer, setDraftLayer] = useState<PatternLayer | null>(null);
  const [penDraft, setPenDraft] = useState<{
    slotId: string;
    anchors: BezierAnchor[];
    cursorSlotPt: Vec2 | null;
    hoverClosingAnchor: boolean;
  } | null>(null);
  const [freehandDraft, setFreehandDraft] = useState<{
    slotId: string;
    points: Vec2[];
    strokeColor: string;
    strokeWidth: number;
  } | null>(null);

  const dragRef = useRef<DragMode>({ kind: 'none' });

  const selectedLayer = useMemo(
    () => config.layers.find((l) => l.id === selectedLayerId) ?? null,
    [config.layers, selectedLayerId]
  );

  const primaryBySlot = useMemo(() => {
    const map = new Map<string, TileInstance>();
    for (const inst of tiling.instances) {
      if (inst.isPrimary && !map.has(inst.slotId)) {
        map.set(inst.slotId, inst);
      }
    }
    return map;
  }, [tiling.instances]);

  const slotMap = useMemo(
    () => new Map(tiling.slots.map((s) => [s.id, s])),
    [tiling.slots]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, Math.floor(entry.contentRect.width));
        const h = Math.max(100, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const viewportBounds = useMemo<Bounds2D>(() => {
    const halfW = size.width / (2 * camera.zoom);
    const halfH = size.height / (2 * camera.zoom);
    const centerX = -camera.x / camera.zoom;
    const centerY = -camera.y / camera.zoom;
    return {
      minX: centerX - halfW,
      maxX: centerX + halfW,
      minY: centerY - halfH,
      maxY: centerY + halfH,
    };
  }, [size.width, size.height, camera]);

  useEffect(() => {
    onViewportBoundsChange(viewportBounds);
  }, [viewportBounds, onViewportBoundsChange]);

  const commitPenPath = useCallback(
    (closed: boolean) => {
      if (!penDraft || penDraft.anchors.length < 2) {
        setPenDraft(null);
        return;
      }
      const primarySwatch = config.swatches[0];
      const rawPath: PathLayer = {
        id: createLayerId('path'),
        slotId: penDraft.slotId,
        name: `Curva Bezier ${config.layers.length + 1}`,
        visible: true,
        locked: false,
        opacity: 1,
        transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
        fillEnabled: closed,
        fillColor: primarySwatch?.hex ?? '#38bdf8',
        fillSwatchId: primarySwatch?.id ?? null,
        strokeEnabled: true,
        strokeColor: '#f8fafc',
        strokeSwatchId: null,
        strokeWidth: 2.5,
        kind: 'path',
        anchors: penDraft.anchors,
        closed,
      };
      dispatch({ type: 'ADD_LAYER', layer: recenterPathLayer(rawPath) });
      setPenDraft(null);
    },
    [penDraft, config.layers.length, config.swatches, dispatch]
  );

  useEffect(() => {
    if (activeTool !== 'pen' && penDraft) {
      setPenDraft(null);
    }
    if (activeTool !== 'freehand' && freehandDraft) {
      setFreehandDraft(null);
    }
  }, [activeTool, penDraft, freehandDraft]);

  // Global keyboard shortcuts
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused(e.target)) return;

      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (ctrl && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) dispatch({ type: 'REDO' });
        else dispatch({ type: 'UNDO' });
        return;
      }
      if (ctrl && key === 's') {
        e.preventDefault();
        onQuickSave?.();
        return;
      }
      if (ctrl && key === 'y') {
        e.preventDefault();
        dispatch({ type: 'REDO' });
        return;
      }
      if (ctrl && key === 'd') {
        e.preventDefault();
        if (selectedLayerId) dispatch({ type: 'DUPLICATE_LAYER', layerId: selectedLayerId });
        return;
      }
      if (ctrl && key === 'c') {
        e.preventDefault();
        dispatch({ type: 'COPY_SELECTED_LAYER' });
        return;
      }
      if (ctrl && key === 'v') {
        e.preventDefault();
        dispatch({ type: 'PASTE_LAYER' });
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (key === 'enter' && activeTool === 'pen' && penDraft) {
        e.preventDefault();
        commitPenPath(false);
        return;
      }
      if (key === 'escape' && activeTool === 'pen' && penDraft) {
        e.preventDefault();
        if (penDraft.anchors.length >= 2) commitPenPath(false);
        else setPenDraft(null);
        return;
      }

      if ((key === 'delete' || key === 'backspace') && !ctrl) {
        // Delete interior Escher anchor if selected
        if (activeTool === 'escher' && selectedEscherNode && tiling.escherEdgeGuides) {
          const guide = tiling.escherEdgeGuides.find(
            (g) => g.isMaster && g.curveKey === selectedEscherNode.curveKey
          );
          if (guide) {
            const norm = guideToNormalizedAnchors(guide);
            const idx = selectedEscherNode.anchorIndex;
            if (norm.length > 2 && idx > 0 && idx < norm.length - 1) {
              e.preventDefault();
              dispatch({
                type: 'UPDATE_ESCHER_EDGE',
                curveKey: guide.curveKey,
                anchors: recomputeAutoSmoothAnchors(
                  norm.filter((_, i) => i !== idx),
                  false
                ),
              });
              dispatch({ type: 'SELECT_ESCHER_NODE', node: null });
              return;
            }
          }
        }
        if (
          activeTool === 'node' &&
          selectedLayer?.kind === 'path' &&
          selectedAnchorIndex !== null &&
          selectedLayer.anchors.length > 2
        ) {
          e.preventDefault();
          const nextAnchors = recomputeAutoSmoothAnchors(
            selectedLayer.anchors.filter((_, i) => i !== selectedAnchorIndex),
            selectedLayer.closed
          );
          dispatch({
            type: 'UPDATE_LAYER',
            layerId: selectedLayer.id,
            patch: { anchors: nextAnchors },
          });
          dispatch({ type: 'SELECT_ANCHOR', index: null });
          return;
        }
        if (selectedLayerId) {
          e.preventDefault();
          dispatch({ type: 'DELETE_LAYER', layerId: selectedLayerId });
          return;
        }
      }

      if (ctrl) return;
      if (key === 'v') dispatch({ type: 'SET_TOOL', tool: 'select' });
      else if (key === 'a') dispatch({ type: 'SET_TOOL', tool: 'node' });
      else if (key === 'e') dispatch({ type: 'SET_TOOL', tool: 'escher' });
      else if (key === 'w') dispatch({ type: 'SET_TOOL', tool: 'tile-rotate' });
      else if (key === 'h') dispatch({ type: 'SET_TOOL', tool: 'pan' });
      else if (key === 'p') dispatch({ type: 'SET_TOOL', tool: 'pen' });
      else if (key === 'b') dispatch({ type: 'SET_TOOL', tool: 'freehand' });
      else if (key === 'r') dispatch({ type: 'SET_TOOL', tool: 'rect' });
      else if (key === 'o') dispatch({ type: 'SET_TOOL', tool: 'ellipse' });
      else if (key === 't') dispatch({ type: 'SET_TOOL', tool: 'triangle' });
      else if (key === 'y') dispatch({ type: 'SET_TOOL', tool: 'polygon' });
      else if (key === 's') dispatch({ type: 'SET_TOOL', tool: 'star' });
      else if (key === 'l') dispatch({ type: 'SET_TOOL', tool: 'line' });
      else if (key === 'g')
        dispatch({ type: 'UPDATE_VIEW', patch: { showGuides: !view.showGuides } });
      else if (key === 'n')
        dispatch({ type: 'UPDATE_VIEW', patch: { snapEnabled: !view.snapEnabled } });
      else if (key === 'm') dispatch({ type: 'CYCLE_DEMO_MOTIF' });
      else if (key === 'c')
        dispatch({
          type: 'UPDATE_CONFIG',
          patch: { alternatingColoring: !config.alternatingColoring },
        });
      else if (key === 'k') dispatch({ type: 'CYCLE_VALUE_CHECK' });
      else if (key === '\\') dispatch({ type: 'TOGGLE_SPLIT_VIEW' });
      else if (key === '0') dispatch({ type: 'RESET_CAMERA' });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    dispatch,
    activeTool,
    penDraft,
    commitPenPath,
    selectedLayer,
    selectedLayerId,
    selectedAnchorIndex,
    selectedEscherNode,
    tiling.escherEdgeGuides,
    view.showGuides,
    view.snapEnabled,
    config.alternatingColoring,
    onQuickSave,
  ]);

  // Render Canvas 2D
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderPatternCanvas(ctx, {
      width: size.width,
      height: size.height,
      dpr,
      config,
      tiling,
      camera,
      view,
      selectedSlotId,
      onImageLoaded: () => setImageLoadVersion((v) => v + 1),
      overlay: {
        activeTool,
        selectedLayer,
        selectedAnchorIndex,
        selectedEscherNode,
        draftLayer,
        penDraft,
        freehandDraft,
        snapWorldPt,
        hoveredTileKey: activeTool === 'tile-rotate' ? hoveredTileKey : null,
      },
    });
  }, [
    size,
    config,
    tiling,
    camera,
    view,
    selectedSlotId,
    activeTool,
    selectedLayer,
    selectedAnchorIndex,
    selectedEscherNode,
    draftLayer,
    penDraft,
    freehandDraft,
    snapWorldPt,
    hoveredTileKey,
    imageLoadVersion,
  ]);

  const screenToWorld = (clientX: number, clientY: number): Vec2 => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - size.width / 2 - camera.x) / camera.zoom,
      y: (sy - size.height / 2 - camera.y) / camera.zoom,
    };
  };

  const getPrimaryArtTransform = (slotId: string) => {
    const primary = primaryBySlot.get(slotId);
    if (!primary) return null;
    return primary.contentTransform
      ? matMultiply(primary.transform, primary.contentTransform)
      : primary.transform;
  };

  const worldToSlot = (worldPt: Vec2, slotId: string): Vec2 => {
    const artMat = getPrimaryArtTransform(slotId);
    if (!artMat) return worldPt;
    const inv = matInvert(artMat);
    return inv ? applyMat(inv, worldPt) : worldPt;
  };

  const slotToWorld = (slotPt: Vec2, slotId: string): Vec2 => {
    const artMat = getPrimaryArtTransform(slotId);
    return artMat ? applyMat(artMat, slotPt) : slotPt;
  };

  const hitTestGizmoHandle = (
    worldPt: Vec2,
    layer: PatternLayer
  ): GizmoHandle | null => {
    const artMat = getPrimaryArtTransform(layer.slotId);
    if (!artMat) return null;
    const bounds = getLayerLocalBounds(layer);
    const worldMat = matMultiply(
      artMat,
      getLayerTransformMatrix(layer.transform)
    );
    const midX = (bounds.minX + bounds.maxX) * 0.5;
    const midY = (bounds.minY + bounds.maxY) * 0.5;

    const topMid = applyMat(worldMat, { x: midX, y: bounds.minY });
    const centerW = applyMat(worldMat, { x: midX, y: midY });
    const dir = { x: topMid.x - centerW.x, y: topMid.y - centerW.y };
    const dirLen = Math.hypot(dir.x, dir.y) || 1;
    const invZ = 1 / Math.max(0.15, camera.zoom);
    const rotHandle = {
      x: topMid.x + (dir.x / dirLen) * 26 * invZ,
      y: topMid.y + (dir.y / dirLen) * 26 * invZ,
    };

    const tol = 9 * invZ;
    if (vecDist(worldPt, rotHandle) <= tol) return 'rotate';

    const handles: Array<{ id: GizmoHandle; pt: Vec2 }> = [
      { id: 'nw', pt: { x: bounds.minX, y: bounds.minY } },
      { id: 'n', pt: { x: midX, y: bounds.minY } },
      { id: 'ne', pt: { x: bounds.maxX, y: bounds.minY } },
      { id: 'e', pt: { x: bounds.maxX, y: midY } },
      { id: 'se', pt: { x: bounds.maxX, y: bounds.maxY } },
      { id: 's', pt: { x: midX, y: bounds.maxY } },
      { id: 'sw', pt: { x: bounds.minX, y: bounds.maxY } },
      { id: 'w', pt: { x: bounds.minX, y: midY } },
    ];
    for (const h of handles) {
      if (vecDist(worldPt, applyMat(worldMat, h.pt)) <= tol) {
        return h.id;
      }
    }
    return null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(0.12, Math.min(10, camera.zoom * factor));

    const worldX = (sx - size.width / 2 - camera.x) / camera.zoom;
    const worldY = (sy - size.height / 2 - camera.y) / camera.zoom;
    const nextX = sx - size.width / 2 - worldX * nextZoom;
    const nextY = sy - size.height / 2 - worldY * nextZoom;

    dispatch({
      type: 'SET_CAMERA',
      camera: { x: nextX, y: nextY, zoom: nextZoom },
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const shouldPan =
      activeTool === 'pan' || spacePressed || e.button === 1 || e.button === 2;
    if (shouldPan) {
      dragRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        camX: camera.x,
        camY: camera.y,
      };
      return;
    }

    if (e.button !== 0) return;
    const worldPt = screenToWorld(e.clientX, e.clientY);

    // -1. TILE ROTATE TOOL (Option C individual sparse click override)
    if (activeTool === 'tile-rotate') {
      for (const inst of tiling.instances) {
        const slot = slotMap.get(inst.slotId);
        if (!slot) continue;
        const inv = matInvert(inst.transform);
        if (!inv) continue;
        if (pointInPolygon(applyMat(inv, worldPt), slot.polygon)) {
          const order = slot.rotationalSymmetry ?? 1;
          if (order <= 1) {
            showToast(
              'As bordas deste tile não permitem rotação interna sem quebrar o encaixe.'
            );
            return;
          }
          const instanceKey =
            inst.instanceKey ??
            `${inst.slotId}:${inst.cellCoords.i},${inst.cellCoords.j},${inst.cellCoords.subIndex}`;
          if (e.altKey) {
            dispatch({ type: 'CLEAR_TILE_OVERRIDE', instanceKey });
          } else {
            dispatch({
              type: 'STEP_TILE_OVERRIDE',
              instanceKey,
              delta: e.shiftKey ? -1 : 1,
              order,
            });
          }
          return;
        }
      }
      return;
    }

    // 0. ESCHER SCULPTING TOOL
    if (activeTool === 'escher' && tiling.escherEdgeGuides) {
      const invZ = 1 / Math.max(0.2, camera.zoom);
      const tol = 9 * invZ;
      const masterGuides = tiling.escherEdgeGuides.filter((g) => g.isMaster);

      // Hit-test Master Bezier handles + ghost pull-stubs on selected anchor first
      for (const guide of masterGuides) {
        const primary = primaryBySlot.get(guide.slotId);
        if (!primary) continue;
        const anchors = guide.anchorsSlot;
        for (let i = 0; i < anchors.length; i++) {
          const a = anchors[i];
          const isSelected =
            selectedEscherNode?.curveKey === guide.curveKey &&
            selectedEscherNode.anchorIndex === i;

          if (i > 0) {
            const hasIn = Math.hypot(a.inHandle.x, a.inHandle.y) > 0.8;
            const ghostIn =
              !hasIn && isSelected
                ? getGhostHandleOffset(anchors, i, 'in', false, 22 * invZ)
                : null;
            const handleRelIn = hasIn ? a.inHandle : ghostIn;
            if (handleRelIn) {
              const inW = applyMat(primary.transform, {
                x: a.pos.x + handleRelIn.x,
                y: a.pos.y + handleRelIn.y,
              });
              if (vecDist(worldPt, inW) <= tol) {
                dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
                dispatch({
                  type: 'SELECT_ESCHER_NODE',
                  node: { curveKey: guide.curveKey, anchorIndex: i },
                });
                const normAnchors = guideToNormalizedAnchors(guide);
                if (!hasIn) {
                  // Promote corner to free/aligned with initial handle at grabbed ghost location
                  const curMode = getAnchorMode(normAnchors[i]);
                  if (curMode === 'auto-corner') {
                    normAnchors[i].mode = 'free';
                  }
                }
                dragRef.current = {
                  kind: 'escher-handle',
                  guide,
                  anchorIndex: i,
                  which: 'in',
                  normAnchors,
                };
                return;
              }
            }
          }

          if (i < anchors.length - 1) {
            const hasOut = Math.hypot(a.outHandle.x, a.outHandle.y) > 0.8;
            const ghostOut =
              !hasOut && isSelected
                ? getGhostHandleOffset(anchors, i, 'out', false, 22 * invZ)
                : null;
            const handleRelOut = hasOut ? a.outHandle : ghostOut;
            if (handleRelOut) {
              const outW = applyMat(primary.transform, {
                x: a.pos.x + handleRelOut.x,
                y: a.pos.y + handleRelOut.y,
              });
              if (vecDist(worldPt, outW) <= tol) {
                dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
                dispatch({
                  type: 'SELECT_ESCHER_NODE',
                  node: { curveKey: guide.curveKey, anchorIndex: i },
                });
                const normAnchors = guideToNormalizedAnchors(guide);
                if (!hasOut) {
                  const curMode = getAnchorMode(normAnchors[i]);
                  if (curMode === 'auto-corner') {
                    normAnchors[i].mode = 'free';
                  }
                }
                dragRef.current = {
                  kind: 'escher-handle',
                  guide,
                  anchorIndex: i,
                  which: 'out',
                  normAnchors,
                };
                return;
              }
            }
          }
        }
      }

      // Hit-test interior anchor points on Master edges
      for (const guide of masterGuides) {
        const primary = primaryBySlot.get(guide.slotId);
        if (!primary) continue;
        const anchors = guide.anchorsSlot;
        for (let i = 1; i < anchors.length - 1; i++) {
          const pW = applyMat(primary.transform, anchors[i].pos);
          if (vecDist(worldPt, pW) <= tol) {
            dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
            setSelectedEscherVertex(null);
            dispatch({
              type: 'SELECT_ESCHER_NODE',
              node: { curveKey: guide.curveKey, anchorIndex: i },
            });
            dragRef.current = {
              kind: 'escher-anchor',
              guide,
              anchorIndex: i,
              normAnchors: guideToNormalizedAnchors(guide),
            };
            return;
          }
        }
      }

      // Hit-test C half-edge midpoints (selectable for handle/mode editing, pinned at u=0.5)
      for (const guide of masterGuides) {
        if (!guide.isHalfEdge) continue;
        const primary = primaryBySlot.get(guide.slotId);
        if (!primary) continue;
        const lastIdx = guide.anchorsSlot.length - 1;
        const pW = applyMat(primary.transform, guide.anchorsSlot[lastIdx].pos);
        if (vecDist(worldPt, pW) <= tol) {
          dispatch({
            type: 'SELECT_ESCHER_NODE',
            node: { curveKey: guide.curveKey, anchorIndex: lastIdx },
          });
          return;
        }
      }

      // Hit-test base polygon vertices (movable lattice vertices + selectable endpoints)
      if (tiling.escherVertexHandles) {
        for (const vh of tiling.escherVertexHandles) {
          const primary = primaryBySlot.get(vh.slotId);
          if (!primary) continue;
          const vW = applyMat(primary.transform, vh.posSlot);
          if (vecDist(worldPt, vW) <= tol) {
            // Find matching master edge endpoint so its handles & mode become active immediately
            let matchedNode: { curveKey: string; anchorIndex: number } | null = null;
            for (const g of masterGuides) {
              if (g.slotId !== vh.slotId) continue;
              if (vecDist(g.start, vh.posSlot) < 1e-2) {
                matchedNode = { curveKey: g.curveKey, anchorIndex: 0 };
                break;
              }
              if (!g.isHalfEdge && vecDist(g.end, vh.posSlot) < 1e-2) {
                matchedNode = { curveKey: g.curveKey, anchorIndex: g.anchorsSlot.length - 1 };
                break;
              }
            }
            dispatch({ type: 'SELECT_ESCHER_NODE', node: matchedNode });

            if (vh.movable) {
              setSelectedEscherVertex({ slotId: vh.slotId, vertexIndex: vh.vertexIndex });
              const preset = config.escherPreset;
              const defNorm = getDefaultEscherNormVertices(preset);
              const existing = config.escherVertices?.[preset];
              const startNormVerts =
                existing && existing.length === defNorm.length
                  ? existing.map((v) => ({ ...v }))
                  : defNorm;
              dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
              dragRef.current = {
                kind: 'escher-vertex',
                preset,
                slotId: vh.slotId,
                vertexIndex: vh.vertexIndex,
                startNormVerts,
              };
            } else {
              setSelectedEscherVertex(null);
            }
            return;
          }
        }
      }

      // Hit-test clicking on a Master edge curve segment to insert a new control point
      for (const guide of masterGuides) {
        const slotPt = worldToSlot(worldPt, guide.slotId);
        const segHit = hitTestBezierSegment(
          guide.anchorsSlot,
          false,
          slotPt,
          8 * invZ
        );
        if (segHit) {
          const norm = guideToNormalizedAnchors(guide);
          const nextNorm = recomputeAutoSmoothAnchors(
            splitBezierSegment(norm, false, segHit.segmentIndex, segHit.t),
            false
          );
          const insertedIdx = segHit.segmentIndex + 1;
          // Ensure visible smooth handles if inserted along a straight line
          const inserted = nextNorm[insertedIdx];
          if (
            Math.hypot(inserted.inHandle.x, inserted.inHandle.y) < 0.01 &&
            Math.hypot(inserted.outHandle.x, inserted.outHandle.y) < 0.01
          ) {
            inserted.inHandle = { x: -0.08, y: 0 };
            inserted.outHandle = { x: 0.08, y: 0 };
            inserted.symmetric = true;
            inserted.mode = 'smooth-symmetric';
          }
          dispatch({
            type: 'UPDATE_ESCHER_EDGE',
            curveKey: guide.curveKey,
            anchors: nextNorm,
          });
          dispatch({
            type: 'SELECT_ESCHER_NODE',
            node: { curveKey: guide.curveKey, anchorIndex: insertedIdx },
          });
          return;
        }
      }

      dispatch({ type: 'SELECT_ESCHER_NODE', node: null });
    }

    // 1. PRIMITIVE CREATION TOOLS
    if (isPrimitiveTool(activeTool)) {
      const slot = slotMap.get(selectedSlotId);
      const rawSlotPt = worldToSlot(worldPt, selectedSlotId);
      const snapped = snapSlotPoint(rawSlotPt, slot, camera.zoom, view.snapEnabled);
      dragRef.current = {
        kind: 'draw-primitive',
        primitive: activeTool,
        slotId: selectedSlotId,
        startSlotPt: snapped.point,
      };
      return;
    }

    // 2. FREEHAND TOOL
    if (activeTool === 'freehand') {
      const slotPt = worldToSlot(worldPt, selectedSlotId);
      const primarySwatch = config.swatches[0];
      dragRef.current = {
        kind: 'draw-freehand',
        slotId: selectedSlotId,
        points: [slotPt],
      };
      setFreehandDraft({
        slotId: selectedSlotId,
        points: [slotPt],
        strokeColor: primarySwatch?.hex ?? '#38bdf8',
        strokeWidth: 2.5,
      });
      return;
    }

    // 3. PEN TOOL (Bezier)
    if (activeTool === 'pen') {
      const targetSlotId = penDraft?.slotId ?? selectedSlotId;
      const slot = slotMap.get(targetSlotId);
      const rawSlotPt = worldToSlot(worldPt, targetSlotId);
      const snapped = snapSlotPoint(rawSlotPt, slot, camera.zoom, view.snapEnabled);

      if (penDraft && penDraft.anchors.length >= 2) {
        const firstAnchorWorld = slotToWorld(penDraft.anchors[0].pos, targetSlotId);
        if (vecDist(worldPt, firstAnchorWorld) <= 10 / Math.max(0.2, camera.zoom)) {
          commitPenPath(true);
          return;
        }
      }

      const newAnchor: BezierAnchor = {
        pos: snapped.point,
        inHandle: { x: 0, y: 0 },
        outHandle: { x: 0, y: 0 },
        symmetric: true,
      };
      setPenDraft((prev) => ({
        slotId: targetSlotId,
        anchors: [...(prev?.anchors ?? []), newAnchor],
        cursorSlotPt: snapped.point,
        hoverClosingAnchor: false,
      }));
      dragRef.current = { kind: 'pen-handle', slotId: targetSlotId };
      return;
    }

    // 4. NODE EDIT TOOL (Bezier anchors & handles)
    if (activeTool === 'node') {
      if (selectedLayer && selectedLayer.kind === 'path' && !selectedLayer.locked) {
        const artMat = getPrimaryArtTransform(selectedLayer.slotId);
        if (artMat) {
          const slotToWorldMat = matMultiply(
            artMat,
            getLayerTransformMatrix(selectedLayer.transform)
          );
          const worldToLayerMat = matInvert(slotToWorldMat);
          const invZ = 1 / Math.max(0.2, camera.zoom);
          const tol = 9 * invZ;

          for (let i = 0; i < selectedLayer.anchors.length; i++) {
            const a = selectedLayer.anchors[i];
            const pW = applyMat(slotToWorldMat, a.pos);
            const inW = applyMat(slotToWorldMat, {
              x: a.pos.x + a.inHandle.x,
              y: a.pos.y + a.inHandle.y,
            });
            const hasIn = Math.hypot(inW.x - pW.x, inW.y - pW.y) > 0.8 * invZ;
            const ghostIn =
              !hasIn && i === selectedAnchorIndex
                ? getGhostHandleOffset(
                    selectedLayer.anchors,
                    i,
                    'in',
                    selectedLayer.closed,
                    22 * invZ
                  )
                : null;
            const inTestW = hasIn
              ? inW
              : ghostIn
              ? applyMat(slotToWorldMat, { x: a.pos.x + ghostIn.x, y: a.pos.y + ghostIn.y })
              : null;
            if (inTestW && vecDist(worldPt, inTestW) <= tol) {
              dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
              dispatch({ type: 'SELECT_ANCHOR', index: i });
              dragRef.current = {
                kind: 'drag-handle',
                layerId: selectedLayer.id,
                slotId: selectedLayer.slotId,
                anchorIndex: i,
                which: 'in',
              };
              return;
            }

            const outW = applyMat(slotToWorldMat, {
              x: a.pos.x + a.outHandle.x,
              y: a.pos.y + a.outHandle.y,
            });
            const hasOut = Math.hypot(outW.x - pW.x, outW.y - pW.y) > 0.8 * invZ;
            const ghostOut =
              !hasOut && i === selectedAnchorIndex
                ? getGhostHandleOffset(
                    selectedLayer.anchors,
                    i,
                    'out',
                    selectedLayer.closed,
                    22 * invZ
                  )
                : null;
            const outTestW = hasOut
              ? outW
              : ghostOut
              ? applyMat(slotToWorldMat, { x: a.pos.x + ghostOut.x, y: a.pos.y + ghostOut.y })
              : null;
            if (outTestW && vecDist(worldPt, outTestW) <= tol) {
              dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
              dispatch({ type: 'SELECT_ANCHOR', index: i });
              dragRef.current = {
                kind: 'drag-handle',
                layerId: selectedLayer.id,
                slotId: selectedLayer.slotId,
                anchorIndex: i,
                which: 'out',
              };
              return;
            }
          }

          for (let i = 0; i < selectedLayer.anchors.length; i++) {
            const a = selectedLayer.anchors[i];
            const pW = applyMat(slotToWorldMat, a.pos);
            if (vecDist(worldPt, pW) <= tol) {
              dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
              dispatch({ type: 'SELECT_ANCHOR', index: i });
              dragRef.current = {
                kind: 'drag-anchor',
                layerId: selectedLayer.id,
                slotId: selectedLayer.slotId,
                anchorIndex: i,
              };
              return;
            }
          }

          if (worldToLayerMat) {
            const layerLocalPt = applyMat(worldToLayerMat, worldPt);
            const segHit = hitTestBezierSegment(
              selectedLayer.anchors,
              selectedLayer.closed,
              layerLocalPt,
              8 * invZ
            );
            if (segHit) {
              const nextAnchors = recomputeAutoSmoothAnchors(
                splitBezierSegment(
                  selectedLayer.anchors,
                  selectedLayer.closed,
                  segHit.segmentIndex,
                  segHit.t
                ),
                selectedLayer.closed
              );
              dispatch({
                type: 'UPDATE_LAYER',
                layerId: selectedLayer.id,
                patch: { anchors: nextAnchors },
              });
              dispatch({ type: 'SELECT_ANCHOR', index: segHit.segmentIndex + 1 });
              return;
            }
          }
        }
      }
    }

    // 5. SELECT TOOL: Gizmo handles first
    if (activeTool === 'select' && selectedLayer && !selectedLayer.locked) {
      const handle = hitTestGizmoHandle(worldPt, selectedLayer);
      if (handle) {
        if (selectedLayer.kind === 'bitmap' && selectedLayer.autoAligned) {
          showToast(
            'Imagem travada em alinhamento 1:1 — clique em "Travado 1:1" no painel Desenho para mover manualmente.'
          );
          return;
        }
        dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
        if (handle === 'rotate') {
          const artMat = getPrimaryArtTransform(selectedLayer.slotId);
          const centerWorld = artMat
            ? applyMat(artMat, {
                x: selectedLayer.transform.x,
                y: selectedLayer.transform.y,
              })
            : worldPt;
          const startAngle = Math.atan2(
            worldPt.y - centerWorld.y,
            worldPt.x - centerWorld.x
          );
          dragRef.current = {
            kind: 'rotate-layer',
            layerId: selectedLayer.id,
            slotId: selectedLayer.slotId,
            centerWorld,
            startAngle,
            origRot: selectedLayer.transform.rotation,
          };
          return;
        }
        dragRef.current = {
          kind: 'scale-layer',
          layerId: selectedLayer.id,
          slotId: selectedLayer.slotId,
          handle,
          origScaleX: selectedLayer.transform.scaleX,
          origScaleY: selectedLayer.transform.scaleY,
          origX: selectedLayer.transform.x,
          origY: selectedLayer.transform.y,
          bounds: getLayerLocalBounds(selectedLayer),
        };
        return;
      }
    }

    // Hit-test layers on primary tiles (when not in Escher sculpting mode)
    if (activeTool !== 'escher') {
      const strokeTol = 8 / Math.max(0.2, camera.zoom);
      for (let i = config.layers.length - 1; i >= 0; i--) {
        const layer = config.layers[i];
        if (!layer.visible || layer.locked) continue;
        const slotPt = worldToSlot(worldPt, layer.slotId);
        if (hitTestLayer(layer, slotPt, strokeTol)) {
          dispatch({ type: 'SELECT_SLOT', slotId: layer.slotId });
          dispatch({ type: 'SELECT_LAYER', layerId: layer.id });
          if (activeTool === 'select') {
            if (layer.kind === 'bitmap' && layer.autoAligned) {
              showToast(
                'Imagem travada 1:1 — clique em "Travado 1:1" no painel Desenho para mover/escalar.'
              );
              return;
            }
            dispatch({ type: 'PUSH_HISTORY_SNAPSHOT' });
            dragRef.current = {
              kind: 'move-layer',
              layerId: layer.id,
              slotId: layer.slotId,
              startSlotPt: slotPt,
              origX: layer.transform.x,
              origY: layer.transform.y,
            };
          }
          return;
        }
      }
    }

    // Otherwise hit-test tile slot background
    for (const inst of tiling.instances) {
      const slot = slotMap.get(inst.slotId);
      if (!slot) continue;
      const inv = matInvert(inst.transform);
      if (!inv) continue;
      if (pointInPolygon(applyMat(inv, worldPt), slot.polygon)) {
        dispatch({ type: 'SELECT_SLOT', slotId: slot.id });
        dispatch({ type: 'SELECT_LAYER', layerId: null });
        return;
      }
    }
    dispatch({ type: 'SELECT_LAYER', layerId: null });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const worldPt = screenToWorld(e.clientX, e.clientY);
    setCursorWorld(worldPt);
    const drag = dragRef.current;

    if (drag.kind === 'pan') {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      dispatch({
        type: 'SET_CAMERA',
        camera: { ...camera, x: drag.camX + dx, y: drag.camY + dy },
      });
      return;
    }

    if (drag.kind === 'escher-anchor') {
      const slotPt = worldToSlot(worldPt, drag.guide.slotId);
      const rawNormPt = slotToNormalizedPoint(drag.guide.start, drag.guide.end, slotPt);
      const normPt = snapEscherEdgePoint(rawNormPt, e.shiftKey);
      setSnapWorldPt(
        e.shiftKey
          ? slotToWorld(
              normalizedPointToSlot(drag.guide.start, drag.guide.end, normPt),
              drag.guide.slotId
            )
          : null
      );
      const moved = drag.normAnchors.map((a, i) =>
        i === drag.anchorIndex ? { ...a, pos: { x: normPt.x, y: normPt.y } } : a
      );
      const nextNorm = recomputeAutoSmoothAnchors(moved, false);
      dispatch({
        type: 'UPDATE_ESCHER_EDGE_TRANSIENT',
        curveKey: drag.guide.curveKey,
        anchors: nextNorm,
      });
      return;
    }

    if (drag.kind === 'escher-handle') {
      const slotPt = worldToSlot(worldPt, drag.guide.slotId);
      const rawNormPt = slotToNormalizedPoint(drag.guide.start, drag.guide.end, slotPt);
      const normPt = snapEscherHandlePoint(rawNormPt, e.shiftKey);
      setSnapWorldPt(
        e.shiftKey
          ? slotToWorld(
              normalizedPointToSlot(drag.guide.start, drag.guide.end, normPt),
              drag.guide.slotId
            )
          : null
      );
      const anchor = drag.normAnchors[drag.anchorIndex];
      const delta = {
        x: normPt.x - anchor.pos.x,
        y: normPt.y - anchor.pos.y,
      };
      const nextNorm = updateAnchorHandle(
        drag.normAnchors,
        drag.anchorIndex,
        drag.which,
        delta,
        e.altKey,
        false
      );
      dispatch({
        type: 'UPDATE_ESCHER_EDGE_TRANSIENT',
        curveKey: drag.guide.curveKey,
        anchors: nextNorm,
      });
      return;
    }

    if (drag.kind === 'escher-vertex') {
      const slotPt = worldToSlot(worldPt, drag.slotId);
      const unitScale = Math.max(60, config.tileSize);
      const rawTargetNorm = { x: slotPt.x / unitScale, y: slotPt.y / unitScale };
      const targetNorm = snapEscherVertexNorm(drag.preset, rawTargetNorm, e.shiftKey);
      setSnapWorldPt(
        e.shiftKey
          ? slotToWorld(
              { x: targetNorm.x * unitScale, y: targetNorm.y * unitScale },
              drag.slotId
            )
          : null
      );
      const nextVerts = moveEscherVertex(
        drag.preset,
        drag.startNormVerts,
        drag.vertexIndex,
        targetNorm
      );
      dispatch({
        type: 'UPDATE_ESCHER_VERTICES_TRANSIENT',
        preset: drag.preset,
        vertices: nextVerts,
      });
      return;
    }

    if (drag.kind === 'move-layer') {
      const layer = config.layers.find((l) => l.id === drag.layerId);
      if (!layer) return;
      const slotPt = worldToSlot(worldPt, drag.slotId);
      let dx = slotPt.x - drag.startSlotPt.x;
      let dy = slotPt.y - drag.startSlotPt.y;
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const candidate = { x: drag.origX + dx, y: drag.origY + dy };
      const snapped = snapSlotPoint(
        candidate,
        slotMap.get(drag.slotId),
        camera.zoom,
        view.snapEnabled
      );
      setSnapWorldPt(snapped.snapped ? slotToWorld(snapped.point, drag.slotId) : null);

      dispatch({
        type: 'UPDATE_LAYER_TRANSIENT',
        layerId: layer.id,
        patch: {
          transform: { ...layer.transform, x: snapped.point.x, y: snapped.point.y },
        },
      });
      return;
    }

    if (drag.kind === 'rotate-layer') {
      const layer = config.layers.find((l) => l.id === drag.layerId);
      if (!layer) return;
      const currentAng = Math.atan2(
        worldPt.y - drag.centerWorld.y,
        worldPt.x - drag.centerWorld.x
      );
      let nextRot = drag.origRot + (currentAng - drag.startAngle);
      if (e.shiftKey) {
        const step = (15 * Math.PI) / 180;
        nextRot = Math.round(nextRot / step) * step;
      }
      dispatch({
        type: 'UPDATE_LAYER_TRANSIENT',
        layerId: layer.id,
        patch: { transform: { ...layer.transform, rotation: nextRot } },
      });
      return;
    }

    if (drag.kind === 'scale-layer') {
      const layer = config.layers.find((l) => l.id === drag.layerId);
      if (!layer) return;
      const slotPt = worldToSlot(worldPt, drag.slotId);
      const rel = { x: slotPt.x - drag.origX, y: slotPt.y - drag.origY };
      const unrot = applyMat(matRotate(-layer.transform.rotation), rel);

      const halfW = Math.max(4, (drag.bounds.maxX - drag.bounds.minX) * 0.5);
      const halfH = Math.max(4, (drag.bounds.maxY - drag.bounds.minY) * 0.5);

      let nextSX = drag.origScaleX;
      let nextSY = drag.origScaleY;
      if (drag.handle.includes('e') || drag.handle.includes('w')) {
        const sign = drag.origScaleX < 0 ? -1 : 1;
        nextSX = sign * Math.max(0.08, Math.abs(unrot.x) / halfW);
      }
      if (drag.handle.includes('n') || drag.handle.includes('s')) {
        const sign = drag.origScaleY < 0 ? -1 : 1;
        nextSY = sign * Math.max(0.08, Math.abs(unrot.y) / halfH);
      }
      if (e.shiftKey && drag.handle.length === 2) {
        const ratio = Math.max(
          Math.abs(nextSX / (drag.origScaleX || 1)),
          Math.abs(nextSY / (drag.origScaleY || 1))
        );
        nextSX = drag.origScaleX * ratio;
        nextSY = drag.origScaleY * ratio;
      }

      dispatch({
        type: 'UPDATE_LAYER_TRANSIENT',
        layerId: layer.id,
        patch: {
          transform: { ...layer.transform, scaleX: nextSX, scaleY: nextSY },
        },
      });
      return;
    }

    if (drag.kind === 'draw-primitive') {
      const slot = slotMap.get(drag.slotId);
      const rawPt = worldToSlot(worldPt, drag.slotId);
      const snapped = snapSlotPoint(rawPt, slot, camera.zoom, view.snapEnabled);
      setSnapWorldPt(snapped.snapped ? slotToWorld(snapped.point, drag.slotId) : null);

      const endPt = snapped.point;
      let dx = endPt.x - drag.startSlotPt.x;
      let dy = endPt.y - drag.startSlotPt.y;
      if (e.shiftKey) {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        dx = dx >= 0 ? m : -m;
        dy = dy >= 0 ? m : -m;
      }

      const cx = e.altKey ? drag.startSlotPt.x : drag.startSlotPt.x + dx * 0.5;
      const cy = e.altKey ? drag.startSlotPt.y : drag.startSlotPt.y + dy * 0.5;
      const width = e.altKey ? Math.abs(dx) * 2 : Math.abs(dx);
      const height = e.altKey ? Math.abs(dy) * 2 : Math.abs(dy);
      const lineLen = Math.hypot(dx, dy);
      const lineRot = Math.atan2(dy, dx);

      const primarySwatch = config.swatches[0];
      const draft: PrimitiveLayer = {
        id: 'draft-prim',
        slotId: drag.slotId,
        name: PRIMITIVE_NAMES[drag.primitive],
        visible: true,
        locked: false,
        opacity: 1,
        transform: {
          x: drag.primitive === 'line' ? drag.startSlotPt.x + dx * 0.5 : cx,
          y: drag.primitive === 'line' ? drag.startSlotPt.y + dy * 0.5 : cy,
          scaleX: 1,
          scaleY: 1,
          rotation: drag.primitive === 'line' ? lineRot : 0,
        },
        fillEnabled: drag.primitive !== 'line',
        fillColor: primarySwatch?.hex ?? '#38bdf8',
        fillSwatchId: primarySwatch?.id ?? null,
        strokeEnabled: true,
        strokeColor: '#f8fafc',
        strokeSwatchId: null,
        strokeWidth: drag.primitive === 'line' ? 3 : 2,
        kind: 'primitive',
        primitive: drag.primitive,
        width: drag.primitive === 'line' ? Math.max(4, lineLen) : Math.max(4, width),
        height: drag.primitive === 'line' ? 4 : Math.max(4, height),
        sides: drag.primitive === 'star' ? 5 : 6,
        innerRadiusRatio: 0.45,
      };
      setDraftLayer(draft);
      return;
    }

    if (drag.kind === 'draw-freehand') {
      const slotPt = worldToSlot(worldPt, drag.slotId);
      const last = drag.points[drag.points.length - 1];
      if (!last || vecDist(last, slotPt) >= 3 / Math.max(0.3, camera.zoom)) {
        drag.points.push(slotPt);
        setFreehandDraft((prev) =>
          prev ? { ...prev, points: [...drag.points] } : null
        );
      }
      return;
    }

    if (drag.kind === 'pen-handle' && penDraft) {
      const slotPt = worldToSlot(worldPt, drag.slotId);
      setPenDraft((prev) => {
        if (!prev || prev.anchors.length === 0) return prev;
        const idx = prev.anchors.length - 1;
        const last = prev.anchors[idx];
        const outH = { x: slotPt.x - last.pos.x, y: slotPt.y - last.pos.y };
        const nextAnchors = prev.anchors.map((a, i) =>
          i === idx
            ? { ...a, outHandle: outH, inHandle: { x: -outH.x, y: -outH.y }, symmetric: true }
            : a
        );
        return { ...prev, anchors: nextAnchors, cursorSlotPt: slotPt };
      });
      return;
    }

    if (drag.kind === 'drag-anchor' && selectedLayer?.kind === 'path') {
      const primary = primaryBySlot.get(drag.slotId);
      if (!primary) return;
      const slotPt = worldToSlot(worldPt, drag.slotId);
      const snapped = snapSlotPoint(
        slotPt,
        slotMap.get(drag.slotId),
        camera.zoom,
        view.snapEnabled
      );
      setSnapWorldPt(snapped.snapped ? slotToWorld(snapped.point, drag.slotId) : null);

      const invLayer = matInvert(getLayerTransformMatrix(selectedLayer.transform));
      if (!invLayer) return;
      const localPos = applyMat(invLayer, snapped.point);
      const movedAnchors = selectedLayer.anchors.map((a, i) =>
        i === drag.anchorIndex ? { ...a, pos: localPos } : a
      );
      const nextAnchors = recomputeAutoSmoothAnchors(
        movedAnchors,
        selectedLayer.closed
      );
      dispatch({
        type: 'UPDATE_LAYER_TRANSIENT',
        layerId: selectedLayer.id,
        patch: { anchors: nextAnchors },
      });
      return;
    }

    if (drag.kind === 'drag-handle' && selectedLayer?.kind === 'path') {
      const invLayer = matInvert(getLayerTransformMatrix(selectedLayer.transform));
      if (!invLayer) return;
      const slotPt = worldToSlot(worldPt, drag.slotId);
      const localPt = applyMat(invLayer, slotPt);
      const targetAnchor = selectedLayer.anchors[drag.anchorIndex];
      if (!targetAnchor) return;
      const delta = {
        x: localPt.x - targetAnchor.pos.x,
        y: localPt.y - targetAnchor.pos.y,
      };
      const nextAnchors = updateAnchorHandle(
        selectedLayer.anchors,
        drag.anchorIndex,
        drag.which,
        delta,
        e.altKey,
        selectedLayer.closed
      );
      dispatch({
        type: 'UPDATE_LAYER_TRANSIENT',
        layerId: selectedLayer.id,
        patch: { anchors: nextAnchors },
      });
      return;
    }

    if (activeTool === 'pen' && penDraft) {
      const slot = slotMap.get(penDraft.slotId);
      const rawSlotPt = worldToSlot(worldPt, penDraft.slotId);
      const snapped = snapSlotPoint(rawSlotPt, slot, camera.zoom, view.snapEnabled);
      const firstWorld = slotToWorld(penDraft.anchors[0].pos, penDraft.slotId);
      const hoverClose =
        penDraft.anchors.length >= 2 &&
        vecDist(worldPt, firstWorld) <= 10 / Math.max(0.2, camera.zoom);
      setSnapWorldPt(snapped.snapped ? slotToWorld(snapped.point, penDraft.slotId) : null);
      setPenDraft((prev) =>
        prev
          ? {
              ...prev,
              cursorSlotPt: snapped.point,
              hoverClosingAnchor: hoverClose,
            }
          : null
      );
    } else if (isPrimitiveTool(activeTool)) {
      const slot = slotMap.get(selectedSlotId);
      const rawSlotPt = worldToSlot(worldPt, selectedSlotId);
      const snapped = snapSlotPoint(rawSlotPt, slot, camera.zoom, view.snapEnabled);
      setSnapWorldPt(snapped.snapped ? slotToWorld(snapped.point, selectedSlotId) : null);
    } else if (activeTool === 'tile-rotate') {
      let foundKey: string | null = null;
      for (const inst of tiling.instances) {
        const slot = slotMap.get(inst.slotId);
        if (!slot) continue;
        const inv = matInvert(inst.transform);
        if (!inv) continue;
        if (pointInPolygon(applyMat(inv, worldPt), slot.polygon)) {
          foundKey =
            inst.instanceKey ??
            `${inst.slotId}:${inst.cellCoords.i},${inst.cellCoords.j},${inst.cellCoords.subIndex}`;
          break;
        }
      }
      if (foundKey !== hoveredTileKey) {
        setHoveredTileKey(foundKey);
      }
      if (snapWorldPt) setSnapWorldPt(null);
    } else {
      if (hoveredTileKey) setHoveredTileKey(null);
      if (snapWorldPt) setSnapWorldPt(null);
    }
  };

  const handleMouseUp = () => {
    const drag = dragRef.current;
    dragRef.current = { kind: 'none' };
    setSnapWorldPt(null);

    if (drag.kind === 'draw-primitive') {
      const primarySwatch = config.swatches[0];
      if (draftLayer && draftLayer.kind === 'primitive' && draftLayer.width >= 8) {
        const committed: PrimitiveLayer = {
          ...draftLayer,
          id: createLayerId('prim'),
          name: `${PRIMITIVE_NAMES[drag.primitive]} ${config.layers.length + 1}`,
        };
        dispatch({ type: 'ADD_LAYER', layer: committed });
      } else {
        const sizeDef = Math.max(28, config.tileSize * 0.34);
        const committed: PrimitiveLayer = {
          id: createLayerId('prim'),
          slotId: drag.slotId,
          name: `${PRIMITIVE_NAMES[drag.primitive]} ${config.layers.length + 1}`,
          visible: true,
          locked: false,
          opacity: 1,
          transform: {
            x: drag.startSlotPt.x,
            y: drag.startSlotPt.y,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
          },
          fillEnabled: drag.primitive !== 'line',
          fillColor: primarySwatch?.hex ?? '#38bdf8',
          fillSwatchId: primarySwatch?.id ?? null,
          strokeEnabled: true,
          strokeColor: '#f8fafc',
          strokeSwatchId: null,
          strokeWidth: drag.primitive === 'line' ? 3 : 2,
          kind: 'primitive',
          primitive: drag.primitive,
          width: sizeDef,
          height: drag.primitive === 'line' ? 4 : sizeDef,
          sides: drag.primitive === 'star' ? 5 : 6,
          innerRadiusRatio: 0.45,
        };
        dispatch({ type: 'ADD_LAYER', layer: committed });
      }
      setDraftLayer(null);
      return;
    }

    if (drag.kind === 'draw-freehand') {
      setFreehandDraft(null);
      if (drag.points.length >= 2) {
        const eps = freehandSmoothness / Math.max(0.4, camera.zoom);
        const fitted = fitFreehandToBezier(drag.points, eps);
        if (fitted.anchors.length >= 2) {
          const primarySwatch = config.swatches[0];
          const pathLayer: PathLayer = {
            id: createLayerId('free'),
            slotId: drag.slotId,
            name: `Traço Livre ${config.layers.length + 1}`,
            visible: true,
            locked: false,
            opacity: 1,
            transform: {
              x: fitted.center.x,
              y: fitted.center.y,
              scaleX: 1,
              scaleY: 1,
              rotation: 0,
            },
            fillEnabled: fitted.closed,
            fillColor: primarySwatch?.hex ?? '#38bdf8',
            fillSwatchId: primarySwatch?.id ?? null,
            strokeEnabled: true,
            strokeColor: '#f8fafc',
            strokeSwatchId: null,
            strokeWidth: 2.5,
            kind: 'path',
            anchors: fitted.anchors,
            closed: fitted.closed,
          };
          dispatch({ type: 'ADD_LAYER', layer: pathLayer });
        }
      }
      return;
    }

    if (drag.kind === 'scale-layer' && selectedLayer) {
      if (
        Math.abs(selectedLayer.transform.scaleX) < 0.05 ||
        Math.abs(selectedLayer.transform.scaleY) < 0.05
      ) {
        dispatch({
          type: 'UPDATE_LAYER_TRANSIENT',
          layerId: selectedLayer.id,
          patch: {
            transform: {
              ...selectedLayer.transform,
              scaleX: Math.max(0.08, selectedLayer.transform.scaleX),
              scaleY: Math.max(0.08, selectedLayer.transform.scaleY),
            },
          },
        });
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTool === 'pen' && penDraft) {
      commitPenPath(false);
      return;
    }

    const worldPt = screenToWorld(e.clientX, e.clientY);

    // Double-click Escher anchor toggles smooth-symmetric <-> auto-corner
    if (activeTool === 'escher' && tiling.escherEdgeGuides) {
      const tol = 9 / Math.max(0.2, camera.zoom);
      for (const guide of tiling.escherEdgeGuides) {
        if (!guide.isMaster) continue;
        const primary = primaryBySlot.get(guide.slotId);
        if (!primary) continue;
        for (let i = 0; i < guide.anchorsSlot.length; i++) {
          const pW = applyMat(primary.transform, guide.anchorsSlot[i].pos);
          if (vecDist(worldPt, pW) <= tol) {
            const norm = guideToNormalizedAnchors(guide);
            const curMode = getAnchorMode(norm[i]);
            const nextMode: BezierNodeMode =
              curMode === 'auto-corner' ? 'smooth-symmetric' : 'auto-corner';
            const updated = setAnchorMode(norm, i, nextMode, false);
            dispatch({
              type: 'UPDATE_ESCHER_EDGE',
              curveKey: guide.curveKey,
              anchors: updated,
            });
            dispatch({
              type: 'SELECT_ESCHER_NODE',
              node: { curveKey: guide.curveKey, anchorIndex: i },
            });
            return;
          }
        }
      }
    }

    if (activeTool === 'node' && selectedLayer?.kind === 'path') {
      const artMat = getPrimaryArtTransform(selectedLayer.slotId);
      if (artMat) {
        const slotToWorldMat = matMultiply(
          artMat,
          getLayerTransformMatrix(selectedLayer.transform)
        );
        const tol = 9 / Math.max(0.2, camera.zoom);
        for (let i = 0; i < selectedLayer.anchors.length; i++) {
          const a = selectedLayer.anchors[i];
          if (vecDist(worldPt, applyMat(slotToWorldMat, a.pos)) <= tol) {
            const curMode = getAnchorMode(a);
            const nextMode: BezierNodeMode =
              curMode === 'auto-corner' ? 'smooth-symmetric' : 'auto-corner';
            const nextAnchors = setAnchorMode(
              selectedLayer.anchors,
              i,
              nextMode,
              selectedLayer.closed
            );
            dispatch({
              type: 'UPDATE_LAYER',
              layerId: selectedLayer.id,
              patch: { anchors: nextAnchors },
            });
            dispatch({ type: 'SELECT_ANCHOR', index: i });
            return;
          }
        }
      }
    }

    if (activeTool === 'select' && selectedLayer?.kind === 'path') {
      dispatch({ type: 'SET_TOOL', tool: 'node' });
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;

    const loaded = await readImageFile(file);
    const meta = extractPatternStudioMeta(loaded.bytes);

    if (meta && meta.slotBounds) {
      const targetSlotId =
        meta.slotId && slotMap.has(meta.slotId) ? meta.slotId : selectedSlotId;
      const box = meta.slotBounds;
      const cx = (box.minX + box.maxX) * 0.5;
      const cy = (box.minY + box.maxY) * 0.5;
      const bitmapLayer: BitmapLayer = {
        id: createLayerId('bmp'),
        slotId: targetSlotId,
        name: loaded.fileName.replace(/\.[^.]+$/, '') || 'Arte Photoshop',
        visible: true,
        locked: false,
        opacity: 1,
        transform: { x: cx, y: cy, scaleX: 1, scaleY: 1, rotation: 0 },
        fillEnabled: false,
        fillColor: '#ffffff',
        strokeEnabled: false,
        strokeColor: '#ffffff',
        strokeWidth: 0,
        kind: 'bitmap',
        dataUrl: loaded.dataUrl,
        naturalWidth: loaded.naturalWidth,
        naturalHeight: loaded.naturalHeight,
        width: box.maxX - box.minX,
        height: box.maxY - box.minY,
        autoAligned: true,
        bleedRatio: meta.bleedRatio ?? config.exportBleedRatio,
        fileName: loaded.fileName,
      };
      dispatch({ type: 'ADD_LAYER', layer: bitmapLayer });
      showToast('Arte do Pattern Studio detectada — alinhada 1:1 automaticamente!');
      return;
    }

    const targetSize = Math.max(40, config.tileSize * 0.7);
    const aspect = loaded.naturalWidth / Math.max(1, loaded.naturalHeight);
    const w = aspect >= 1 ? targetSize : targetSize * aspect;
    const h = aspect >= 1 ? targetSize / aspect : targetSize;
    const bitmapLayer: BitmapLayer = {
      id: createLayerId('bmp'),
      slotId: selectedSlotId,
      name: loaded.fileName.replace(/\.[^.]+$/, '') || 'Imagem',
      visible: true,
      locked: false,
      opacity: 1,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
      fillEnabled: false,
      fillColor: '#ffffff',
      strokeEnabled: false,
      strokeColor: '#ffffff',
      strokeWidth: 0,
      kind: 'bitmap',
      dataUrl: loaded.dataUrl,
      naturalWidth: loaded.naturalWidth,
      naturalHeight: loaded.naturalHeight,
      width: w,
      height: h,
      autoAligned: false,
      fileName: loaded.fileName,
    };
    dispatch({ type: 'ADD_LAYER', layer: bitmapLayer });
    showToast('Imagem livre inserida — use Selecionar (V) para mover ou escalar.');
  };

  const activeSlot = tiling.slots.find((s) => s.id === selectedSlotId) ?? tiling.slots[0];

  const selectedEscherGuide = useMemo(() => {
    if (!tiling.escherEdgeGuides) return null;
    if (selectedEscherNode) {
      const match = tiling.escherEdgeGuides.find(
        (g) => g.isMaster && g.curveKey === selectedEscherNode.curveKey
      );
      if (match) return match;
    }
    return tiling.escherEdgeGuides.find((g) => g.isMaster) ?? null;
  }, [tiling.escherEdgeGuides, selectedEscherNode]);

  const activeEscherMode = useMemo<BezierNodeMode | null>(() => {
    if (!selectedEscherNode || !selectedEscherGuide) return null;
    const norm = guideToNormalizedAnchors(selectedEscherGuide);
    const a = norm[selectedEscherNode.anchorIndex];
    return a ? getAnchorMode(a) : null;
  }, [selectedEscherNode, selectedEscherGuide]);

  const canDeleteEscherNode = Boolean(
    selectedEscherNode &&
      selectedEscherGuide &&
      selectedEscherGuide.anchorsSlot.length > 2 &&
      selectedEscherNode.anchorIndex > 0 &&
      selectedEscherNode.anchorIndex < selectedEscherGuide.anchorsSlot.length - 1
  );

  const selectedEscherAnchorPos = useMemo(() => {
    if (!canDeleteEscherNode || !selectedEscherNode || !selectedEscherGuide) return null;
    const norm = guideToNormalizedAnchors(selectedEscherGuide);
    return norm[selectedEscherNode.anchorIndex]?.pos ?? null;
  }, [canDeleteEscherNode, selectedEscherNode, selectedEscherGuide]);

  const selectedEscherVertexNorm = useMemo(() => {
    if (!selectedEscherVertex || !hasAnyMovableEscherVertex(config.escherPreset)) {
      return null;
    }
    const defNorm = getDefaultEscherNormVertices(config.escherPreset);
    const existing = config.escherVertices?.[config.escherPreset];
    const verts =
      existing && existing.length === defNorm.length ? existing : defNorm;
    return verts[selectedEscherVertex.vertexIndex] ?? null;
  }, [selectedEscherVertex, config.escherPreset, config.escherVertices]);

  const handleEscherNumericNodePos = (axis: 'x' | 'y', val: number) => {
    if (!Number.isFinite(val) || !canDeleteEscherNode || !selectedEscherNode || !selectedEscherGuide) {
      return;
    }
    const norm = guideToNormalizedAnchors(selectedEscherGuide);
    const clamped =
      axis === 'x' ? Math.max(0.01, Math.min(0.99, val)) : Math.max(-1.5, Math.min(1.5, val));
    const moved = norm.map((a, i) =>
      i === selectedEscherNode.anchorIndex
        ? { ...a, pos: { ...a.pos, [axis]: clamped } }
        : a
    );
    const updated = recomputeAutoSmoothAnchors(moved, false);
    dispatch({
      type: 'UPDATE_ESCHER_EDGE',
      curveKey: selectedEscherGuide.curveKey,
      anchors: updated,
    });
  };

  const handleEscherNumericVertexPos = (axis: 'x' | 'y', val: number) => {
    if (
      !Number.isFinite(val) ||
      !selectedEscherVertex ||
      !hasAnyMovableEscherVertex(config.escherPreset)
    ) {
      return;
    }
    const defNorm = getDefaultEscherNormVertices(config.escherPreset);
    const existing = config.escherVertices?.[config.escherPreset];
    const currentVerts =
      existing && existing.length === defNorm.length
        ? existing.map((v) => ({ ...v }))
        : defNorm;
    const cur = currentVerts[selectedEscherVertex.vertexIndex];
    if (!cur) return;
    const target = { ...cur, [axis]: val };
    const nextVerts = moveEscherVertex(
      config.escherPreset,
      currentVerts,
      selectedEscherVertex.vertexIndex,
      target
    );
    dispatch({
      type: 'UPDATE_ESCHER_VERTICES',
      preset: config.escherPreset,
      vertices: nextVerts,
    });
  };

  const handleEscherSetMode = (mode: BezierNodeMode) => {
    if (!selectedEscherNode || !selectedEscherGuide) return;
    const norm = guideToNormalizedAnchors(selectedEscherGuide);
    const updated = setAnchorMode(norm, selectedEscherNode.anchorIndex, mode, false);
    dispatch({
      type: 'UPDATE_ESCHER_EDGE',
      curveKey: selectedEscherGuide.curveKey,
      anchors: updated,
    });
  };

  const handleEscherAddNode = () => {
    if (!selectedEscherGuide) return;
    const norm = guideToNormalizedAnchors(selectedEscherGuide);
    const selIdx =
      selectedEscherNode?.curveKey === selectedEscherGuide.curveKey
        ? selectedEscherNode.anchorIndex
        : null;
    const res = insertNodeOnAnchors(norm, selIdx, false);
    dispatch({
      type: 'UPDATE_ESCHER_EDGE',
      curveKey: selectedEscherGuide.curveKey,
      anchors: res.anchors,
    });
    dispatch({
      type: 'SELECT_ESCHER_NODE',
      node: { curveKey: selectedEscherGuide.curveKey, anchorIndex: res.insertedIndex },
    });
  };

  const handleEscherDeleteNode = () => {
    if (!canDeleteEscherNode || !selectedEscherNode || !selectedEscherGuide) return;
    const norm = guideToNormalizedAnchors(selectedEscherGuide);
    const filtered = norm.filter((_, i) => i !== selectedEscherNode.anchorIndex);
    const updated = recomputeAutoSmoothAnchors(filtered, false);
    dispatch({
      type: 'UPDATE_ESCHER_EDGE',
      curveKey: selectedEscherGuide.curveKey,
      anchors: updated,
    });
    dispatch({ type: 'SELECT_ESCHER_NODE', node: null });
  };

  const selectedPathLayer = selectedLayer?.kind === 'path' ? selectedLayer : null;
  const activeLayerNodeMode = useMemo<BezierNodeMode | null>(() => {
    if (!selectedPathLayer || selectedAnchorIndex === null) return null;
    const a = selectedPathLayer.anchors[selectedAnchorIndex];
    return a ? getAnchorMode(a) : null;
  }, [selectedPathLayer, selectedAnchorIndex]);

  const canDeleteLayerNode = Boolean(
    selectedPathLayer &&
      selectedAnchorIndex !== null &&
      selectedPathLayer.anchors.length > 2
  );

  const handleLayerSetMode = (mode: BezierNodeMode) => {
    if (!selectedPathLayer || selectedAnchorIndex === null) return;
    const updated = setAnchorMode(
      selectedPathLayer.anchors,
      selectedAnchorIndex,
      mode,
      selectedPathLayer.closed
    );
    dispatch({
      type: 'UPDATE_LAYER',
      layerId: selectedPathLayer.id,
      patch: { anchors: updated },
    });
  };

  const handleLayerAddNode = () => {
    if (!selectedPathLayer) return;
    const res = insertNodeOnAnchors(
      selectedPathLayer.anchors,
      selectedAnchorIndex,
      selectedPathLayer.closed
    );
    dispatch({
      type: 'UPDATE_LAYER',
      layerId: selectedPathLayer.id,
      patch: { anchors: res.anchors },
    });
    dispatch({ type: 'SELECT_ANCHOR', index: res.insertedIndex });
  };

  const handleLayerDeleteNode = () => {
    if (!canDeleteLayerNode || !selectedPathLayer || selectedAnchorIndex === null) return;
    const filtered = selectedPathLayer.anchors.filter((_, i) => i !== selectedAnchorIndex);
    const updated = recomputeAutoSmoothAnchors(filtered, selectedPathLayer.closed);
    dispatch({
      type: 'UPDATE_LAYER',
      layerId: selectedPathLayer.id,
      patch: { anchors: updated },
    });
    dispatch({ type: 'SELECT_ANCHOR', index: null });
  };

  const cursorStyle =
    activeTool === 'pan' || spacePressed
      ? dragRef.current.kind === 'pan'
        ? 'grabbing'
        : 'grab'
      : activeTool === 'select'
      ? 'default'
      : 'crosshair';

  return (
    <div
      ref={containerRef}
      className="canvas-stage"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => void handleDrop(e)}
    >
      {activeTool === 'pen' && (
        <div className="tool-floating-bar">
          <span>
            <strong>Caneta Bezier:</strong> Clique para quina • Arraste para curva •
            Clique no 1º ponto para fechar • <strong>Enter</strong> finaliza
          </span>
          {penDraft && penDraft.anchors.length >= 2 && (
            <button className="btn btn-xs active" onClick={() => commitPenPath(false)}>
              Finalizar Aberta
            </button>
          )}
        </div>
      )}

      {activeTool === 'freehand' && (
        <div className="tool-floating-bar">
          <span>
            <strong>Mão Livre → Bezier:</strong> Suavização
          </span>
          <input
            type="range"
            min={1}
            max={12}
            step={1}
            value={freehandSmoothness}
            onChange={(e) =>
              dispatch({
                type: 'SET_FREEHAND_SMOOTHNESS',
                value: parseInt(e.target.value, 10),
              })
            }
            style={{ width: 95 }}
          />
          <span className="mono">{freehandSmoothness}</span>
        </div>
      )}

      {activeTool === 'node' && (
        <div className="tool-floating-bar node-mode-bar">
          {selectedPathLayer ? (
            <>
              <span className="node-mode-label">Nó:</span>
              {NODE_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.mode}
                  className={`btn btn-xs ${
                    activeLayerNodeMode === opt.mode ? 'active' : ''
                  }`}
                  disabled={selectedAnchorIndex === null}
                  onClick={() => handleLayerSetMode(opt.mode)}
                  title={opt.hint}
                >
                  {opt.label}
                </button>
              ))}
              <span className="node-mode-sep" />
              <button
                className="btn btn-xs"
                onClick={handleLayerAddNode}
                title="Inserir novo nó na curva selecionada"
              >
                + Nó
              </button>
              <button
                className="btn btn-xs"
                disabled={!canDeleteLayerNode}
                onClick={handleLayerDeleteNode}
                title="Deletar o nó selecionado (Del)"
              >
                - Deletar
              </button>
            </>
          ) : (
            <span>
              <strong>Editar Nós (A):</strong> Selecione uma curva Bezier ou traço
              para editar seus nós e modos de alça
            </span>
          )}
        </div>
      )}

      {activeTool === 'escher' && (
        <div className="tool-floating-bar node-mode-bar">
          {config.category === 'escher' ? (
            <>
              <span className="node-mode-label">Nó Escher:</span>
              {NODE_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.mode}
                  className={`btn btn-xs ${
                    activeEscherMode === opt.mode ? 'active' : ''
                  }`}
                  disabled={!selectedEscherNode}
                  onClick={() => handleEscherSetMode(opt.mode)}
                  title={opt.hint}
                >
                  {opt.label}
                </button>
              ))}
              <span className="node-mode-sep" />
              <button
                className="btn btn-xs"
                disabled={!selectedEscherGuide}
                onClick={handleEscherAddNode}
                title="Adicionar novo nó na aresta selecionada"
              >
                + Nó
              </button>
              <button
                className="btn btn-xs"
                disabled={!canDeleteEscherNode}
                onClick={handleEscherDeleteNode}
                title="Deletar o nó interior selecionado (Del)"
              >
                - Deletar
              </button>
              {selectedEscherAnchorPos && (
                <>
                  <span className="node-mode-sep" />
                  <label className="escher-num-label" title="Posição ao longo da aresta (0 a 1) — segure Shift ao arrastar para snap">
                    <span>t</span>
                    <input
                      type="number"
                      className="text-input mono escher-num-input"
                      step={0.05}
                      min={0.01}
                      max={0.99}
                      value={Number(selectedEscherAnchorPos.x.toFixed(2))}
                      onChange={(e) =>
                        handleEscherNumericNodePos('x', parseFloat(e.target.value))
                      }
                    />
                  </label>
                  <label className="escher-num-label" title="Deslocamento perpendicular à aresta — segure Shift ao arrastar para snap">
                    <span>n</span>
                    <input
                      type="number"
                      className="text-input mono escher-num-input"
                      step={0.05}
                      min={-1.5}
                      max={1.5}
                      value={Number(selectedEscherAnchorPos.y.toFixed(2))}
                      onChange={(e) =>
                        handleEscherNumericNodePos('y', parseFloat(e.target.value))
                      }
                    />
                  </label>
                </>
              )}
              {!selectedEscherAnchorPos && selectedEscherVertexNorm && (
                <>
                  <span className="node-mode-sep" />
                  <label className="escher-num-label" title="Posição X normalizada do vértice — segure Shift ao arrastar para snap">
                    <span>◇ X</span>
                    <input
                      type="number"
                      className="text-input mono escher-num-input"
                      step={0.05}
                      value={Number(selectedEscherVertexNorm.x.toFixed(2))}
                      onChange={(e) =>
                        handleEscherNumericVertexPos('x', parseFloat(e.target.value))
                      }
                    />
                  </label>
                  <label className="escher-num-label" title="Posição Y normalizada do vértice — segure Shift ao arrastar para snap">
                    <span>Y</span>
                    <input
                      type="number"
                      className="text-input mono escher-num-input"
                      step={0.05}
                      value={Number(selectedEscherVertexNorm.y.toFixed(2))}
                      onChange={(e) =>
                        handleEscherNumericVertexPos('y', parseFloat(e.target.value))
                      }
                    />
                  </label>
                </>
              )}
              {!selectedEscherAnchorPos &&
                !selectedEscherVertexNorm &&
                hasAnyMovableEscherVertex(config.escherPreset) && (
                  <>
                    <span className="node-mode-sep" />
                    <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                      ◇ Shift = Snap
                    </span>
                  </>
                )}
            </>
          ) : (
            <span>
              <strong>Modo Escher:</strong> Selecione um padrão <strong>Escher</strong> na
              aba <strong>Malha</strong> à direita para esculpir tesselações de bordas
              pareadas!
            </span>
          )}
        </div>
      )}

      {activeTool === 'tile-rotate' && (
        <div className="tool-floating-bar node-mode-bar">
          <span>
            <strong>Girar Tile (W):</strong> Clique gira +1 passo •{' '}
            <strong>Shift+Clique</strong> -1 • <strong>Alt+Clique</strong> reseta
          </span>
          {Object.keys(config.tileRotation.overrides).length > 0 && (
            <>
              <span className="node-mode-sep" />
              <span className="mono" style={{ fontSize: 10.5, color: '#fbbf24' }}>
                {Object.keys(config.tileRotation.overrides).length} ajuste(s)
              </span>
              <button
                className="btn btn-xs"
                onClick={() => dispatch({ type: 'CLEAR_ALL_TILE_OVERRIDES' })}
                title="Limpar todos os cliques individuais de rotação"
              >
                Limpar Ajustes
              </button>
            </>
          )}
        </div>
      )}

      <canvas
        ref={canvasRef}
        style={{ cursor: cursorStyle }}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        onMouseLeave={() => {
          if (dragRef.current.kind === 'pan') dragRef.current = { kind: 'none' };
        }}
        onContextMenu={(e) => e.preventDefault()}
      />

      <div className="canvas-hud">
        <span className="hud-dot" />
        <span>
          Slot: <strong>{activeSlot?.name ?? '—'}</strong>
        </span>
        {selectedLayer && (
          <>
            <span style={{ color: 'var(--border-strong)' }}>|</span>
            <span>
              Camada: <strong>{selectedLayer.name}</strong>
            </span>
          </>
        )}
        <span style={{ color: 'var(--border-strong)' }}>|</span>
        <span className="mono">
          {Math.round(cursorWorld.x)}, {Math.round(cursorWorld.y)}
        </span>
        <span style={{ color: 'var(--border-strong)' }}>|</span>
        <span>{tiling.instances.length} tiles</span>
      </div>

      {isDragOver && (
        <div className="drop-overlay">
          <span>Solte a imagem PNG / JPG / WebP aqui</span>
          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            Templates do Pattern Studio encaixam 1:1 automaticamente
          </span>
        </div>
      )}

      {toastMsg && <div className="canvas-toast">{toastMsg}</div>}
    </div>
  );
};
