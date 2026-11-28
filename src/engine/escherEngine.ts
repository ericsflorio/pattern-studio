import type {
  BezierAnchor,
  Bounds2D,
  EscherEdgeGuide,
  EscherPresetId,
  EscherRuleKind,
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
      { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false },
      { pos: { x: 1, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false },
    ];
  }

  const firstHalf = halfAnchors.map((a) => ({
    pos: { ...a.pos },
    inHandle: { ...a.inHandle },
    outHandle: { ...a.outHandle },
    symmetric: a.symmetric,
  }));

  const midIdx = firstHalf.length - 1;
  // Lock midpoint at (0.5, 0) and ensure smooth 180° tangent continuity across midpoint
  firstHalf[midIdx].pos = { x: 0.5, y: 0 };
  const midIn = firstHalf[midIdx].inHandle;
  firstHalf[midIdx].outHandle = { x: -midIn.x, y: -midIn.y };
  firstHalf[midIdx].symmetric = true;

  const secondHalf: BezierAnchor[] = [];
  for (let i = midIdx - 1; i >= 0; i--) {
    const a = firstHalf[i];
    secondHalf.push({
      pos: { x: 1 - a.pos.x, y: -a.pos.y },
      inHandle: { x: -a.outHandle.x, y: -a.outHandle.y },
      outHandle: { x: -a.inHandle.x, y: -a.inHandle.y },
      symmetric: a.symmetric,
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
    { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false },
    { pos: { x: endU, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false },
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
      { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.08, y: amp * 0.6 }, symmetric: false },
      { pos: { x: 0.25, y: amp }, inHandle: { x: -0.09, y: 0 }, outHandle: { x: 0.09, y: 0 }, symmetric: true },
      { pos: { x: 0.5, y: 0 }, inHandle: { x: -0.08, y: amp * 0.55 }, outHandle: { x: 0, y: 0 }, symmetric: false },
    ];
  }

  const amp = 0.14 * sign;
  return [
    { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.14, y: amp * 1.1 }, symmetric: false },
    { pos: { x: 0.52, y: amp * 0.7 }, inHandle: { x: -0.16, y: -amp * 0.8 }, outHandle: { x: 0.16, y: amp * 0.8 }, symmetric: true },
    { pos: { x: 1, y: 0 }, inHandle: { x: -0.14, y: -amp * 0.9 }, outHandle: { x: 0, y: 0 }, symmetric: false },
  ];
}

export function createRandomEscherCurve(ruleKind: EscherRuleKind): BezierAnchor[] {
  const r = (min: number, max: number) => min + Math.random() * (max - min);
  if (ruleKind === 'C') {
    const v1 = r(-0.19, 0.19);
    return [
      { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.09, y: r(-0.12, 0.12) }, symmetric: false },
      { pos: { x: r(0.18, 0.34), y: v1 }, inHandle: { x: -0.08, y: r(-0.07, 0.07) }, outHandle: { x: 0.08, y: -r(-0.07, 0.07) }, symmetric: true },
      { pos: { x: 0.5, y: 0 }, inHandle: { x: -0.09, y: r(-0.14, 0.14) }, outHandle: { x: 0, y: 0 }, symmetric: false },
    ];
  }

  const v1 = r(-0.2, 0.2);
  const v2 = -v1 * r(0.4, 1.0);
  return [
    { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.12, y: r(-0.12, 0.12) }, symmetric: false },
    { pos: { x: r(0.24, 0.4), y: v1 }, inHandle: { x: -0.1, y: 0 }, outHandle: { x: 0.1, y: 0 }, symmetric: true },
    { pos: { x: r(0.6, 0.78), y: v2 }, inHandle: { x: -0.1, y: 0 }, outHandle: { x: 0.1, y: 0 }, symmetric: true },
    { pos: { x: 1, y: 0 }, inHandle: { x: -0.12, y: r(-0.12, 0.12) }, outHandle: { x: 0, y: 0 }, symmetric: false },
  ];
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
  const h = S / 2;
  const s2 = Math.SQRT2;
  const s3 = Math.sqrt(3);

  const sqVerts: Vec2[] = [
    { x: -h, y: -h },
    { x: h, y: -h },
    { x: h, y: h },
    { x: -h, y: h },
  ];

  switch (preset) {
    case 'escher-sq-t':
      return {
        slots: [{ id: 'slot-a', name: 'Tile Escher (TTTT)', vertices: sqVerts, defaultFill: '#26466d' }],
        basisU: { x: S, y: 0 },
        basisV: { x: 0, y: S },
        placements: [{ slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 }],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'T', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'T', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e0', isMaster: false, ruleKind: 'T', colorIndex: 0, mode: 'reverseNegV' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e1', isMaster: false, ruleKind: 'T', colorIndex: 1, mode: 'reverseNegV' },
        ],
      };

    case 'escher-sq-g':
      return {
        slots: [{ id: 'slot-a', name: 'Tile Escher (TGTG)', vertices: sqVerts, defaultFill: '#26466d' }],
        basisU: { x: S, y: 0 },
        basisV: { x: 0, y: 2 * S },
        placements: [
          { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(0, S), matScale(-1, 1)), colorIndex: 1 },
        ],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'G', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'T', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e0', isMaster: false, ruleKind: 'G', colorIndex: 0, mode: 'forwardNegV' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e1', isMaster: false, ruleKind: 'T', colorIndex: 1, mode: 'reverseNegV' },
        ],
      };

    case 'escher-sq-gg':
      return {
        slots: [{ id: 'slot-a', name: 'Tile Escher (GGGG)', vertices: sqVerts, defaultFill: '#26466d' }],
        basisU: { x: 2 * S, y: 0 },
        basisV: { x: 0, y: 2 * S },
        placements: [
          { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(S, 0), matScale(1, -1)), colorIndex: 1 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(0, S), matScale(-1, 1)), colorIndex: 2 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(S, S), matRotate(Math.PI)), colorIndex: 3 },
        ],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'G', colorIndex: 0, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'G', colorIndex: 1, mode: 'identity' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e0', isMaster: false, ruleKind: 'G', colorIndex: 0, mode: 'forwardNegV' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e1', isMaster: false, ruleKind: 'G', colorIndex: 1, mode: 'forwardNegV' },
        ],
      };

    case 'escher-sq-c':
      return {
        slots: [{ id: 'slot-a', name: 'Tile Escher (CCCC)', vertices: sqVerts, defaultFill: '#26466d' }],
        basisU: { x: S, y: S },
        basisV: { x: S, y: -S },
        placements: [
          { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
          { slotId: 'slot-a', transform: matMultiply(matTranslate(S, 0), matRotate(Math.PI)), colorIndex: 1 },
        ],
        edges: [
          { slotId: 'slot-a', edgeIndex: 0, masterId: 'e0', isMaster: true, ruleKind: 'C', colorIndex: 0, mode: 'midpoint180' },
          { slotId: 'slot-a', edgeIndex: 1, masterId: 'e1', isMaster: true, ruleKind: 'C', colorIndex: 1, mode: 'midpoint180' },
          { slotId: 'slot-a', edgeIndex: 2, masterId: 'e2', isMaster: true, ruleKind: 'C', colorIndex: 2, mode: 'midpoint180' },
          { slotId: 'slot-a', edgeIndex: 3, masterId: 'e3', isMaster: true, ruleKind: 'C', colorIndex: 3, mode: 'midpoint180' },
        ],
      };

    case 'escher-sq-c4': {
      const v0 = sqVerts[0];
      const placements: UnitCellPlacement[] = [0, 1, 2, 3].map((k) => ({
        slotId: 'slot-a',
        transform: matMultiply(
          matTranslate(v0.x, v0.y),
          matMultiply(matRotate((k * Math.PI) / 2), matTranslate(-v0.x, -v0.y))
        ),
        colorIndex: k,
      }));
      return {
        slots: [{ id: 'slot-a', name: 'Catavento (C4C4)', vertices: sqVerts, defaultFill: '#26466d' }],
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
      const hexVerts = regularPolygon(6, R, -Math.PI / 2);
      const v0 = hexVerts[0];
      const placements: UnitCellPlacement[] = [0, 1, 2].map((k) => ({
        slotId: 'slot-a',
        transform: matMultiply(
          matTranslate(v0.x, v0.y),
          matMultiply(matRotate((k * 2 * Math.PI) / 3), matTranslate(-v0.x, -v0.y))
        ),
        colorIndex: k,
      }));
      return {
        slots: [{ id: 'slot-a', name: 'Réptil Hexagonal (C3)', vertices: hexVerts, defaultFill: '#26466d' }],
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
      const R = S * 0.6;
      const hexVerts = regularPolygon(6, R, -Math.PI / 2);
      return {
        slots: [{ id: 'slot-a', name: 'Hexágono (TTT)', vertices: hexVerts, defaultFill: '#26466d' }],
        basisU: { x: s3 * R, y: 0 },
        basisV: { x: (s3 * R) / 2, y: 1.5 * R },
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
      const { centered, centroid } = centerPolygon(rawTri);
      const placements: UnitCellPlacement[] = [0, 1, 2, 3, 4, 5].map((k) => ({
        slotId: 'slot-a',
        transform: matMultiply(
          matRotate((k * Math.PI) / 3),
          matTranslate(centroid.x, centroid.y)
        ),
        colorIndex: k % 3,
      }));
      return {
        slots: [{ id: 'slot-a', name: 'Triângulo (C6)', vertices: centered, defaultFill: '#26466d' }],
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
      const octVerts = regularPolygon(8, a, Math.PI / 8);
      const sq488Verts = regularPolygon(4, a, 0);
      return {
        slots: [
          { id: 'slot-a', name: 'Octógono Escher', vertices: octVerts, defaultFill: '#2b4c7e' },
          { id: 'slot-b', name: 'Quadrado Escher', vertices: sq488Verts, defaultFill: '#1f6f78' },
        ],
        basisU: { x: 2 * r8, y: 0 },
        basisV: { x: 0, y: 2 * r8 },
        placements: [
          { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(r8, r8), colorIndex: 1 },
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
  viewportBounds: Bounds2D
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
    2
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

        // Balance alternating colors across lattice steps when unit cell has 1 or 2 tiles
        let colorIndex = p.colorIndex;
        if (singleSlot && spec.placements.length === 1) {
          colorIndex = (((i + j) % 2) + 2) % 2;
          if (config.alternatingColorCount === 3) {
            colorIndex = (((i + 2 * j) % 3) + 3) % 3;
          } else if (config.alternatingColorCount === 4) {
            colorIndex = ((((i % 2) + 2) % 2) + ((((j % 2) + 2) % 2) * 2)) % 4;
          }
        } else if (preset === 'escher-sq-g' || preset === 'escher-sq-c') {
          colorIndex = (p.colorIndex + (((i + j) % 2) + 2) % 2) % 2;
        } else if (preset === 'escher-multi-488') {
          colorIndex =
            p.slotId === 'slot-a'
              ? 0
              : 1 + ((((i + j) % 2) + 2) % 2);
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
    description: `Escher ${meta.code} — ${meta.label}`,
  };
}
