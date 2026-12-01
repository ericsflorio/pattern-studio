import type { Bounds2D, Mat2D, Vec2 } from '../types/pattern.ts';

/**
 * Pure 2D vector and affine matrix utilities.
 * Note on matrix convention:
 *   x' = a * x + c * y + tx
 *   y' = b * x + d * y + ty
 * So composition `matMultiply(A, B)` applies B first, then A (standard math order).
 */

export function vec2(x: number, y: number): Vec2 {
  return { x, y };
}

export function vecAdd(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function vecSub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function vecScale(v: Vec2, s: number): Vec2 {
  return { x: v.x * s, y: v.y * s };
}

export function vecLerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function vecLength(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}

export function vecDist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function matIdentity(): Mat2D {
  return { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
}

export function matTranslate(tx: number, ty: number): Mat2D {
  return { a: 1, b: 0, c: 0, d: 1, tx, ty };
}

export function matRotate(angleRad: number): Mat2D {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return { a: cos, b: sin, c: -sin, d: cos, tx: 0, ty: 0 };
}

export function matScale(sx: number, sy: number): Mat2D {
  return { a: sx, b: 0, c: 0, d: sy, tx: 0, ty: 0 };
}

/** Reflection across a line through the origin at `angleRad` radians from the +X axis. */
export function matReflect(angleRad: number): Mat2D {
  const cos2 = Math.cos(2 * angleRad);
  const sin2 = Math.sin(2 * angleRad);
  return { a: cos2, b: sin2, c: sin2, d: -cos2, tx: 0, ty: 0 };
}

/** Returns A * B (applying B first, then A). */
export function matMultiply(m1: Mat2D, m2: Mat2D): Mat2D {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    tx: m1.a * m2.tx + m1.c * m2.ty + m1.tx,
    ty: m1.b * m2.tx + m1.d * m2.ty + m1.ty,
  };
}

export function matDeterminant(m: Mat2D): number {
  return m.a * m.d - m.b * m.c;
}

export function matInvert(m: Mat2D): Mat2D | null {
  const det = matDeterminant(m);
  if (Math.abs(det) < 1e-10) {
    return null;
  }
  const invDet = 1 / det;
  return {
    a: m.d * invDet,
    b: -m.b * invDet,
    c: -m.c * invDet,
    d: m.a * invDet,
    tx: (m.c * m.ty - m.d * m.tx) * invDet,
    ty: (m.b * m.tx - m.a * m.ty) * invDet,
  };
}

export function applyMat(m: Mat2D, pt: Vec2): Vec2 {
  return {
    x: m.a * pt.x + m.c * pt.y + m.tx,
    y: m.b * pt.x + m.d * pt.y + m.ty,
  };
}

export function applyMatToPolygon(m: Mat2D, pts: readonly Vec2[]): Vec2[] {
  return pts.map((p) => applyMat(m, p));
}

/**
 * Computes a rigid/similarity transform mapping a canonical centered polygon
 * (or two reference points) onto target points.
 * Uses the first two edges / vertices when lengths match, preserving orientation.
 */
export function matFromTrianglePair(
  srcO: Vec2,
  srcU: Vec2,
  srcV: Vec2,
  dstO: Vec2,
  dstU: Vec2,
  dstV: Vec2
): Mat2D {
  const su = vecSub(srcU, srcO);
  const sv = vecSub(srcV, srcO);
  const du = vecSub(dstU, dstO);
  const dv = vecSub(dstV, dstO);

  const srcMat: Mat2D = { a: su.x, b: su.y, c: sv.x, d: sv.y, tx: srcO.x, ty: srcO.y };
  const dstMat: Mat2D = { a: du.x, b: du.y, c: dv.x, d: dv.y, tx: dstO.x, ty: dstO.y };
  const invSrc = matInvert(srcMat);
  if (!invSrc) {
    return matIdentity();
  }
  return matMultiply(dstMat, invSrc);
}

/** Returns the geometric centroid (area-weighted for general polygons, vertex average fallback). */
export function polygonCentroid(pts: readonly Vec2[]): Vec2 {
  if (pts.length === 0) return { x: 0, y: 0 };
  let signedArea2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    const cross = p0.x * p1.y - p1.x * p0.y;
    signedArea2 += cross;
    cx += (p0.x + p1.x) * cross;
    cy += (p0.y + p1.y) * cross;
  }
  if (Math.abs(signedArea2) < 1e-8) {
    // Fallback to simple vertex average for degenerate polygons
    let sx = 0;
    let sy = 0;
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / pts.length, y: sy / pts.length };
  }
  const factor = 1 / (3 * signedArea2);
  return { x: cx * factor, y: cy * factor };
}

/** Signed polygon area (positive for CCW in standard math coords). */
export function polygonSignedArea(pts: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    sum += p0.x * p1.y - p1.x * p0.y;
  }
  return sum * 0.5;
}

/** Unsigned polygon area. */
export function polygonArea(pts: readonly Vec2[]): number {
  return Math.abs(polygonSignedArea(pts));
}

/** Shifts a polygon so its centroid sits exactly at (0, 0), returning both centered vertices and original centroid. */
export function centerPolygon(pts: readonly Vec2[]): { centered: Vec2[]; centroid: Vec2 } {
  const centroid = polygonCentroid(pts);
  const centered = pts.map((p) => ({ x: p.x - centroid.x, y: p.y - centroid.y }));
  return { centered, centroid };
}

/** Generates a regular polygon with given side count, exact edge length, and starting vertex angle. */
export function regularPolygon(sides: number, edgeLength: number, startAngleRad = 0): Vec2[] {
  const radius = edgeLength / (2 * Math.sin(Math.PI / sides));
  const vertices: Vec2[] = [];
  for (let k = 0; k < sides; k++) {
    const angle = startAngleRad + (k * 2 * Math.PI) / sides;
    vertices.push({
      x: radius * Math.cos(angle),
      y: radius * Math.sin(angle),
    });
  }
  return vertices;
}

/** Ray-casting point-in-polygon check (works for concave polygons too, e.g., Penrose Darts and Stars). */
export function pointInPolygon(pt: Vec2, pts: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Computes axis-aligned bounding box of a polygon. */
export function polygonBounds(pts: readonly Vec2[]): Bounds2D {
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
  return { minX, minY, maxX, maxY };
}

/** Checks whether two bounding boxes overlap. */
export function boundsOverlap(a: Bounds2D, b: Bounds2D): boolean {
  return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

/**
 * Given lattice basis vectors (basisU, basisV) and a viewport bounding box,
 * computes exact integer index ranges [minI..maxI] and [minJ..maxJ] covering the viewport.
 * When `maxExtent > 0`, clamps indices symmetrically to [-maxExtent..maxExtent].
 */
export function computeLatticeRange(
  basisU: Vec2,
  basisV: Vec2,
  bounds: Bounds2D,
  pad = 2,
  maxExtent = 0
): { minI: number; maxI: number; minJ: number; maxJ: number } {
  const det = basisU.x * basisV.y - basisU.y * basisV.x;
  if (Math.abs(det) < 1e-6) {
    return { minI: -2, maxI: 2, minJ: -2, maxJ: 2 };
  }

  const corners: Vec2[] = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ];

  let minI = Infinity;
  let maxI = -Infinity;
  let minJ = Infinity;
  let maxJ = -Infinity;

  for (const c of corners) {
    // Solve i * basisU + j * basisV = c
    const i = (c.x * basisV.y - c.y * basisV.x) / det;
    const j = (basisU.x * c.y - basisU.y * c.x) / det;
    if (i < minI) minI = i;
    if (i > maxI) maxI = i;
    if (j < minJ) minJ = j;
    if (j > maxJ) maxJ = j;
  }

  // Clamp total range safely so extreme zoom-out or large maxExtent never freezes the browser
  const cap = maxExtent > 0 ? Math.min(60, Math.round(maxExtent)) : 60;
  const clampedMinI = Math.max(-cap, Math.floor(minI) - pad);
  const clampedMaxI = Math.min(cap, Math.ceil(maxI) + pad);
  const clampedMinJ = Math.max(-cap, Math.floor(minJ) - pad);
  const clampedMaxJ = Math.min(cap, Math.ceil(maxJ) + pad);

  return {
    minI: clampedMinI,
    maxI: clampedMaxI,
    minJ: clampedMinJ,
    maxJ: clampedMaxJ,
  };
}

/**
 * Detects the highest cyclic rotational symmetry order k >= 1 around (0, 0)
 * that leaves a centered polygon's boundary invariant (e.g., 4 for Square, 6 for Hex, 2 for Rhombus).
 */
export function detectPolygonRotationalSymmetry(polygon: readonly Vec2[]): number {
  const n = polygon.length;
  if (n < 3) return 1;

  let maxR = 0;
  for (const p of polygon) {
    const r = Math.hypot(p.x, p.y);
    if (r > maxR) maxR = r;
  }
  if (maxR < 1e-6) return 1;
  const tol = Math.max(1e-3, maxR * 2e-3);

  for (let k = n; k >= 2; k--) {
    if (n % k !== 0) continue;
    const ang = (2 * Math.PI) / k;
    const c = Math.cos(ang);
    const s = Math.sin(ang);

    let allMatch = true;
    for (let i = 0; i < n; i++) {
      const p = polygon[i];
      const rx = p.x * c - p.y * s;
      const ry = p.x * s + p.y * c;
      let matched = false;
      for (let j = 0; j < n; j++) {
        if (Math.hypot(rx - polygon[j].x, ry - polygon[j].y) <= tol) {
          matched = true;
          break;
        }
      }
      if (!matched) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return k;
  }
  return 1;
}

/**
 * Checks whether mirroring across the local Y-axis (`x -> -x`, i.e. flipX)
 * or local X-axis (`y -> -y`, i.e. flipY) preserves the centered polygon boundary.
 */
export function detectPolygonAxisSymmetry(polygon: readonly Vec2[]): {
  x: boolean;
  y: boolean;
} {
  const n = polygon.length;
  if (n < 3) return { x: false, y: false };

  let maxR = 0;
  for (const p of polygon) {
    const r = Math.hypot(p.x, p.y);
    if (r > maxR) maxR = r;
  }
  const tol = Math.max(1e-3, maxR * 2e-3);

  const checkAxis = (sx: number, sy: number): boolean => {
    for (let i = 0; i < n; i++) {
      const mx = polygon[i].x * sx;
      const my = polygon[i].y * sy;
      let matched = false;
      for (let j = 0; j < n; j++) {
        if (Math.hypot(mx - polygon[j].x, my - polygon[j].y) <= tol) {
          matched = true;
          break;
        }
      }
      if (!matched) return false;
    }
    return true;
  };

  return {
    x: checkAxis(-1, 1),
    y: checkAxis(1, -1),
  };
}
