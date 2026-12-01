import type {
  ActiveTool,
  BezierAnchor,
  CameraState,
  DemoMotifStyle,
  EscherEdgeGuide,
  Mat2D,
  PatternConfig,
  PatternLayer,
  SymmetryGuide,
  TileInstance,
  TileSlot,
  TilingResult,
  Vec2,
  ViewSettings,
} from '../types/pattern.ts';
import {
  evalCubicBezier,
  getLayerLocalBounds,
  getLayerTransformMatrix,
  resolveLayerColor,
  traceBezierPath,
  tracePrimitivePath,
} from './bezierUtils.ts';
import { getCachedImage } from './imageCache.ts';
import { applyMat, matIdentity, matMultiply } from './math2d.ts';

export interface EditorOverlayState {
  activeTool: ActiveTool;
  selectedLayer: PatternLayer | null;
  selectedAnchorIndex: number | null;
  selectedEscherNode?: { curveKey: string; anchorIndex: number } | null;
  /** Draft layer preview while dragging a new primitive. */
  draftLayer: PatternLayer | null;
  /** In-progress Pen anchors in the active slot's local coordinates. */
  penDraft: {
    slotId: string;
    anchors: BezierAnchor[];
    cursorSlotPt: Vec2 | null;
    hoverClosingAnchor: boolean;
  } | null;
  /** In-progress Freehand points in the active slot's local coordinates. */
  freehandDraft: {
    slotId: string;
    points: Vec2[];
    strokeColor: string;
    strokeWidth: number;
  } | null;
  /** World-space snap indicator dot. */
  snapWorldPt: Vec2 | null;
}

export interface RenderOptions {
  width: number;
  height: number;
  dpr: number;
  config: PatternConfig;
  tiling: TilingResult;
  camera: CameraState;
  view: ViewSettings;
  selectedSlotId: string;
  overlay?: EditorOverlayState;
  /** When true, leaves canvas transparent instead of filling config.backgroundColor (PNG export). */
  transparentBackground?: boolean;
  /** When true, skips filling tile background polygons (useful for transparent exports). */
  skipTileFills?: boolean;
  /** Callback invoked when an async BitmapLayer image finishes decoding. */
  onImageLoaded?: () => void;
}

/** Traces a closed polygon path on a 2D Canvas context. */
function tracePolygon(ctx: CanvasRenderingContext2D, pts: readonly Vec2[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

/** Traces a TileSlot outline using true cubic Bezier curves when available (Escher Mode). */
function traceSlotOutline(ctx: CanvasRenderingContext2D, slot: TileSlot): void {
  if (slot.bezierOutline && slot.bezierOutline.length >= 3) {
    traceBezierPath(ctx, slot.bezierOutline, true);
  } else {
    tracePolygon(ctx, slot.polygon);
  }
}

/** Built-in verification motif drawn inside tiles when demoMotif !== 'none'. */
function drawDemoMotif(
  ctx: CanvasRenderingContext2D,
  slot: TileSlot,
  motif: DemoMotifStyle,
  scale: number
): void {
  if (motif === 'none') return;

  if (motif === 'directional') {
    ctx.save();
    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = Math.max(1.5, scale * 0.02);

    ctx.beginPath();
    ctx.moveTo(0, -scale * 0.24);
    ctx.lineTo(scale * 0.14, scale * 0.12);
    ctx.lineTo(0, scale * 0.04);
    ctx.lineTo(-scale * 0.14, scale * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(scale * 0.15, -scale * 0.08, scale * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (motif === 'rings') {
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = Math.max(1.5, scale * 0.025);
    ctx.beginPath();
    ctx.arc(0, 0, scale * 0.18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
    for (const v of slot.polygon) {
      ctx.beginPath();
      ctx.arc(v.x, v.y, scale * 0.14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (motif === 'botanical') {
    ctx.save();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.72)';
    ctx.strokeStyle = 'rgba(236, 253, 245, 0.85)';
    ctx.lineWidth = Math.max(1.5, scale * 0.02);

    ctx.beginPath();
    ctx.moveTo(-scale * 0.16, scale * 0.16);
    ctx.quadraticCurveTo(-scale * 0.05, -scale * 0.22, scale * 0.2, -scale * 0.14);
    ctx.quadraticCurveTo(scale * 0.1, scale * 0.14, -scale * 0.16, scale * 0.16);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(scale * 0.1, -scale * 0.18, scale * 0.04, 0, Math.PI * 2);
    ctx.fillStyle = '#f472b6';
    ctx.fill();
    ctx.restore();
  }
}

function estimateSlotRadius(pts: readonly Vec2[]): number {
  let maxD = 20;
  for (const p of pts) {
    const d = Math.hypot(p.x, p.y);
    if (d > maxD) maxD = d;
  }
  return maxD;
}

/** Renders a single PatternLayer in its owning TileSlot's local space. */
function drawPatternLayer(
  ctx: CanvasRenderingContext2D,
  layer: PatternLayer,
  config: PatternConfig,
  instanceAlpha: number,
  onImageLoaded?: () => void
): void {
  const layerMat = getLayerTransformMatrix(layer.transform);
  ctx.save();
  ctx.transform(layerMat.a, layerMat.b, layerMat.c, layerMat.d, layerMat.tx, layerMat.ty);
  ctx.globalAlpha = instanceAlpha * layer.opacity;

  if (layer.kind === 'bitmap') {
    const img = getCachedImage(layer.dataUrl, onImageLoaded);
    if (img) {
      ctx.drawImage(
        img,
        -layer.width * 0.5,
        -layer.height * 0.5,
        layer.width,
        layer.height
      );
    }
    ctx.restore();
    return;
  }

  if (layer.kind === 'primitive') {
    tracePrimitivePath(ctx, layer);
    if (layer.fillEnabled && layer.primitive !== 'line') {
      ctx.fillStyle = resolveLayerColor(
        layer.fillColor,
        layer.fillSwatchId,
        config.swatches
      );
      ctx.fill();
    }
  } else {
    traceBezierPath(ctx, layer.anchors, layer.closed);
    if (layer.fillEnabled && layer.closed && layer.anchors.length >= 3) {
      ctx.fillStyle = resolveLayerColor(
        layer.fillColor,
        layer.fillSwatchId,
        config.swatches
      );
      ctx.fill();
    }
  }

  if (layer.strokeEnabled && layer.strokeWidth > 0) {
    ctx.strokeStyle = resolveLayerColor(
      layer.strokeColor,
      layer.strokeSwatchId,
      config.swatches
    );
    ctx.lineWidth = layer.strokeWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

/** Draws mirror lines, glide lines, and rotation centers over the primary cell. */
function drawSymmetryGuides(
  ctx: CanvasRenderingContext2D,
  guides: readonly SymmetryGuide[],
  zoom: number
): void {
  const invZ = 1 / Math.max(0.15, zoom);

  for (const g of guides) {
    if (g.type === 'mirror' || g.type === 'glide') {
      ctx.save();
      ctx.strokeStyle = g.type === 'mirror' ? '#22d3ee' : '#f59e0b';
      ctx.lineWidth = 1.75 * invZ;
      if (g.type === 'glide') {
        ctx.setLineDash([6 * invZ, 5 * invZ]);
      }
      ctx.beginPath();
      ctx.moveTo(g.from.x, g.from.y);
      ctx.lineTo(g.to.x, g.to.y);
      ctx.stroke();
      ctx.restore();
    } else if (g.type === 'rotation') {
      const r = 5.5 * invZ;
      ctx.save();
      ctx.translate(g.center.x, g.center.y);
      ctx.fillStyle = g.order >= 4 ? '#f472b6' : '#a78bfa';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2 * invZ;

      ctx.beginPath();
      if (g.order === 2) {
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.75, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r * 0.75, 0);
      } else {
        const sides = g.order;
        for (let k = 0; k < sides; k++) {
          const ang = (k * 2 * Math.PI) / sides - Math.PI / 2;
          const x = r * Math.cos(ang);
          const y = r * Math.sin(ang);
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** Draws color-coded Escher edge pairing guides, chevrons, and draggable Master Bezier handles. */
function drawEscherEdgeGuides(
  ctx: CanvasRenderingContext2D,
  guides: readonly EscherEdgeGuide[],
  primaryBySlot: Map<string, TileInstance>,
  zoom: number,
  isEscherTool: boolean,
  selectedEscherNode?: { curveKey: string; anchorIndex: number } | null
): void {
  const invZ = 1 / Math.max(0.15, zoom);

  for (const guide of guides) {
    const primary = primaryBySlot.get(guide.slotId);
    if (!primary) continue;

    ctx.save();
    ctx.transform(
      primary.transform.a,
      primary.transform.b,
      primary.transform.c,
      primary.transform.d,
      primary.transform.tx,
      primary.transform.ty
    );

    // 1. Colored edge stroke (solid for Master, dashed for Partner)
    ctx.strokeStyle = guide.color;
    ctx.lineWidth = (guide.isMaster ? 2.6 : 1.9) * invZ;
    ctx.globalAlpha = guide.isMaster ? 0.95 : 0.72;
    if (!guide.isMaster) {
      ctx.setLineDash([5 * invZ, 4 * invZ]);
    }
    traceBezierPath(ctx, guide.anchorsSlot, false);
    ctx.stroke();

    // 2. Small directional chevron near edge midpoint to visualize orientation
    const a0 = guide.anchorsSlot[0];
    const a1 = guide.anchorsSlot[guide.anchorsSlot.length - 1];
    if (a0 && a1) {
      const midSeg = Math.floor((guide.anchorsSlot.length - 1) / 2);
      const pA = guide.anchorsSlot[midSeg];
      const pB = guide.anchorsSlot[midSeg + 1];
      const pMid = evalCubicBezier(
        pA.pos,
        { x: pA.pos.x + pA.outHandle.x, y: pA.pos.y + pA.outHandle.y },
        { x: pB.pos.x + pB.inHandle.x, y: pB.pos.y + pB.inHandle.y },
        pB.pos,
        0.5
      );
      const pNext = evalCubicBezier(
        pA.pos,
        { x: pA.pos.x + pA.outHandle.x, y: pA.pos.y + pA.outHandle.y },
        { x: pB.pos.x + pB.inHandle.x, y: pB.pos.y + pB.inHandle.y },
        pB.pos,
        0.56
      );
      const ang = Math.atan2(pNext.y - pMid.y, pNext.x - pMid.x);
      const ch = 4.5 * invZ;
      ctx.save();
      ctx.setLineDash([]);
      ctx.translate(pMid.x, pMid.y);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(-ch, -ch * 0.75);
      ctx.lineTo(ch * 0.6, 0);
      ctx.lineTo(-ch, ch * 0.75);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Draggable Bezier handles & anchors on Master edges when Escher tool is active
    if (isEscherTool && guide.isMaster) {
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const anchors = guide.anchorsSlot;
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i];
        const isFirst = i === 0;
        const isLast = i === anchors.length - 1;
        const isLockedEndpoint = isFirst || (isLast && !guide.isHalfEdge);

        // Draw tangent handles
        if (!isFirst && Math.hypot(a.inHandle.x, a.inHandle.y) > 0.5) {
          const hx = a.pos.x + a.inHandle.x;
          const hy = a.pos.y + a.inHandle.y;
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 1.2 * invZ;
          ctx.beginPath();
          ctx.moveTo(a.pos.x, a.pos.y);
          ctx.lineTo(hx, hy);
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(hx, hy, 3.6 * invZ, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (!isLast && Math.hypot(a.outHandle.x, a.outHandle.y) > 0.5) {
          const hx = a.pos.x + a.outHandle.x;
          const hy = a.pos.y + a.outHandle.y;
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 1.2 * invZ;
          ctx.beginPath();
          ctx.moveTo(a.pos.x, a.pos.y);
          ctx.lineTo(hx, hy);
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(hx, hy, 3.6 * invZ, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (isLockedEndpoint) {
          // Small hollow corner square so user sees endpoints are locked to vertices
          const r = 3.2 * invZ;
          ctx.fillStyle = '#0f172a';
          ctx.strokeStyle = guide.color;
          ctx.lineWidth = 1.5 * invZ;
          ctx.fillRect(a.pos.x - r, a.pos.y - r, r * 2, r * 2);
          ctx.strokeRect(a.pos.x - r, a.pos.y - r, r * 2, r * 2);
        } else {
          const isSelected =
            selectedEscherNode?.curveKey === guide.curveKey &&
            selectedEscherNode.anchorIndex === i;
          const r = (isSelected ? 5.2 : 4.3) * invZ;
          ctx.fillStyle = isSelected ? '#fbbf24' : '#f8fafc';
          ctx.strokeStyle = isSelected ? '#0f172a' : guide.color;
          ctx.lineWidth = 1.7 * invZ;
          ctx.beginPath();
          ctx.arc(a.pos.x, a.pos.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }
}

/** Draws the Selection Transform Gizmo (bounding box, 8 scale handles, rotation handle) in world space. */
function drawTransformGizmo(
  ctx: CanvasRenderingContext2D,
  primaryTransform: Mat2D,
  layer: PatternLayer,
  zoom: number
): void {
  const bounds = getLayerLocalBounds(layer);
  const worldMat = matMultiply(primaryTransform, getLayerTransformMatrix(layer.transform));
  const invZ = 1 / Math.max(0.15, zoom);

  const corners = [
    applyMat(worldMat, { x: bounds.minX, y: bounds.minY }),
    applyMat(worldMat, { x: bounds.maxX, y: bounds.minY }),
    applyMat(worldMat, { x: bounds.maxX, y: bounds.maxY }),
    applyMat(worldMat, { x: bounds.minX, y: bounds.maxY }),
  ];

  const midX = (bounds.minX + bounds.maxX) * 0.5;
  const midY = (bounds.minY + bounds.maxY) * 0.5;
  const edgeMids = [
    applyMat(worldMat, { x: midX, y: bounds.minY }),
    applyMat(worldMat, { x: bounds.maxX, y: midY }),
    applyMat(worldMat, { x: midX, y: bounds.maxY }),
    applyMat(worldMat, { x: bounds.minX, y: midY }),
  ];

  const topMid = edgeMids[0];
  const centerWorld = applyMat(worldMat, { x: midX, y: midY });
  const topDirRaw = {
    x: topMid.x - centerWorld.x,
    y: topMid.y - centerWorld.y,
  };
  const topDirLen = Math.hypot(topDirRaw.x, topDirRaw.y) || 1;
  const rotHandle = {
    x: topMid.x + (topDirRaw.x / topDirLen) * 26 * invZ,
    y: topMid.y + (topDirRaw.y / topDirLen) * 26 * invZ,
  };

  ctx.save();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5 * invZ;
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  ctx.lineTo(corners[1].x, corners[1].y);
  ctx.lineTo(corners[2].x, corners[2].y);
  ctx.lineTo(corners[3].x, corners[3].y);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(topMid.x, topMid.y);
  ctx.lineTo(rotHandle.x, rotHandle.y);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(rotHandle.x, rotHandle.y, 5 * invZ, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const hs = 4 * invZ;
  ctx.fillStyle = '#f8fafc';
  for (const pt of [...corners, ...edgeMids]) {
    ctx.fillRect(pt.x - hs, pt.y - hs, hs * 2, hs * 2);
    ctx.strokeRect(pt.x - hs, pt.y - hs, hs * 2, hs * 2);
  }

  ctx.restore();
}

/** Draws Bezier anchor points and tangent handles in world space. */
function drawBezierNodeOverlay(
  ctx: CanvasRenderingContext2D,
  slotTransform: Mat2D,
  anchors: readonly BezierAnchor[],
  zoom: number,
  selectedAnchorIndex: number | null,
  hoverClosingAnchor = false
): void {
  const invZ = 1 / Math.max(0.15, zoom);

  ctx.save();
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const pW = applyMat(slotTransform, a.pos);
    const inW = applyMat(slotTransform, {
      x: a.pos.x + a.inHandle.x,
      y: a.pos.y + a.inHandle.y,
    });
    const outW = applyMat(slotTransform, {
      x: a.pos.x + a.outHandle.x,
      y: a.pos.y + a.outHandle.y,
    });

    const hasIn = Math.hypot(a.inHandle.x, a.inHandle.y) > 0.5;
    const hasOut = Math.hypot(a.outHandle.x, a.outHandle.y) > 0.5;

    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.2 * invZ;
    if (hasIn) {
      ctx.beginPath();
      ctx.moveTo(pW.x, pW.y);
      ctx.lineTo(inW.x, inW.y);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(inW.x, inW.y, 3.6 * invZ, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (hasOut) {
      ctx.beginPath();
      ctx.moveTo(pW.x, pW.y);
      ctx.lineTo(outW.x, outW.y);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(outW.x, outW.y, 3.6 * invZ, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const isSelected = i === selectedAnchorIndex;
    const r = (isSelected ? 5 : 4) * invZ;
    ctx.fillStyle = isSelected ? '#fbbf24' : '#f8fafc';
    ctx.strokeStyle = isSelected ? '#0f172a' : '#38bdf8';
    ctx.lineWidth = 1.6 * invZ;

    if (a.symmetric) {
      ctx.beginPath();
      ctx.arc(pW.x, pW.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(pW.x - r, pW.y - r, r * 2, r * 2);
      ctx.strokeRect(pW.x - r, pW.y - r, r * 2, r * 2);
    }

    if (i === 0 && hoverClosingAnchor) {
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2 * invZ;
      ctx.beginPath();
      ctx.arc(pW.x, pW.y, 8 * invZ, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Main HTML5 Canvas 2D multi-pass render function for Pattern Studio. */
export function renderPatternCanvas(
  ctx: CanvasRenderingContext2D,
  opts: RenderOptions
): void {
  const {
    width,
    height,
    dpr,
    config,
    tiling,
    camera,
    view,
    selectedSlotId,
    overlay,
    transparentBackground,
    skipTileFills,
    onImageLoaded,
  } = opts;

  ctx.save();
  ctx.scale(dpr, dpr);

  // Background fill (or transparent clear for PNG export)
  if (!transparentBackground) {
    ctx.fillStyle = config.backgroundColor;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  // World-to-screen camera transform
  ctx.translate(width / 2 + camera.x, height / 2 + camera.y);
  ctx.scale(camera.zoom, camera.zoom);

  const slotMap = new Map<string, TileSlot>();
  const slotRadiusMap = new Map<string, number>();
  const layersBySlot = new Map<string, PatternLayer[]>();
  const primaryBySlot = new Map<string, TileInstance>();

  for (const slot of tiling.slots) {
    slotMap.set(slot.id, slot);
    slotRadiusMap.set(slot.id, estimateSlotRadius(slot.polygon));
    layersBySlot.set(slot.id, []);
  }
  for (const layer of config.layers) {
    if (!layer.visible) continue;
    const arr = layersBySlot.get(layer.slotId);
    if (arr) arr.push(layer);
  }
  for (const inst of tiling.instances) {
    if (inst.isPrimary && !primaryBySlot.has(inst.slotId)) {
      primaryBySlot.set(inst.slotId, inst);
    }
  }

  const intraTransforms: readonly Mat2D[] =
    tiling.intraTileTransforms && tiling.intraTileTransforms.length > 0
      ? tiling.intraTileTransforms
      : [matIdentity()];

  const orderedInstances = [
    ...tiling.instances.filter((i) => !i.isPrimary),
    ...tiling.instances.filter((i) => i.isPrimary),
  ];

  const paletteLen = Math.max(
    1,
    Math.min(config.alternatingColorCount ?? 4, config.alternatingPalette.length)
  );

  // Apply optional Value Check / Silhouette diagnostic filter to pattern artwork (Pass 1 & Pass 2)
  const filterCss =
    view.valueCheckMode === 'grayscale'
      ? 'grayscale(100%)'
      : view.valueCheckMode === 'silhouette'
      ? 'grayscale(100%) contrast(340%) brightness(105%)'
      : 'none';
  ctx.filter = filterCss;

  // -------------------------------------------------------------------------
  // PASS 1: Tile polygon/Bezier background fills
  // -------------------------------------------------------------------------
  if (!skipTileFills) {
    for (const inst of orderedInstances) {
      const slot = slotMap.get(inst.slotId);
      if (!slot) continue;
      const alpha = inst.isPrimary ? 1 : view.ghostOpacity;
      if (alpha <= 0.005) continue;

      ctx.save();
      ctx.transform(
        inst.transform.a,
        inst.transform.b,
        inst.transform.c,
        inst.transform.d,
        inst.transform.tx,
        inst.transform.ty
      );
      ctx.globalAlpha = alpha;
      const fill = config.alternatingColoring
        ? config.alternatingPalette[
            ((inst.colorIndex % paletteLen) + paletteLen) % paletteLen
          ]
        : (config.slotColors[slot.id] ?? slot.defaultFill);

      traceSlotOutline(ctx, slot);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // PASS 2: Tile contents (demo motifs + user-drawn layers with seamless wrap)
  // -------------------------------------------------------------------------
  for (const inst of orderedInstances) {
    const slot = slotMap.get(inst.slotId);
    if (!slot) continue;
    const alpha = inst.isPrimary ? 1 : view.ghostOpacity;
    if (alpha <= 0.005) continue;

    const slotLayers = layersBySlot.get(slot.id) ?? [];
    const hasDraftInSlot = overlay?.draftLayer?.slotId === slot.id;
    const hasFreehandInSlot = overlay?.freehandDraft?.slotId === slot.id;

    if (
      config.demoMotif === 'none' &&
      slotLayers.length === 0 &&
      !hasDraftInSlot &&
      !hasFreehandInSlot
    ) {
      continue;
    }

    ctx.save();
    ctx.transform(
      inst.transform.a,
      inst.transform.b,
      inst.transform.c,
      inst.transform.d,
      inst.transform.tx,
      inst.transform.ty
    );

    if (config.demoMotif !== 'none') {
      ctx.save();
      traceSlotOutline(ctx, slot);
      ctx.clip();
      ctx.globalAlpha = alpha;

      const radius = slotRadiusMap.get(slot.id) ?? 60;
      const motifScale =
        intraTransforms.length > 1 ? radius * 0.65 : radius * 0.95;

      for (const sym of intraTransforms) {
        ctx.save();
        ctx.transform(sym.a, sym.b, sym.c, sym.d, sym.tx, sym.ty);
        if (intraTransforms.length > 1) {
          ctx.translate(radius * 0.28, -radius * 0.14);
        }
        drawDemoMotif(ctx, slot, config.demoMotif, motifScale);
        ctx.restore();
      }
      ctx.restore();
    }

    if (slotLayers.length > 0 || hasDraftInSlot || hasFreehandInSlot) {
      ctx.save();
      if (config.clipToSlot) {
        traceSlotOutline(ctx, slot);
        ctx.clip();
      }

      for (const sym of intraTransforms) {
        ctx.save();
        ctx.transform(sym.a, sym.b, sym.c, sym.d, sym.tx, sym.ty);

        for (const layer of slotLayers) {
          drawPatternLayer(ctx, layer, config, alpha, onImageLoaded);
        }
        if (hasDraftInSlot && overlay?.draftLayer) {
          drawPatternLayer(ctx, overlay.draftLayer, config, alpha * 0.9, onImageLoaded);
        }
        if (
          hasFreehandInSlot &&
          overlay?.freehandDraft &&
          overlay.freehandDraft.points.length > 1
        ) {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = overlay.freehandDraft.strokeColor;
          ctx.lineWidth = overlay.freehandDraft.strokeWidth;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          const pts = overlay.freehandDraft.points;
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let k = 1; k < pts.length; k++) {
            ctx.lineTo(pts[k].x, pts[k].y);
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      ctx.restore();
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // PASS 3: Outlines, symmetry guides, Escher paired edges & gizmos
  // -------------------------------------------------------------------------
  ctx.filter = 'none';
  if (view.showGuides || view.showSlotOutlines) {
    for (const inst of orderedInstances) {
      const slot = slotMap.get(inst.slotId);
      if (!slot) continue;

      ctx.save();
      ctx.transform(
        inst.transform.a,
        inst.transform.b,
        inst.transform.c,
        inst.transform.d,
        inst.transform.tx,
        inst.transform.ty
      );
      traceSlotOutline(ctx, slot);
      if (inst.isPrimary) {
        const isSelected = inst.slotId === selectedSlotId;
        ctx.globalAlpha = 1;
        ctx.strokeStyle = isSelected ? '#38bdf8' : 'rgba(148, 163, 184, 0.85)';
        ctx.lineWidth = (isSelected ? 2.2 : 1.4) / Math.max(0.2, camera.zoom);
        if (!isSelected) {
          ctx.setLineDash([5 / camera.zoom, 4 / camera.zoom]);
        }
        ctx.stroke();
      } else if (view.showGuides) {
        ctx.globalAlpha = Math.max(0.2, view.ghostOpacity * 0.55);
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
        ctx.lineWidth = 1 / Math.max(0.2, camera.zoom);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (view.showGuides && tiling.guides.length > 0) {
    drawSymmetryGuides(ctx, tiling.guides, camera.zoom);
  }

  if (
    tiling.escherEdgeGuides &&
    tiling.escherEdgeGuides.length > 0 &&
    (view.showGuides || overlay?.activeTool === 'escher')
  ) {
    drawEscherEdgeGuides(
      ctx,
      tiling.escherEdgeGuides,
      primaryBySlot,
      camera.zoom,
      overlay?.activeTool === 'escher',
      overlay?.selectedEscherNode
    );
  }

  // Active layer gizmo or node editor overlay
  if (overlay?.selectedLayer && overlay.activeTool !== 'escher') {
    const primary = primaryBySlot.get(overlay.selectedLayer.slotId);
    if (primary) {
      if (
        overlay.activeTool === 'node' &&
        overlay.selectedLayer.kind === 'path'
      ) {
        const slotToWorld = matMultiply(
          primary.transform,
          getLayerTransformMatrix(overlay.selectedLayer.transform)
        );
        drawBezierNodeOverlay(
          ctx,
          slotToWorld,
          overlay.selectedLayer.anchors,
          camera.zoom,
          overlay.selectedAnchorIndex
        );
      } else if (overlay.activeTool !== 'pan') {
        drawTransformGizmo(ctx, primary.transform, overlay.selectedLayer, camera.zoom);
      }
    }
  }

  // In-progress Pen tool overlay
  if (overlay?.penDraft && overlay.penDraft.anchors.length > 0) {
    const primary = primaryBySlot.get(overlay.penDraft.slotId);
    if (primary) {
      const invZ = 1 / Math.max(0.15, camera.zoom);
      ctx.save();
      ctx.transform(
        primary.transform.a,
        primary.transform.b,
        primary.transform.c,
        primary.transform.d,
        primary.transform.tx,
        primary.transform.ty
      );
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2 * invZ;
      traceBezierPath(ctx, overlay.penDraft.anchors, false);
      ctx.stroke();

      if (overlay.penDraft.cursorSlotPt) {
        const last = overlay.penDraft.anchors[overlay.penDraft.anchors.length - 1];
        ctx.setLineDash([4 * invZ, 4 * invZ]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
        ctx.beginPath();
        ctx.moveTo(last.pos.x, last.pos.y);
        ctx.lineTo(overlay.penDraft.cursorSlotPt.x, overlay.penDraft.cursorSlotPt.y);
        ctx.stroke();
      }
      ctx.restore();

      drawBezierNodeOverlay(
        ctx,
        primary.transform,
        overlay.penDraft.anchors,
        camera.zoom,
        overlay.penDraft.anchors.length - 1,
        overlay.penDraft.hoverClosingAnchor
      );
    }
  }

  // Snap point indicator
  if (overlay?.snapWorldPt) {
    const invZ = 1 / Math.max(0.15, camera.zoom);
    ctx.save();
    ctx.strokeStyle = '#fbbf24';
    ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
    ctx.lineWidth = 1.6 * invZ;
    ctx.beginPath();
    ctx.arc(overlay.snapWorldPt.x, overlay.snapWorldPt.y, 6 * invZ, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
