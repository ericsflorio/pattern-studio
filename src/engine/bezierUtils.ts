import type {
  BezierAnchor,
  Bounds2D,
  ColorSwatch,
  LayerTransform,
  Mat2D,
  PathLayer,
  PatternLayer,
  PrimitiveLayer,
  Vec2,
} from '../types/pattern.ts';
import {
  applyMat,
  matInvert,
  matMultiply,
  matRotate,
  matScale,
  matTranslate,
  pointInPolygon,
  vecDist,
  vecLerp,
} from './math2d.ts';

/** Generates a unique layer identifier. */
export function createLayerId(prefix = 'layer'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Computes the 2D affine matrix for a layer inside its owning TileSlot space. */
export function getLayerTransformMatrix(t: LayerTransform): Mat2D {
  return matMultiply(
    matTranslate(t.x, t.y),
    matMultiply(matRotate(t.rotation), matScale(t.scaleX, t.scaleY))
  );
}

/** Resolves a fill or stroke color, honoring a linked global swatch when present. */
export function resolveLayerColor(
  directHex: string,
  swatchId: string | null | undefined,
  swatches: readonly ColorSwatch[]
): string {
  if (swatchId) {
    const found = swatches.find((s) => s.id === swatchId);
    if (found) return found.hex;
  }
  return directHex;
}

/** Evaluates a cubic Bezier segment at parameter t in [0, 1]. */
export function evalCubicBezier(
  p0: Vec2,
  c1: Vec2,
  c2: Vec2,
  p3: Vec2,
  t: number
): Vec2 {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * c1.x + 3 * u * tt * c2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * c1.y + 3 * u * tt * c2.y + ttt * p3.y,
  };
}

/** Samples a PrimitiveLayer into a local polygon/polyline for hit-testing and bounds. */
export function samplePrimitivePoints(layer: PrimitiveLayer): Vec2[] {
  const hw = layer.width * 0.5;
  const hh = layer.height * 0.5;

  switch (layer.primitive) {
    case 'rect':
      return [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];

    case 'ellipse': {
      const pts: Vec2[] = [];
      const steps = 32;
      for (let i = 0; i < steps; i++) {
        const ang = (i * 2 * Math.PI) / steps;
        pts.push({ x: hw * Math.cos(ang), y: hh * Math.sin(ang) });
      }
      return pts;
    }

    case 'triangle':
      return [
        { x: 0, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];

    case 'polygon': {
      const sides = Math.max(3, Math.round(layer.sides ?? 6));
      const pts: Vec2[] = [];
      for (let i = 0; i < sides; i++) {
        const ang = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
        pts.push({ x: hw * Math.cos(ang), y: hh * Math.sin(ang) });
      }
      return pts;
    }

    case 'star': {
      const spikes = Math.max(3, Math.round(layer.sides ?? 5));
      const ratio = Math.max(0.15, Math.min(0.9, layer.innerRadiusRatio ?? 0.45));
      const pts: Vec2[] = [];
      const total = spikes * 2;
      for (let i = 0; i < total; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / spikes;
        const rScale = i % 2 === 0 ? 1 : ratio;
        pts.push({
          x: hw * rScale * Math.cos(ang),
          y: hh * rScale * Math.sin(ang),
        });
      }
      return pts;
    }

    case 'line':
      return [
        { x: -hw, y: 0 },
        { x: hw, y: 0 },
      ];
  }
}

/** Traces a PrimitiveLayer path onto an HTML5 Canvas 2D context in layer-local coordinates. */
export function tracePrimitivePath(
  ctx: CanvasRenderingContext2D,
  layer: PrimitiveLayer
): void {
  const hw = layer.width * 0.5;
  const hh = layer.height * 0.5;

  ctx.beginPath();
  if (layer.primitive === 'rect') {
    ctx.rect(-hw, -hh, layer.width, layer.height);
    return;
  }
  if (layer.primitive === 'ellipse') {
    ctx.ellipse(0, 0, Math.abs(hw), Math.abs(hh), 0, 0, Math.PI * 2);
    return;
  }

  const pts = samplePrimitivePoints(layer);
  if (pts.length === 0) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  if (layer.primitive !== 'line') {
    ctx.closePath();
  }
}

/** Traces a cubic Bezier PathLayer onto a Canvas 2D context in layer-local coordinates. */
export function traceBezierPath(
  ctx: CanvasRenderingContext2D,
  anchors: readonly BezierAnchor[],
  closed: boolean
): void {
  if (anchors.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(anchors[0].pos.x, anchors[0].pos.y);

  const segCount = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a0 = anchors[i];
    const a1 = anchors[(i + 1) % anchors.length];
    const c1 = { x: a0.pos.x + a0.outHandle.x, y: a0.pos.y + a0.outHandle.y };
    const c2 = { x: a1.pos.x + a1.inHandle.x, y: a1.pos.y + a1.inHandle.y };
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, a1.pos.x, a1.pos.y);
  }

  if (closed && anchors.length >= 2) {
    ctx.closePath();
  }
}

/** Samples a cubic Bezier path into polyline points for bounds and hit-testing. */
export function sampleBezierPoints(
  anchors: readonly BezierAnchor[],
  closed: boolean,
  stepsPerSeg = 16
): Vec2[] {
  if (anchors.length === 0) return [];
  if (anchors.length === 1) return [{ ...anchors[0].pos }];

  const pts: Vec2[] = [];
  const segCount = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a0 = anchors[i];
    const a1 = anchors[(i + 1) % anchors.length];
    const c1 = { x: a0.pos.x + a0.outHandle.x, y: a0.pos.y + a0.outHandle.y };
    const c2 = { x: a1.pos.x + a1.inHandle.x, y: a1.pos.y + a1.inHandle.y };
    for (let s = 0; s < stepsPerSeg; s++) {
      pts.push(evalCubicBezier(a0.pos, c1, c2, a1.pos, s / stepsPerSeg));
    }
  }
  if (!closed) {
    pts.push({ ...anchors[anchors.length - 1].pos });
  }
  return pts;
}

/** Computes tight layer-local bounding box for selection gizmo and alignment. */
export function getLayerLocalBounds(layer: PatternLayer): Bounds2D {
  if (layer.kind === 'bitmap') {
    const hw = Math.abs(layer.width) * 0.5;
    const hh = Math.abs(layer.height) * 0.5;
    return { minX: -hw, minY: -hh, maxX: hw, maxY: hh };
  }

  if (layer.kind === 'primitive') {
    const hw = Math.abs(layer.width) * 0.5;
    const hh =
      layer.primitive === 'line'
        ? Math.max(4, layer.strokeWidth * 0.5)
        : Math.abs(layer.height) * 0.5;
    return { minX: -hw, minY: -hh, maxX: hw, maxY: hh };
  }

  const pts = sampleBezierPoints(layer.anchors, layer.closed, 12);
  if (pts.length === 0) {
    return { minX: -10, minY: -10, maxX: 10, maxY: 10 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (maxX - minX < 8) {
    const midX = (minX + maxX) * 0.5;
    minX = midX - 4;
    maxX = midX + 4;
  }
  if (maxY - minY < 8) {
    const midY = (minY + maxY) * 0.5;
    minY = midY - 4;
    maxY = midY + 4;
  }
  return { minX, minY, maxX, maxY };
}

/** Shortest Euclidean distance from point `pt` to segment `ab`. */
export function pointToSegmentDist(pt: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return vecDist(pt, a);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

/** Checks whether a point in TileSlot local coordinates hits a layer (fill or stroke). */
export function hitTestLayer(
  layer: PatternLayer,
  slotLocalPt: Vec2,
  strokeTolerance: number
): boolean {
  const inv = matInvert(getLayerTransformMatrix(layer.transform));
  if (!inv) return false;
  const localPt = applyMat(inv, slotLocalPt);

  const avgScale =
    (Math.abs(layer.transform.scaleX) + Math.abs(layer.transform.scaleY)) * 0.5;
  const localTol =
    Math.max(strokeTolerance, layer.strokeEnabled ? layer.strokeWidth * 0.5 + 3 : 4) /
    Math.max(0.15, avgScale);

  if (layer.kind === 'bitmap') {
    const hw = Math.abs(layer.width) * 0.5 + localTol * 0.25;
    const hh = Math.abs(layer.height) * 0.5 + localTol * 0.25;
    return Math.abs(localPt.x) <= hw && Math.abs(localPt.y) <= hh;
  }

  if (layer.kind === 'primitive') {
    const pts = samplePrimitivePoints(layer);
    const isClosed = layer.primitive !== 'line';
    if (isClosed && layer.fillEnabled && pointInPolygon(localPt, pts)) {
      return true;
    }
    const segCount = isClosed ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      if (pointToSegmentDist(localPt, pts[i], pts[(i + 1) % pts.length]) <= localTol) {
        return true;
      }
    }
    return false;
  }

  const pts = sampleBezierPoints(layer.anchors, layer.closed, 16);
  if (pts.length === 0) return false;
  if (layer.closed && layer.fillEnabled && pts.length >= 3 && pointInPolygon(localPt, pts)) {
    return true;
  }
  const segCount = layer.closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segCount; i++) {
    if (pointToSegmentDist(localPt, pts[i], pts[(i + 1) % pts.length]) <= localTol) {
      return true;
    }
  }
  return false;
}

/** Finds the closest Bezier segment in layer-local coordinates for inserting a new node. */
export function hitTestBezierSegment(
  anchors: readonly BezierAnchor[],
  closed: boolean,
  layerLocalPt: Vec2,
  tolerance: number
): { segmentIndex: number; t: number; point: Vec2 } | null {
  if (anchors.length < 2) return null;
  const segCount = closed ? anchors.length : anchors.length - 1;
  const steps = 24;
  let bestDist = tolerance;
  let bestHit: { segmentIndex: number; t: number; point: Vec2 } | null = null;

  for (let i = 0; i < segCount; i++) {
    const a0 = anchors[i];
    const a1 = anchors[(i + 1) % anchors.length];
    const c1 = { x: a0.pos.x + a0.outHandle.x, y: a0.pos.y + a0.outHandle.y };
    const c2 = { x: a1.pos.x + a1.inHandle.x, y: a1.pos.y + a1.inHandle.y };

    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const p = evalCubicBezier(a0.pos, c1, c2, a1.pos, t);
      const d = vecDist(layerLocalPt, p);
      if (d < bestDist) {
        bestDist = d;
        bestHit = { segmentIndex: i, t, point: p };
      }
    }
  }

  return bestHit;
}

/**
 * Exact de Casteljau subdivision of a cubic Bezier segment at `t`.
 * Inserts a new anchor while keeping the exact curve geometry unchanged.
 */
export function splitBezierSegment(
  anchors: readonly BezierAnchor[],
  closed: boolean,
  segmentIndex: number,
  t: number
): BezierAnchor[] {
  const next = anchors.map((a) => ({
    pos: { ...a.pos },
    inHandle: { ...a.inHandle },
    outHandle: { ...a.outHandle },
    symmetric: a.symmetric,
  }));

  const i0 = segmentIndex;
  const i1 = (segmentIndex + 1) % anchors.length;
  if (!closed && i1 === 0) return next;

  const a0 = next[i0];
  const a1 = next[i1];

  const p0 = a0.pos;
  const p1 = { x: a0.pos.x + a0.outHandle.x, y: a0.pos.y + a0.outHandle.y };
  const p2 = { x: a1.pos.x + a1.inHandle.x, y: a1.pos.y + a1.inHandle.y };
  const p3 = a1.pos;

  const q0 = vecLerp(p0, p1, t);
  const q1 = vecLerp(p1, p2, t);
  const q2 = vecLerp(p2, p3, t);

  const r0 = vecLerp(q0, q1, t);
  const r1 = vecLerp(q1, q2, t);
  const s = vecLerp(r0, r1, t);

  a0.outHandle = { x: q0.x - p0.x, y: q0.y - p0.y };
  a1.inHandle = { x: q2.x - p3.x, y: q2.y - p3.y };

  const inserted: BezierAnchor = {
    pos: s,
    inHandle: { x: r0.x - s.x, y: r0.y - s.y },
    outHandle: { x: r1.x - s.x, y: r1.y - s.y },
    symmetric: false,
  };

  next.splice(i0 + 1, 0, inserted);
  return next;
}

/** Ramer-Douglas-Peucker polyline simplification. */
export function simplifyPolylineRDP(points: readonly Vec2[], epsilon: number): Vec2[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));

  let maxDist = 0;
  let maxIdx = 0;
  const start = points[0];
  const end = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegmentDist(points[i], start, end);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyPolylineRDP(points.slice(0, maxIdx + 1), epsilon);
    const right = simplifyPolylineRDP(points.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [{ ...start }, { ...end }];
}

/**
 * Converts a raw freehand stroke (in TileSlot local space) into a clean, centered
 * cubic Bezier path with smooth tangent handles and sharp corner detection.
 */
export function fitFreehandToBezier(
  rawSlotPoints: readonly Vec2[],
  epsilon: number
): { anchors: BezierAnchor[]; closed: boolean; center: Vec2 } {
  if (rawSlotPoints.length < 2) {
    const p = rawSlotPoints[0] ?? { x: 0, y: 0 };
    return {
      anchors: [
        { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: true },
      ],
      closed: false,
      center: { ...p },
    };
  }

  const closeThreshold = Math.max(14, epsilon * 3.5);
  const shouldClose =
    rawSlotPoints.length >= 6 &&
    vecDist(rawSlotPoints[0], rawSlotPoints[rawSlotPoints.length - 1]) <= closeThreshold;

  const workingPts = shouldClose ? rawSlotPoints.slice(0, -1) : rawSlotPoints;
  let simplified = simplifyPolylineRDP(workingPts, Math.max(1.5, epsilon));

  if (shouldClose && simplified.length >= 3) {
    if (vecDist(simplified[0], simplified[simplified.length - 1]) < epsilon * 1.5) {
      simplified = simplified.slice(0, -1);
    }
  }

  // Center points around their bounding-box center so transform.x/y matches visual center
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of simplified) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const center = { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5 };
  const localPts = simplified.map((p) => ({ x: p.x - center.x, y: p.y - center.y }));

  const n = localPts.length;
  const anchors: BezierAnchor[] = localPts.map((pos, i) => {
    const hasPrev = shouldClose || i > 0;
    const hasNext = shouldClose || i < n - 1;
    const prev = localPts[(i - 1 + n) % n];
    const next = localPts[(i + 1) % n];

    if (!hasPrev && !hasNext) {
      return {
        pos,
        inHandle: { x: 0, y: 0 },
        outHandle: { x: 0, y: 0 },
        symmetric: false,
      };
    }

    if (!hasPrev) {
      const len = vecDist(pos, next);
      const dir = len > 1e-6 ? { x: (next.x - pos.x) / len, y: (next.y - pos.y) / len } : { x: 0, y: 0 };
      return {
        pos,
        inHandle: { x: 0, y: 0 },
        outHandle: { x: dir.x * len * 0.25, y: dir.y * len * 0.25 },
        symmetric: false,
      };
    }

    if (!hasNext) {
      const len = vecDist(prev, pos);
      const dir = len > 1e-6 ? { x: (prev.x - pos.x) / len, y: (prev.y - pos.y) / len } : { x: 0, y: 0 };
      return {
        pos,
        inHandle: { x: dir.x * len * 0.25, y: dir.y * len * 0.25 },
        outHandle: { x: 0, y: 0 },
        symmetric: false,
      };
    }

    const vIn = { x: pos.x - prev.x, y: pos.y - prev.y };
    const vOut = { x: next.x - pos.x, y: next.y - pos.y };
    const lenIn = Math.hypot(vIn.x, vIn.y);
    const lenOut = Math.hypot(vOut.x, vOut.y);

    if (lenIn < 1e-6 || lenOut < 1e-6) {
      return {
        pos,
        inHandle: { x: 0, y: 0 },
        outHandle: { x: 0, y: 0 },
        symmetric: false,
      };
    }

    const dot = (vIn.x * vOut.x + vIn.y * vOut.y) / (lenIn * lenOut);
    // Sharp corner detection (< ~75 degrees turning)
    if (dot < -0.25) {
      return {
        pos,
        inHandle: { x: 0, y: 0 },
        outHandle: { x: 0, y: 0 },
        symmetric: false,
      };
    }

    // Smooth Catmull-Rom tangent direction from prev -> next
    const chord = { x: next.x - prev.x, y: next.y - prev.y };
    const chordLen = Math.hypot(chord.x, chord.y);
    if (chordLen < 1e-6) {
      return {
        pos,
        inHandle: { x: 0, y: 0 },
        outHandle: { x: 0, y: 0 },
        symmetric: false,
      };
    }
    const tx = chord.x / chordLen;
    const ty = chord.y / chordLen;

    return {
      pos,
      inHandle: { x: -tx * lenIn * 0.28, y: -ty * lenIn * 0.28 },
      outHandle: { x: tx * lenOut * 0.28, y: ty * lenOut * 0.28 },
      symmetric: true,
    };
  });

  return { anchors, closed: shouldClose && anchors.length >= 3, center };
}

/** Shifts a PathLayer's anchors so their bounding-box midpoint is at (0,0), updating transform.x/y cleanly. */
export function recenterPathLayer(layer: PathLayer): PathLayer {
  if (layer.anchors.length === 0) return layer;
  const bounds = getLayerLocalBounds(layer);
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cy = (bounds.minY + bounds.maxY) * 0.5;
  if (Math.hypot(cx, cy) < 1e-4) return layer;

  const offsetWorld = applyMat(
    matMultiply(matRotate(layer.transform.rotation), matScale(layer.transform.scaleX, layer.transform.scaleY)),
    { x: cx, y: cy }
  );

  return {
    ...layer,
    transform: {
      ...layer.transform,
      x: layer.transform.x + offsetWorld.x,
      y: layer.transform.y + offsetWorld.y,
    },
    anchors: layer.anchors.map((a) => ({
      ...a,
      pos: { x: a.pos.x - cx, y: a.pos.y - cy },
    })),
  };
}
