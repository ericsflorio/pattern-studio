import type {
  BezierAnchor,
  Bounds2D,
  EscherEdgeGuide,
  EscherPresetId,
  EscherRuleKind,
  EscherVertexHandle,
  PatternConfig,
  TileInstance,
  TileSlot,
  TilingResult,
  UnitCellPlacement,
  Vec2,
} from '../types/pattern.ts';
import { sampleBezierPoints } from './bezierUtils.ts';
import {
  centerPolygon,
  computeLatticeRange,
  matIdentity,
  matMultiply,
  matRotate,
  matScale,
  matTranslate,
  polygonArea,
  regularPolygon,
} from './math2d.ts';

export type EscherPresetGroup = 'square' | 'hex-tri' | 'multi';

export interface EscherPresetMeta {
  id: EscherPresetId;
  code: string;
  label: string;
  group: EscherPresetGroup;
  defaultColors: 2 | 3 | 4;
  description: string;
}

export const ESCHER_PRESETS_META: EscherPresetMeta[] = [
  {
    id: 'escher-sq-t',
    code: 'TTTT',
    label: 'Translação Quadrada',
    group: 'square',
    defaultColors: 2,
    description: 'Bordas opostas transladadas (estilo peixes/ondas alinhados)',
  },
  {
    id: 'escher-sq-g',
    code: 'TGTG',
    label: 'Glide-Reflection',
    group: 'square',
    defaultColors: 2,
    description: 'Borda espelhada e deslizada (pássaros alternando direção)',
  },
  {
    id: 'escher-sq-gg',
    code: 'GGGG',
    label: 'Glide Duplo',
    group: 'square',
    defaultColors: 4,
    description: 'Ambos os pares com reflexão deslizante em 4 orientações',
  },
  {
    id: 'escher-sq-c',
    code: 'CCCC',
    label: 'Rotação 180° (Meio-Lado)',
    group: 'square',
    defaultColors: 2,
    description: 'Cada metade da aresta gira 180° no seu próprio ponto médio',
  },
  {
    id: 'escher-sq-c4',
    code: 'C4C4',
    label: 'Catavento 90°',
    group: 'square',
    defaultColors: 4,
    description: 'Arestas adjacentes giram 90° ao redor dos vértices',
  },
  {
    id: 'escher-hex-c3',
    code: 'C3C3C3',
    label: 'Répteis de Escher (120°)',
    group: 'hex-tri',
    defaultColors: 3,
    description: 'Clássico hexágono de 3 direções (lagartos entrelaçados)',
  },
  {
    id: 'escher-hex-t',
    code: 'TTT',
    label: 'Translação Hexagonal',
    group: 'hex-tri',
    defaultColors: 3,
    description: '3 pares de arestas opostas transladadas',
  },
  {
    id: 'escher-tri-c6',
    code: 'C6',
    label: 'Triângulo 60° + 180°',
    group: 'hex-tri',
    defaultColors: 3,
    description: '6 peças giram em estrela com borda externa em rotação 180°',
  },
  {
    id: 'escher-multi-488',
    code: '4.8.8 Escher',
    label: 'Octógono + Quadrado',
    group: 'multi',
    defaultColors: 2,
    description: 'Dois polígonos acoplados: editar o Octógono esculpe o Quadrado!',
  },
];

const EDGE_COLORS = [
  '#38bdf8',
  '#f97316',
  '#10b981',
  '#f472b6',
  '#fbbf24',
  '#a78bfa',
];

// ---------------------------------------------------------------------------
// Normalized (u, v) <-> Slot-local coordinate transforms
// ---------------------------------------------------------------------------

/** Maps a normalized (u, v) point onto directed edge A -> B in slot-local coordinates. */
export function mapNormalizedPoint(A: Vec2, B: Vec2, pt: Vec2): Vec2 {
  const ex = B.x - A.x;
  const ey = B.y - A.y;
  const len = Math.hypot(ex, ey) || 1;
  const tx = ex / len;
  const ty = ey / len;
  const nx = -ty;
  const ny = tx;
  return {
    x: A.x + tx * (pt.x * len) + nx * (pt.y * len),
    y: A.y + ty * (pt.x * len) + ny * (pt.y * len),
  };
}

/** Maps a normalized (du, dv) handle delta onto directed edge A -> B. */
export function mapNormalizedDelta(A: Vec2, B: Vec2, delta: Vec2): Vec2 {
  const ex = B.x - A.x;
  const ey = B.y - A.y;
  const len = Math.hypot(ex, ey) || 1;
  const tx = ex / len;
  const ty = ey / len;
  const nx = -ty;
  const ny = tx;
  return {
    x: tx * (delta.x * len) + nx * (delta.y * len),
    y: ty * (delta.x * len) + ny * (delta.y * len),
  };
}

/** Converts a slot-local point back to normalized (u, v) coordinates on edge A -> B. */
export function slotToNormalizedPoint(A: Vec2, B: Vec2, slotPt: Vec2): Vec2 {
  const ex = B.x - A.x;
  const ey = B.y - A.y;
  const len = Math.hypot(ex, ey) || 1;
  const tx = ex / len;
  const ty = ey / len;
  const nx = -ty;
  const ny = tx;
  const dx = slotPt.x - A.x;
  const dy = slotPt.y - A.y;
  return {
    x: (dx * tx + dy * ty) / len,
    y: (dx * nx + dy * ny) / len,
  };
}

/** Converts a slot-local vector delta back to normalized (du, dv) coordinates on edge A -> B. */
export function slotToNormalizedDelta(A: Vec2, B: Vec2, slotDelta: Vec2): Vec2 {
  const ex = B.x - A.x;
  const ey = B.y - A.y;
  const len = Math.hypot(ex, ey) || 1;
  const tx = ex / len;
  const ty = ey / len;
  const nx = -ty;
  const ny = tx;
  return {
    x: (slotDelta.x * tx + slotDelta.y * ty) / len,
    y: (slotDelta.x * nx + slotDelta.y * ny) / len,
  };
}

function mapAnchorsToSlot(
  A: Vec2,
  B: Vec2,
  normAnchors: readonly BezierAnchor[]
): BezierAnchor[] {
  return normAnchors.map((a) => ({
    pos: mapNormalizedPoint(A, B, a.pos),
    inHandle: mapNormalizedDelta(A, B, a.inHandle),
    outHandle: mapNormalizedDelta(A, B, a.outHandle),
    symmetric: a.symmetric,
    mode: a.mode,
  }));
}

// ---------------------------------------------------------------------------
// Partner Edge Transformations in Normalized (u, v) Space
// ---------------------------------------------------------------------------

/** Reverses direction (u -> 1-u) and negates v (T, R, and multi-slot shared edges). */
export function transformReverseNegV(anchors: readonly BezierAnchor[]): BezierAnchor[] {
  const out: BezierAnchor[] = [];
  for (let i = anchors.length - 1; i >= 0; i--) {
    const a = anchors[i];
    out.push({
      pos: { x: 1 - a.pos.x, y: -a.pos.y },
      inHandle: { x: -a.outHandle.x, y: -a.outHandle.y },
      outHandle: { x: -a.inHandle.x, y: -a.inHandle.y },
      symmetric: a.symmetric,
      mode: a.mode,
    });
  }
  return out;
}

/** Preserves direction (u -> u) and negates v (Glide-Reflection G). */
export function transformForwardNegV(anchors: readonly BezierAnchor[]): BezierAnchor[] {
  return anchors.map((a) => ({
    pos: { x: a.pos.x, y: -a.pos.y },
    inHandle: { x: a.inHandle.x, y: -a.inHandle.y },
    outHandle: { x: a.outHandle.x, y: -a.outHandle.y },
    symmetric: a.symmetric,
    mode: a.mode,
  }));
}

/**
 * Expands a half-edge (u in [0..0.5]) by rotating it 180° around midpoint (0.5, 0)
 * onto [0.5..1] for C (Midpoint 180° Rotation) edges.
 */
export function expandMidpointRotationEdge(
  halfAnchors: readonly BezierAnchor[]
): BezierAnchor[] {
  if (halfAnchors.length < 2) {
    return [
      { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'auto-corner' },
      { pos: { x: 1, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'auto-corner' },
    ];
  }

  const firstHalf = halfAnchors.map((a) => ({
    pos: { ...a.pos },
    inHandle: { ...a.inHandle },
    outHandle: { ...a.outHandle },
    symmetric: a.symmetric,
    mode: a.mode,
  }));

  const midIdx = firstHalf.length - 1;
  // Lock midpoint at (0.5, 0) and ensure smooth 180° tangent continuity across midpoint
  firstHalf[midIdx].pos = { x: 0.5, y: 0 };
  const midIn = firstHalf[midIdx].inHandle;
  firstHalf[midIdx].outHandle = { x: -midIn.x, y: -midIn.y };
  firstHalf[midIdx].symmetric = true;
  firstHalf[midIdx].mode = 'smooth-symmetric';

  const secondHalf: BezierAnchor[] = [];
  for (let i = midIdx - 1; i >= 0; i--) {
    const a = firstHalf[i];
    secondHalf.push({
      pos: { x: 1 - a.pos.x, y: -a.pos.y },
      inHandle: { x: -a.outHandle.x, y: -a.outHandle.y },
      outHandle: { x: -a.inHandle.x, y: -a.inHandle.y },
      symmetric: a.symmetric,
      mode: a.mode,
    });
  }

  return [...firstHalf, ...secondHalf];
}

// ---------------------------------------------------------------------------
// Curve Generators (Default organic S-wave, Straight, Random)
// ---------------------------------------------------------------------------

export function createStraightEscherCurve(ruleKind: EscherRuleKind): BezierAnchor[] {
  const endU = ruleKind === 'C' ? 0.5 : 1;
  return [
    { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'auto-corner' },
    { pos: { x: endU, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'auto-corner' },
  ];
}

export function createDefaultEscherCurve(
  ruleKind: EscherRuleKind,
  seedIndex: number
): BezierAnchor[] {
  const sign = seedIndex % 2 === 0 ? 1 : -1;
  if (ruleKind === 'C') {
    const amp = 0.14 * sign;
    return [
      { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.08, y: amp * 0.6 }, symmetric: false, mode: 'free' },
      { pos: { x: 0.25, y: amp }, inHandle: { x: -0.09, y: 0 }, outHandle: { x: 0.09, y: 0 }, symmetric: true, mode: 'smooth-symmetric' },
      { pos: { x: 0.5, y: 0 }, inHandle: { x: -0.08, y: amp * 0.55 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'smooth-symmetric' },
    ];
  }

  const amp = 0.14 * sign;
  return [
    { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.14, y: amp * 1.1 }, symmetric: false, mode: 'free' },
    { pos: { x: 0.52, y: amp * 0.7 }, inHandle: { x: -0.16, y: -amp * 0.8 }, outHandle: { x: 0.16, y: amp * 0.8 }, symmetric: true, mode: 'smooth-symmetric' },
    { pos: { x: 1, y: 0 }, inHandle: { x: -0.14, y: -amp * 0.9 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'free' },
  ];
}

export function createRandomEscherCurve(ruleKind: EscherRuleKind): BezierAnchor[] {
  const r = (min: number, max: number) => min + Math.random() * (max - min);
  if (ruleKind === 'C') {
    const v1 = r(-0.19, 0.19);
    return [
      { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.09, y: r(-0.12, 0.12) }, symmetric: false, mode: 'free' },
      { pos: { x: r(0.18, 0.34), y: v1 }, inHandle: { x: -0.08, y: r(-0.07, 0.07) }, outHandle: { x: 0.08, y: -r(-0.07, 0.07) }, symmetric: false, mode: 'smooth-aligned' },
      { pos: { x: 0.5, y: 0 }, inHandle: { x: -0.09, y: r(-0.14, 0.14) }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'smooth-symmetric' },
    ];
  }

  const v1 = r(-0.2, 0.2);
  const v2 = -v1 * r(0.4, 1.0);
  return [
    { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.12, y: r(-0.12, 0.12) }, symmetric: false, mode: 'free' },
    { pos: { x: r(0.24, 0.4), y: v1 }, inHandle: { x: -0.1, y: 0 }, outHandle: { x: 0.1, y: 0 }, symmetric: true, mode: 'smooth-symmetric' },
    { pos: { x: r(0.6, 0.78), y: v2 }, inHandle: { x: -0.1, y: 0 }, outHandle: { x: 0.1, y: 0 }, symmetric: true, mode: 'smooth-symmetric' },
    { pos: { x: 1, y: 0 }, inHandle: { x: -0.12, y: r(-0.12, 0.12) }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'free' },
  ];
}

// ---------------------------------------------------------------------------
// Movable Base Polygon Vertices per Escher Symmetry Rule
// ---------------------------------------------------------------------------

/** Returns the default base-polygon vertices for `slot-a` normalized by `tileSize = 1`. */
export function getDefaultEscherNormVertices(preset: EscherPresetId): Vec2[] {
  switch (preset) {
    case 'escher-sq-t':
    case 'escher-sq-g':
    case 'escher-sq-gg':
    case 'escher-sq-c':
    case 'escher-sq-c4':
      return [
        { x: -0.5, y: -0.5 },
        { x: 0.5, y: -0.5 },
        { x: 0.5, y: 0.5 },
        { x: -0.5, y: 0.5 },
      ];
    case 'escher-hex-c3':
    case 'escher-hex-t':
      return regularPolygon(6, 0.6, -Math.PI / 2);
    case 'escher-tri-c6': {
      const L = 0.9;
      const th = (L * Math.sqrt(3)) / 2;
      return centerPolygon([
        { x: 0, y: 0 },
        { x: L, y: 0 },
        { x: L / 2, y: th },
      ]).centered;
    }
    case 'escher-multi-488':
      return regularPolygon(8, 0.5, Math.PI / 8);
  }
}

/** Returns true if dragging vertex `vertexIndex` of `slot-a` preserves exact gapless tiling. */
export function isEscherVertexMovable(
  preset: EscherPresetId,
  vertexIndex: number
): boolean {
  switch (preset) {
    case 'escher-sq-c4':
    case 'escher-tri-c6':
      return false;
    case 'escher-hex-c3':
      return vertexIndex % 2 === 1;
    default:
      return true;
  }
}

/** Returns true if the given Escher preset has at least one movable base vertex. */
export function hasAnyMovableEscherVertex(preset: EscherPresetId): boolean {
  return preset !== 'escher-sq-c4' && preset !== 'escher-tri-c6';
}

function rotateAroundPt(pt: Vec2, center: Vec2, angleRad: number): Vec2 {
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: center.x + dx * c - dy * s,
    y: center.y + dx * s + dy * c,
  };
}

/**
 * Moves a base-polygon vertex (in normalized `tileSize = 1` coordinates) while applying
 * the exact symmetry coupling required so the tessellation remains 100% gapless.
 */
export function moveEscherVertex(
  preset: EscherPresetId,
  currentNormVerts: readonly Vec2[],
  vertexIndex: number,
  targetNorm: Vec2
): Vec2[] {
  const verts = currentNormVerts.map((v) => ({ ...v }));
  if (
    !isEscherVertexMovable(preset, vertexIndex) ||
    vertexIndex < 0 ||
    vertexIndex >= verts.length
  ) {
    return verts;
  }

  switch (preset) {
    case 'escher-sq-t': {
      const opp = (vertexIndex + 2) % 4;
      verts[vertexIndex] = { ...targetNorm };
      verts[opp] = { x: -targetNorm.x, y: -targetNorm.y };
      return polygonArea(verts) > 0.04 ? verts : currentNormVerts.map((v) => ({ ...v }));
    }

    case 'escher-sq-g': {
      // Top edge stays horizontal (y < 0), bottom edge is mirrored centrally (v2 = -v0, v3 = -v1)
      if (vertexIndex === 0 || vertexIndex === 1) {
        const topY = Math.min(-0.08, targetNorm.y);
        verts[vertexIndex].x = targetNorm.x;
        verts[0].y = topY;
        verts[1].y = topY;
      } else {
        const opp = (vertexIndex + 2) % 4;
        const topY = Math.min(-0.08, -targetNorm.y);
        verts[opp].x = -targetNorm.x;
        verts[0].y = topY;
        verts[1].y = topY;
      }
      if (verts[1].x - verts[0].x < 0.14) {
        return currentNormVerts.map((v) => ({ ...v }));
      }
      verts[2] = { x: -verts[0].x, y: -verts[0].y };
      verts[3] = { x: -verts[1].x, y: -verts[1].y };
      return polygonArea(verts) > 0.04 ? verts : currentNormVerts.map((v) => ({ ...v }));
    }

    case 'escher-sq-gg': {
      // Axis-aligned symmetric rectangle keeps double-glide lattice exact
      const hx = Math.max(0.08, Math.abs(targetNorm.x));
      const hy = Math.max(0.08, Math.abs(targetNorm.y));
      return [
        { x: -hx, y: -hy },
        { x: hx, y: -hy },
        { x: hx, y: hy },
        { x: -hx, y: hy },
      ];
    }

    case 'escher-sq-c': {
      // Any arbitrary quadrilateral (even concave) tiles the plane via 180° edge midpoint rotations!
      verts[vertexIndex] = { ...targetNorm };
      const uX = verts[2].x - verts[0].x;
      const uY = verts[2].y - verts[0].y;
      const vX = verts[3].x - verts[1].x;
      const vY = verts[3].y - verts[1].y;
      const diagCross = Math.abs(uX * vY - uY * vX);
      return diagCross > 0.08 && polygonArea(verts) > 0.04
        ? verts
        : currentNormVerts.map((v) => ({ ...v }));
    }

    case 'escher-hex-c3': {
      // Fixed 120° centers are V0, V2, V4; odd vertices V1, V3, V5 rotate synchronously by ±120°
      const V0 = verts[0];
      const V2 = verts[2];
      let v1 = verts[1];
      if (vertexIndex === 1) {
        v1 = { ...targetNorm };
      } else if (vertexIndex === 5) {
        v1 = rotateAroundPt(targetNorm, V0, (-2 * Math.PI) / 3);
      } else if (vertexIndex === 3) {
        v1 = rotateAroundPt(targetNorm, V2, (2 * Math.PI) / 3);
      }
      verts[1] = v1;
      verts[5] = rotateAroundPt(v1, V0, (2 * Math.PI) / 3);
      verts[3] = rotateAroundPt(v1, V2, (-2 * Math.PI) / 3);
      return polygonArea(verts) > 0.05 ? verts : currentNormVerts.map((v) => ({ ...v }));
    }

    case 'escher-hex-t': {
      const opp = (vertexIndex + 3) % 6;
      verts[vertexIndex] = { ...targetNorm };
      verts[opp] = { x: -targetNorm.x, y: -targetNorm.y };
      const buX = verts[1].x + verts[2].x;
      const buY = verts[1].y + verts[2].y;
      const bvX = verts[2].x - verts[0].x;
      const bvY = verts[2].y - verts[0].y;
      const cellCross = Math.abs(buX * bvY - buY * bvX);
      return cellCross > 0.05 && polygonArea(verts) > 0.04
        ? verts
        : currentNormVerts.map((v) => ({ ...v }));
    }

    case 'escher-multi-488': {
      const r8 = (0.5 * (1 + Math.SQRT2)) / 2;
      const Ux = 2 * r8;
      const Vy = 2 * r8;
      if (vertexIndex === 0) {
        verts[0] = { ...targetNorm };
        verts[3] = { x: targetNorm.x - Ux, y: targetNorm.y };
      } else if (vertexIndex === 3) {
        verts[3] = { ...targetNorm };
        verts[0] = { x: targetNorm.x + Ux, y: targetNorm.y };
      } else if (vertexIndex === 1) {
        verts[1] = { ...targetNorm };
        verts[6] = { x: targetNorm.x, y: targetNorm.y - Vy };
      } else if (vertexIndex === 6) {
        verts[6] = { ...targetNorm };
        verts[1] = { x: targetNorm.x, y: targetNorm.y + Vy };
      } else if (vertexIndex === 2) {
        verts[2] = { ...targetNorm };
        verts[5] = { x: targetNorm.x, y: targetNorm.y - Vy };
      } else if (vertexIndex === 5) {
        verts[5] = { ...targetNorm };
        verts[2] = { x: targetNorm.x, y: targetNorm.y + Vy };
      } else if (vertexIndex === 4) {
        verts[4] = { ...targetNorm };
        verts[7] = { x: targetNorm.x + Ux, y: targetNorm.y };
      } else if (vertexIndex === 7) {
        verts[7] = { ...targetNorm };
        verts[4] = { x: targetNorm.x - Ux, y: targetNorm.y };
      }
      const quadVerts: Vec2[] = [
        { x: verts[2].x + Ux, y: verts[2].y },
        { x: verts[7].x, y: verts[7].y + Vy },
        verts[1],
        verts[0],
      ];
      return polygonArea(verts) > 0.04 && polygonArea(quadVerts) > 0.015
        ? verts
        : currentNormVerts.map((v) => ({ ...v }));
    }

    default:
      return verts;
  }
}

// ---------------------------------------------------------------------------
// Preset Builders
// ---------------------------------------------------------------------------

interface EdgeRecipe {
  slotId: string;
  edgeIndex: number;
  masterId: string;
  isMaster: boolean;
  ruleKind: EscherRuleKind;
  colorIndex: number;
  mode: 'identity' | 'reverseNegV' | 'forwardNegV' | 'midpoint180';
}

interface EscherSlotBase {
  id: string;
  name: string;
  vertices: Vec2[];
  defaultFill: string;
}

interface EscherPresetSpec {
  slots: EscherSlotBase[];
  basisU: Vec2;
  basisV: Vec2;
  placements: UnitCellPlacement[];
  edges: EdgeRecipe[];
}

function buildEscherSpec(preset: EscherPresetId, config: PatternConfig): EscherPresetSpec {
  const S = Math.max(60, config.tileSize);
  const s2 = Math.SQRT2;
  const s3 = Math.sqrt(3);

  const defaultNorm = getDefaultEscherNormVertices(preset);
  const customNorm = config.escherVertices?.[preset];
  const baseNorm =
    customNorm && customNorm.length === defaultNorm.length ? customNorm : defaultNorm;
  const scaledVerts: Vec2[] = baseNorm.map((v) => ({ x: v.x * S, y: v.y * S }));

  switch (preset) {
    case 'escher-sq-t': {
      const [v0, v1, , v3] = scaledVerts;
      return {
        slots: [{ id: 'slot-a', name: 'Tile Escher (TTTT)', vertices: scaledVerts, defaultFill: '#26466d' }],
        basisU: { x: v1.x - v0.x, y: v1.y - v0.y },
        basisV: { x: v3.x - v0.x, y: v3.y - v0.y },
        placements: [{ slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 }],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'T', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'T', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e0', isMaster: false, ruleKind: 'T', colorIndex: 0, mode: 'reverseNegV' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e1', isMaster: false, ruleKind: 'T', colorIndex: 1, mode: 'reverseNegV' },
        ],
      };
    }

    case 'escher-sq-g': {
      const [v0, v1, , v3] = scaledVerts;
      const W = v1.x - v0.x;
      const H = v3.y - v0.y;
      return {
        slots: [{ id: 'slot-a', name: 'Tile Escher (TGTG)', vertices: scaledVerts, defaultFill: '#26466d' }],
        basisU: { x: W, y: 0 },
        basisV: { x: 0, y: 2 * H },
        placements: [
          { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(0, H), matScale(-1, 1)), colorIndex: 1 },
        ],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'G', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'T', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e0', isMaster: false, ruleKind: 'G', colorIndex: 0, mode: 'forwardNegV' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e1', isMaster: false, ruleKind: 'T', colorIndex: 1, mode: 'reverseNegV' },
        ],
      };
    }

    case 'escher-sq-gg': {
      const [v0, v1, , v3] = scaledVerts;
      const W = v1.x - v0.x;
      const H = v3.y - v0.y;
      return {
        slots: [{ id: 'slot-a', name: 'Tile Escher (GGGG)', vertices: scaledVerts, defaultFill: '#26466d' }],
        basisU: { x: 2 * W, y: 0 },
        basisV: { x: 0, y: 2 * H },
        placements: [
          { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(W, 0), matScale(1, -1)), colorIndex: 1 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(0, H), matScale(-1, 1)), colorIndex: 2 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(W, H), matRotate(Math.PI)), colorIndex: 3 },
        ],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'G', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'G', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e0', isMaster: false, ruleKind: 'G', colorIndex: 0, mode: 'forwardNegV' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e1', isMaster: false, ruleKind: 'G', colorIndex: 1, mode: 'forwardNegV' },
        ],
      };
    }

    case 'escher-sq-c': {
      const [v0, v1, v2, v3] = scaledVerts;
      return {
        slots: [{ id: 'slot-a', name: 'Tile Escher (CCCC)', vertices: scaledVerts, defaultFill: '#26466d' }],
        basisU: { x: v2.x - v0.x, y: v2.y - v0.y },
        basisV: { x: v3.x - v1.x, y: v3.y - v1.y },
        placements: [
          { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(v1.x + v2.x, v1.y + v2.y), matRotate(Math.PI)), colorIndex: 1 },
        ],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'C', colorIndex: 0, mode: 'midpoint180' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'C', colorIndex: 1, mode: 'midpoint180' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e2', isMaster: true, ruleKind: 'C', colorIndex: 2, mode: 'midpoint180' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e3', isMaster: true, ruleKind: 'C', colorIndex: 3, mode: 'midpoint180' },
        ],
      };
    }

    case 'escher-sq-c4': {
      const v0 = scaledVerts[0];
      const placements: UnitCellPlacement[] = [0, 1, 2, 3].map((k) => ({
        slotId: 'slot-a',
        transform: matMultiply(
          matTranslate(v0.x, v0.y),
          matMultiply(matRotate((k * Math.PI) / 2), matTranslate(-v0.x, -v0.y))
        ),
        colorIndex: k,
      }));
      return {
        slots: [{ id: 'slot-a', name: 'Catavento (C4C4)', vertices: scaledVerts, defaultFill: '#26466d' }],
        basisU: { x: 2 * S, y: 0 },
        basisV: { x: 0, y: 2 * S },
        placements,
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'R', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'R', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e1', isMaster: false, ruleKind: 'R', colorIndex: 1, mode: 'reverseNegV' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e0', isMaster: false, ruleKind: 'R', colorIndex: 0, mode: 'reverseNegV' },
        ],
      };
    }

    case 'escher-hex-c3': {
      const R = S * 0.6;
      const v0 = scaledVerts[0];
      const placements: UnitCellPlacement[] = [0, 1, 2].map((k) => ({
        slotId: 'slot-a',
        transform: matMultiply(
          matTranslate(v0.x, v0.y),
          matMultiply(matRotate((k * 2 * Math.PI) / 3), matTranslate(-v0.x, -v0.y))
        ),
        colorIndex: k,
      }));
      return {
        slots: [{ id: 'slot-a', name: 'Réptil Hexagonal (C3)', vertices: scaledVerts, defaultFill: '#26466d' }],
        basisU: { x: 1.5 * s3 * R, y: 1.5 * R },
        basisV: { x: 0, y: 3 * R },
        placements,
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'R', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: false, ruleKind: 'R', colorIndex: 1, mode: 'reverseNegV' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e1', isMaster: true, ruleKind: 'R', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e2', isMaster: false, ruleKind: 'R', colorIndex: 2, mode: 'reverseNegV' },
          { slotId: 'slot-a', edgeIndex: 4, masterId: 'e2', isMaster: true, ruleKind: 'R', colorIndex: 2, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 5, masterId: 'e0', isMaster: false, ruleKind: 'R', colorIndex: 0, mode: 'reverseNegV' },
        ],
      };
    }

    case 'escher-hex-t': {
      const [v0, v1, v2] = scaledVerts;
      return {
        slots: [{ id: 'slot-a', name: 'Hexágono (TTT)', vertices: scaledVerts, defaultFill: '#26466d' }],
        basisU: { x: v1.x + v2.x, y: v1.y + v2.y },
        basisV: { x: v2.x - v0.x, y: v2.y - v0.y },
        placements: [{ slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 }],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'T', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'T', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e2', isMaster: true, ruleKind: 'T', colorIndex: 2, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e0', isMaster: false, ruleKind: 'T', colorIndex: 0, mode: 'reverseNegV' },
          { slotId: 'slot-a', edgeIndex: 4, masterId: 'e1', isMaster: false, ruleKind: 'T', colorIndex: 1, mode: 'reverseNegV' },
          { slotId: 'slot-a', edgeIndex: 5, masterId: 'e2', isMaster: false, ruleKind: 'T', colorIndex: 2, mode: 'reverseNegV' },
        ],
      };
    }

    case 'escher-tri-c6': {
      const L = S * 0.9;
      const th = (L * s3) / 2;
      const rawTri: Vec2[] = [
        { x: 0, y: 0 },
        { x: L, y: 0 },
        { x: L / 2, y: th },
      ];
      const { centroid } = centerPolygon(rawTri);
      const placements: UnitCellPlacement[] = [0, 1, 2, 3, 4, 5].map((k) => ({
        slotId: 'slot-a',
        transform: matMultiply(
          matRotate((k * Math.PI) / 3),
          matTranslate(centroid.x, centroid.y)
        ),
        colorIndex: k % 3,
      }));
      return {
        slots: [{ id: 'slot-a', name: 'Triângulo (C6)', vertices: scaledVerts, defaultFill: '#26466d' }],
        basisU: { x: 1.5 * L, y: (L * s3) / 2 },
        basisV: { x: 0, y: L * s3 },
        placements,
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'R', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'C', colorIndex: 1, mode: 'midpoint180' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e0', isMaster: false, ruleKind: 'R', colorIndex: 0, mode: 'reverseNegV' },
        ],
      };
    }

    case 'escher-multi-488': {
      const a = S * 0.5;
      const r8 = (a * (1 + s2)) / 2;
      const Ux = 2 * r8;
      const Vy = 2 * r8;
      const rawSq: Vec2[] = [
        { x: scaledVerts[2].x + Ux, y: scaledVerts[2].y },
        { x: scaledVerts[7].x, y: scaledVerts[7].y + Vy },
        { ...scaledVerts[1] },
        { ...scaledVerts[0] },
      ];
      const sqCentered = centerPolygon(rawSq);
      return {
        slots: [
          { id: 'slot-a', name: 'Octógono Escher', vertices: scaledVerts, defaultFill: '#2b4c7e' },
          { id: 'slot-b', name: 'Quadrado Escher', vertices: sqCentered.centered, defaultFill: '#1f6f78' },
        ],
        basisU: { x: Ux, y: 0 },
        basisV: { x: 0, y: Vy },
        placements: [
          { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(sqCentered.centroid.x, sqCentered.centroid.y), colorIndex: 1 },
        ],
        edges: [
          // Octagon edges (8 edges: 0..7)
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'T', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'T', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e2', isMaster: true, ruleKind: 'T', colorIndex: 2, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e3', isMaster: true, ruleKind: 'T', colorIndex: 3, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 4, masterId: 'e4', isMaster: true, ruleKind: 'T', colorIndex: 4, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 5, masterId: 'e1', isMaster: false, ruleKind: 'T', colorIndex: 1, mode: 'reverseNegV' },
          { slotId: 'slot-a', edgeIndex: 6, masterId: 'e6', isMaster: true, ruleKind: 'T', colorIndex: 5, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 7, masterId: 'e3', isMaster: false, ruleKind: 'T', colorIndex: 3, mode: 'reverseNegV' },
          // Square edges (4 edges: 0..3) driven by Octagon edges 4, 6, 0, 2
          { slotId: 'slot-b', edgeIndex: 0, masterId: 'e4', isMaster: false, ruleKind: 'T', colorIndex: 4, mode: 'reverseNegV' },
          { slotId: 'slot-b', edgeIndex: 1, masterId: 'e6', isMaster: false, ruleKind: 'T', colorIndex: 5, mode: 'reverseNegV' },
          { slotId: 'slot-b', edgeIndex: 2, masterId: 'e0', isMaster: false, ruleKind: 'T', colorIndex: 0, mode: 'reverseNegV' },
          { slotId: 'slot-b', edgeIndex: 3, masterId: 'e2', isMaster: false, ruleKind: 'T', colorIndex: 2, mode: 'reverseNegV' },
        ],
      };
    }
  }
}

/** Returns all master edge definitions for a given preset (used by Reset / Randomize actions). */
export function getEscherMasterEdges(
  preset: EscherPresetId
): Array<{ curveKey: string; edgeId: string; ruleKind: EscherRuleKind }> {
  // Build spec with dummy tileSize to read edge recipes cleanly
  const dummySpec = buildEscherSpec(preset, { tileSize: 160 } as PatternConfig);
  const seen = new Set<string>();
  const masters: Array<{ curveKey: string; edgeId: string; ruleKind: EscherRuleKind }> = [];
  for (const e of dummySpec.edges) {
    if (e.isMaster && !seen.has(e.masterId)) {
      seen.add(e.masterId);
      masters.push({
        curveKey: `${preset}:${e.masterId}`,
        edgeId: e.masterId,
        ruleKind: e.ruleKind,
      });
    }
  }
  return masters;
}

/** Joins consecutive mapped Bezier edges around a closed polygon into a single closed outline. */
function stitchClosedBezierOutline(edgeAnchorsList: BezierAnchor[][]): BezierAnchor[] {
  const k = edgeAnchorsList.length;
  const stitched: BezierAnchor[] = [];
  for (let i = 0; i < k; i++) {
    const prevEdge = edgeAnchorsList[(i - 1 + k) % k];
    const currEdge = edgeAnchorsList[i];
    const cornerPos = currEdge[0].pos;
    const prevEnd = prevEdge[prevEdge.length - 1];

    stitched.push({
      pos: { ...cornerPos },
      inHandle: { ...prevEnd.inHandle },
      outHandle: { ...currEdge[0].outHandle },
      symmetric: false,
    });

    for (let j = 1; j < currEdge.length - 1; j++) {
      const interior = currEdge[j];
      stitched.push({
        pos: { ...interior.pos },
        inHandle: { ...interior.inHandle },
        outHandle: { ...interior.outHandle },
        symmetric: interior.symmetric,
      });
    }
  }
  return stitched;
}

/** Resolves any of the 9 M.C. Escher presets into slots, curved outlines, edge guides, and instances. */
export function resolveEscherTiling(
  config: PatternConfig,
  viewportBounds: Bounds2D,
  maxExtent = 0
): TilingResult {
  const preset = config.escherPreset;
  const spec = buildEscherSpec(preset, config);
  const meta = ESCHER_PRESETS_META.find((m) => m.id === preset)!;

  // Resolve master curves (stored normalized curves or tasteful default S-waves)
  const masterCurves = new Map<string, BezierAnchor[]>();
  let seedIdx = 0;
  for (const edge of spec.edges) {
    if (!edge.isMaster || masterCurves.has(edge.masterId)) continue;
    const curveKey = `${preset}:${edge.masterId}`;
    const stored = config.escherEdgeCurves[curveKey];
    masterCurves.set(
      edge.masterId,
      stored && stored.length >= 2
        ? stored
        : createDefaultEscherCurve(edge.ruleKind, seedIdx)
    );
    seedIdx++;
  }

  const slotBaseMap = new Map(spec.slots.map((s) => [s.id, s]));
  const escherEdgeGuides: EscherEdgeGuide[] = [];
  const escherVertexHandles: EscherVertexHandle[] = [];
  const primarySlotBase = spec.slots[0];
  if (primarySlotBase) {
    primarySlotBase.vertices.forEach((v, idx) => {
      escherVertexHandles.push({
        slotId: primarySlotBase.id,
        vertexIndex: idx,
        posSlot: { ...v },
        movable: isEscherVertexMovable(preset, idx),
      });
    });
  }
  const slots: TileSlot[] = [];

  for (const slotBase of spec.slots) {
    const slotEdges = spec.edges
      .filter((e) => e.slotId === slotBase.id)
      .sort((a, b) => a.edgeIndex - b.edgeIndex);

    const mappedEdgeChains: BezierAnchor[][] = [];

    for (const edge of slotEdges) {
      const A = slotBase.vertices[edge.edgeIndex];
      const B = slotBase.vertices[(edge.edgeIndex + 1) % slotBase.vertices.length];
      const masterNorm = masterCurves.get(edge.masterId)!;

      let normFull: BezierAnchor[];
      if (edge.mode === 'midpoint180') {
        normFull = expandMidpointRotationEdge(masterNorm);
      } else if (edge.mode === 'reverseNegV') {
        normFull = transformReverseNegV(masterNorm);
      } else if (edge.mode === 'forwardNegV') {
        normFull = transformForwardNegV(masterNorm);
      } else {
        normFull = masterNorm;
      }

      const anchorsSlot = mapAnchorsToSlot(A, B, normFull);
      mappedEdgeChains.push(anchorsSlot);

      // For C midpoint edges, expose only the editable half-edge anchors in guides
      const guideAnchorsSlot =
        edge.ruleKind === 'C'
          ? mapAnchorsToSlot(A, B, masterNorm)
          : anchorsSlot;

      escherEdgeGuides.push({
        curveKey: `${preset}:${edge.masterId}`,
        edgeId: edge.masterId,
        slotId: slotBase.id,
        isMaster: edge.isMaster,
        ruleKind: edge.ruleKind,
        color: EDGE_COLORS[edge.colorIndex % EDGE_COLORS.length],
        start: A,
        end: B,
        isHalfEdge: edge.ruleKind === 'C',
        anchorsSlot: guideAnchorsSlot,
      });
    }

    const bezierOutline = stitchClosedBezierOutline(mappedEdgeChains);
    const sampledPolygon = sampleBezierPoints(bezierOutline, true, 18);

    slots.push({
      id: slotBase.id,
      name: slotBase.name,
      polygon: sampledPolygon,
      bezierOutline,
      defaultFill: config.slotColors[slotBase.id] ?? slotBase.defaultFill,
    });
  }

  void slotBaseMap;

  const { minI, maxI, minJ, maxJ } = computeLatticeRange(
    spec.basisU,
    spec.basisV,
    viewportBounds,
    3,
    maxExtent
  );

  const instances: TileInstance[] = [];
  const primaryAssigned = new Set<string>();
  const singleSlot = slots.length === 1;

  for (let i = minI; i <= maxI; i++) {
    for (let j = minJ; j <= maxJ; j++) {
      const tx = i * spec.basisU.x + j * spec.basisV.x;
      const ty = i * spec.basisU.y + j * spec.basisV.y;
      const latticeMat = matTranslate(tx, ty);

      spec.placements.forEach((p, subIndex) => {
        const finalMat = matMultiply(latticeMat, p.transform);
        let isPrimary = false;
        if (i === 0 && j === 0 && !primaryAssigned.has(p.slotId)) {
          isPrimary = true;
          primaryAssigned.add(p.slotId);
        }

        // Balance alternating colors across lattice steps so all requested colors (2..6+) are used
        const colorCount = Math.max(2, Math.round(config.alternatingColorCount ?? 3));
        let colorIndex = p.colorIndex;
        if (singleSlot && spec.placements.length === 1) {
          if (colorCount === 2) {
            colorIndex = (((i + j) % 2) + 2) % 2;
          } else if (colorCount === 4 && preset === 'escher-sq-t') {
            colorIndex = ((((i % 2) + 2) % 2) + ((((j % 2) + 2) % 2) * 2)) % 4;
          } else {
            colorIndex = (((i + 2 * j) % colorCount) + colorCount) % colorCount;
          }
        } else if (preset === 'escher-sq-g' || preset === 'escher-sq-c') {
          colorIndex =
            colorCount === 2
              ? (p.colorIndex + (((i + j) % 2) + 2) % 2) % 2
              : (((p.colorIndex + i * 2 + j * 3) % colorCount) + colorCount) % colorCount;
        } else if (preset === 'escher-hex-c3' || preset === 'escher-tri-c6') {
          colorIndex =
            colorCount <= 3
              ? p.colorIndex % colorCount
              : (((p.colorIndex + i * 3 + j * 2) % colorCount) + colorCount) % colorCount;
        } else if (preset === 'escher-sq-gg' || preset === 'escher-sq-c4') {
          colorIndex =
            colorCount <= 4
              ? p.colorIndex % colorCount
              : (((p.colorIndex + (i + 2 * j) * 2) % colorCount) + colorCount) % colorCount;
        } else if (preset === 'escher-multi-488') {
          if (colorCount <= 3) {
            colorIndex = p.slotId === 'slot-a' ? 0 : 1 + ((((i + j) % 2) + 2) % 2);
          } else if (colorCount === 4) {
            colorIndex =
              p.slotId === 'slot-a'
                ? (((i + j) & 1) === 0 ? 0 : 3)
                : 1 + ((((i + j) % 2) + 2) % 2);
          } else {
            colorIndex =
              p.slotId === 'slot-a'
                ? (((i + 2 * j) % colorCount) + colorCount) % colorCount
                : (((1 + subIndex + i * 2 + j) % colorCount) + colorCount) % colorCount;
          }
        }

        instances.push({
          slotId: p.slotId,
          transform: finalMat,
          isPrimary,
          colorIndex,
          cellCoords: { i, j, subIndex },
        });
      });
    }
  }

  return {
    slots,
    instances,
    guides: [],
    isPeriodic: true,
    basisU: spec.basisU,
    basisV: spec.basisV,
    unitCellPlacements: spec.placements,
    escherEdgeGuides,
    escherVertexHandles,
    description: `Escher ${meta.code} — ${meta.label}`,
  };
}
