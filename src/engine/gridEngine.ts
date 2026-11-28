import type {
  BaseGridType,
  Bounds2D,
  Mat2D,
  PatternConfig,
  SymmetryGuide,
  TileInstance,
  TileMatrixConfig,
  TileSlot,
  TilingResult,
  UnitCellPlacement,
  Vec2,
} from '../types/pattern.ts';
import {
  applyMat,
  centerPolygon,
  computeLatticeRange,
  matIdentity,
  matMultiply,
  matRotate,
  matScale,
  matTranslate,
  regularPolygon,
} from './math2d.ts';

export interface BaseGridDefinition {
  slot: TileSlot;
  basisU: Vec2;
  basisV: Vec2;
  placements: UnitCellPlacement[];
  stepAngleRad: number;
}

export const BASE_GRID_META: Record<
  BaseGridType,
  { label: string; description: string }
> = {
  square: { label: 'Quadrado', description: 'Grade ortogonal 90° clássica' },
  rectangle: { label: 'Retangular', description: 'Grade ortogonal com proporção livre' },
  'brick-h': { label: 'Tijolo Horizontal', description: 'Linhas deslocadas (Half-Drop H)' },
  'brick-v': { label: 'Tijolo Vertical', description: 'Colunas deslocadas (Half-Drop V)' },
  rhombic: { label: 'Losangular', description: 'Malha diamante com ângulo ajustável' },
  parallelogram: { label: 'Paralelogramo', description: 'Eixos livres com inclinação ajustável' },
  'hex-pointy': { label: 'Hexagonal (Pontudo)', description: 'Colmeia com vértice para cima' },
  'hex-flat': { label: 'Hexagonal (Plano)', description: 'Colmeia com aresta plana para cima' },
  triangular: { label: 'Triangular', description: 'Malha isométrica 60° alternada' },
};

/** Computes the lattice vectors, canonical centered polygon, and unit-cell placements for any BaseGridType. */
export function buildBaseGridDefinition(config: PatternConfig): BaseGridDefinition {
  const S = Math.max(40, config.tileSize);
  const aspect = Math.max(0.35, Math.min(2.5, config.aspectRatio));
  const offset = config.brickOffset;
  const angleRad = (Math.max(25, Math.min(155, config.shearAngleDeg)) * Math.PI) / 180;
  const s3 = Math.sqrt(3);

  let rawPolygon: Vec2[];
  let basisU: Vec2;
  let basisV: Vec2;
  let placements: UnitCellPlacement[] = [];
  let stepAngleRad = Math.PI / 2;

  switch (config.gridType) {
    case 'square': {
      const h = S / 2;
      rawPolygon = [
        { x: -h, y: -h },
        { x: h, y: -h },
        { x: h, y: h },
        { x: -h, y: h },
      ];
      basisU = { x: S, y: 0 };
      basisV = { x: 0, y: S };
      break;
    }

    case 'rectangle': {
      const hw = S / 2;
      const hh = (S * aspect) / 2;
      rawPolygon = [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
      basisU = { x: S, y: 0 };
      basisV = { x: 0, y: S * aspect };
      break;
    }

    case 'brick-h': {
      const W = S;
      const H = S * aspect;
      const hw = W / 2;
      const hh = H / 2;
      rawPolygon = [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
      basisU = { x: W, y: 0 };
      basisV = { x: W * offset, y: H };
      break;
    }

    case 'brick-v': {
      const W = S;
      const H = S * aspect;
      const hw = W / 2;
      const hh = H / 2;
      rawPolygon = [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
      basisU = { x: W, y: H * offset };
      basisV = { x: 0, y: H };
      break;
    }

    case 'rhombic': {
      const halfAngle = angleRad / 2;
      basisU = { x: S * Math.cos(halfAngle), y: -S * Math.sin(halfAngle) };
      basisV = { x: S * Math.cos(halfAngle), y: S * Math.sin(halfAngle) };
      rawPolygon = [
        { x: (-basisU.x - basisV.x) / 2, y: (-basisU.y - basisV.y) / 2 },
        { x: (basisU.x - basisV.x) / 2, y: (basisU.y - basisV.y) / 2 },
        { x: (basisU.x + basisV.x) / 2, y: (basisU.y + basisV.y) / 2 },
        { x: (-basisU.x + basisV.x) / 2, y: (-basisU.y + basisV.y) / 2 },
      ];
      break;
    }

    case 'parallelogram': {
      const W = S;
      const H = S * aspect;
      basisU = { x: W, y: 0 };
      basisV = { x: H * Math.cos(angleRad), y: H * Math.sin(angleRad) };
      rawPolygon = [
        { x: (-basisU.x - basisV.x) / 2, y: (-basisU.y - basisV.y) / 2 },
        { x: (basisU.x - basisV.x) / 2, y: (basisU.y - basisV.y) / 2 },
        { x: (basisU.x + basisV.x) / 2, y: (basisU.y + basisV.y) / 2 },
        { x: (-basisU.x + basisV.x) / 2, y: (-basisU.y + basisV.y) / 2 },
      ];
      break;
    }

    case 'hex-pointy': {
      const R = S * 0.6;
      const edge = R;
      rawPolygon = regularPolygon(6, edge, -Math.PI / 2);
      basisU = { x: s3 * R, y: 0 };
      basisV = { x: (s3 * R) / 2, y: 1.5 * R };
      stepAngleRad = Math.PI / 3;
      break;
    }

    case 'hex-flat': {
      const R = S * 0.6;
      const edge = R;
      rawPolygon = regularPolygon(6, edge, 0);
      basisU = { x: 1.5 * R, y: (s3 * R) / 2 };
      basisV = { x: 0, y: s3 * R };
      stepAngleRad = Math.PI / 3;
      break;
    }

    case 'triangular': {
      const L = S;
      const h = (L * s3) / 2;
      // Canonical equilateral triangle centered at its own centroid (0, 0)
      rawPolygon = [
        { x: 0, y: (-2 * h) / 3 },
        { x: L / 2, y: h / 3 },
        { x: -L / 2, y: h / 3 },
      ];
      basisU = { x: L, y: 0 };
      basisV = { x: L / 2, y: h };
      stepAngleRad = (2 * Math.PI) / 3;
      placements = [
        { slotId: 'slot-a', transform: matIdentity(), colorIndex: 0 },
        {
          slotId: 'slot-a',
          transform: matMultiply(matTranslate(L / 2, -h / 3), matRotate(Math.PI)),
          colorIndex: 1,
        },
      ];
      break;
    }
  }

  const { centered, centroid } = centerPolygon(rawPolygon);
  if (placements.length === 0) {
    placements = [
      {
        slotId: 'slot-a',
        transform: matTranslate(centroid.x, centroid.y),
        colorIndex: 0,
      },
    ];
  }

  const slot: TileSlot = {
    id: 'slot-a',
    name: BASE_GRID_META[config.gridType].label,
    polygon: centered,
    defaultFill: config.slotColors['slot-a'] ?? '#263449',
  };

  return {
    slot,
    basisU,
    basisV,
    placements,
    stepAngleRad,
  };
}

/** Applies the optional 2x2 / 3x3 Tile Matrix rotation and reflection around each tile's center. */
function applyMatrixOverride(
  baseTransform: Mat2D,
  i: number,
  j: number,
  matrix: TileMatrixConfig,
  stepAngleRad: number
): Mat2D {
  if (!matrix.enabled) return baseTransform;
  const n = matrix.size;
  const mx = ((i % n) + n) % n;
  const my = ((j % n) + n) % n;
  const cell = matrix.cells[my * n + mx];
  if (!cell) return baseTransform;

  const rot = matRotate(cell.rotationSteps * stepAngleRad);
  const flip = matScale(cell.flipX ? -1 : 1, cell.flipY ? -1 : 1);
  // Apply flip then rotation in the tile's own local center, then place via baseTransform
  return matMultiply(baseTransform, matMultiply(rot, flip));
}

/** Resolves a Base Grid (with optional Tile Matrix) into visible TileInstances and guides. */
export function resolveBaseGrid(
  config: PatternConfig,
  viewportBounds: Bounds2D
): TilingResult {
  const def = buildBaseGridDefinition(config);
  const { minI, maxI, minJ, maxJ } = computeLatticeRange(
    def.basisU,
    def.basisV,
    viewportBounds,
    2
  );

  const instances: TileInstance[] = [];
  for (let i = minI; i <= maxI; i++) {
    for (let j = minJ; j <= maxJ; j++) {
      const tx = i * def.basisU.x + j * def.basisV.x;
      const ty = i * def.basisU.y + j * def.basisV.y;
      const latticeMat = matTranslate(tx, ty);

      def.placements.forEach((p, subIndex) => {
        const worldMat = matMultiply(latticeMat, p.transform);
        const finalMat = applyMatrixOverride(
          worldMat,
          i,
          j,
          config.tileMatrix,
          def.stepAngleRad
        );

        const isPrimary = i === 0 && j === 0 && subIndex === 0;
        // Checkerboard-friendly alternating index (handles triangular parity too)
        const parity =
          def.placements.length > 1
            ? (((i + j) % 2 + 2) % 2) * 2 + subIndex
            : (((i % 2) + 2) % 2) + (((j % 2) + 2) % 2) * 2;

        instances.push({
          slotId: p.slotId,
          transform: finalMat,
          isPrimary,
          colorIndex: parity % 4,
          cellCoords: { i, j, subIndex },
        });
      });
    }
  }

  // Subtle basis vector guide around primary tile when guides are visible
  const guides: SymmetryGuide[] = [];
  if (config.gridType === 'triangular') {
    const c = applyMat(def.placements[0].transform, { x: 0, y: 0 });
    guides.push({ type: 'rotation', center: c, order: 3 });
  }

  return {
    slots: [def.slot],
    instances,
    guides,
    isPeriodic: true,
    basisU: def.basisU,
    basisV: def.basisV,
    unitCellPlacements: def.placements,
    description: config.tileMatrix.enabled
      ? `${def.slot.name} • Matriz ${config.tileMatrix.size}x${config.tileMatrix.size}`
      : `${def.slot.name} • 1 Slot`,
  };
}
