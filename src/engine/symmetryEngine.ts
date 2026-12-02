import type {
  Bounds2D,
  Mat2D,
  PatternConfig,
  SymmetryGuide,
  TileInstance,
  TileSlot,
  TilingResult,
  Vec2,
} from '../types/pattern.ts';
import {
  centerPolygon,
  computeLatticeRange,
  matIdentity,
  matMultiply,
  matReflect,
  matRotate,
  matScale,
  matTranslate,
  regularPolygon,
} from './math2d.ts';

export interface WallpaperGroupMeta {
  id: WallpaperGroupIdAlias;
  code: string;
  label: string;
  family: 'Oblíquo / Retangular' | 'Rômbico' | 'Quadrado (4-Fold)' | 'Hexagonal / Triangular (3/6-Fold)';
  description: string;
}

type WallpaperGroupIdAlias = PatternConfig['wallpaperGroup'];

export const WALLPAPER_GROUPS_META: WallpaperGroupMeta[] = [
  { id: 'p1', code: 'p1', label: 'Translação Pura', family: 'Oblíquo / Retangular', description: 'Apenas repetição simples sem rotação ou espelho' },
  { id: 'p2', code: 'p2', label: 'Rotação 180°', family: 'Oblíquo / Retangular', description: 'Centros de rotação de 180° (2x)' },
  { id: 'pm', code: 'pm', label: 'Espelho Paralelo', family: 'Oblíquo / Retangular', description: 'Reflexão simples ao longo de um eixo' },
  { id: 'pg', code: 'pg', label: 'Deslizamento (Glide)', family: 'Oblíquo / Retangular', description: 'Espelho + deslocamento (passo alternado)' },
  { id: 'pmm', code: 'pmm', label: 'Espelho Duplo', family: 'Oblíquo / Retangular', description: 'Espelhos horizontal e vertical (4 quadrantes)' },
  { id: 'pmg', code: 'pmg', label: 'Espelho + Glide', family: 'Oblíquo / Retangular', description: 'Espelhos em um eixo, glides e 180° no outro' },
  { id: 'pgg', code: 'pgg', label: 'Glide Duplo', family: 'Oblíquo / Retangular', description: 'Dois eixos de glide perpendiculares + 180°' },
  { id: 'cm', code: 'cm', label: 'Losango Espelhado', family: 'Rômbico', description: 'Espelho + glides diagonais intercalados' },
  { id: 'cmm', code: 'cmm', label: 'Losango Duplo Espelho', family: 'Rômbico', description: 'Espelhos perpendiculares em malha diamante' },
  { id: 'p4', code: 'p4', label: 'Catavento (90°)', family: 'Quadrado (4-Fold)', description: 'Rotação de 90° em 4 direções sem espelho' },
  { id: 'p4m', code: 'p4m', label: 'Caleidoscópio 4x', family: 'Quadrado (4-Fold)', description: 'Rotações de 90° + espelhos ortogonais e diagonais' },
  { id: 'p4g', code: 'p4g', label: '4x com Espelhos Cruzados', family: 'Quadrado (4-Fold)', description: 'Centros de 90° cercados por espelhos diagonais' },
  { id: 'p3', code: 'p3', label: 'Triskelion (120°)', family: 'Hexagonal / Triangular (3/6-Fold)', description: 'Rotação de 120° em 3 direções sem espelho' },
  { id: 'p3m1', code: 'p3m1', label: 'Caleidoscópio 3x (Arestas)', family: 'Hexagonal / Triangular (3/6-Fold)', description: 'Espelhos nos lados dos triângulos equiláteros' },
  { id: 'p31m', code: 'p31m', label: 'Caleidoscópio 3x (Centros)', family: 'Hexagonal / Triangular (3/6-Fold)', description: 'Espelhos pelos centros com rotações puras entre eles' },
  { id: 'p6', code: 'p6', label: 'Estrela Giratória (60°)', family: 'Hexagonal / Triangular (3/6-Fold)', description: 'Rotação de 60° em 6 direções sem espelho' },
  { id: 'p6m', code: 'p6m', label: 'Caleidoscópio 6x', family: 'Hexagonal / Triangular (3/6-Fold)', description: 'Simetria máxima hexagonal (6 rotações + 6 espelhos)' },
];

interface WallpaperSpec {
  basisU: Vec2;
  basisV: Vec2;
  rawPolygon: Vec2[];
  symTransforms: Mat2D[];
  guides: SymmetryGuide[];
}

function buildWallpaperSpec(config: PatternConfig): WallpaperSpec {
  const S = Math.max(40, config.tileSize);
  const aspect = Math.max(0.4, Math.min(2.2, config.aspectRatio));
  const W = S;
  const H = S * aspect;
  const hw = W / 2;
  const hh = H / 2;
  const s3 = Math.sqrt(3);

  const rectPoly: Vec2[] = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];

  const sqH = S / 2;
  const squarePoly: Vec2[] = [
    { x: -sqH, y: -sqH },
    { x: sqH, y: -sqH },
    { x: sqH, y: sqH },
    { x: -sqH, y: sqH },
  ];

  const flipX = matScale(-1, 1);
  const flipY = matScale(1, -1);
  const r90 = matRotate(Math.PI / 2);
  const r180 = matRotate(Math.PI);
  const r270 = matRotate((3 * Math.PI) / 2);

  switch (config.wallpaperGroup) {
    case 'p1':
      return {
        basisU: { x: W, y: 0 },
        basisV: { x: 0, y: H },
        rawPolygon: rectPoly,
        symTransforms: [matIdentity()],
        guides: [],
      };

    case 'p2':
      return {
        basisU: { x: W, y: 0 },
        basisV: { x: 0, y: H },
        rawPolygon: rectPoly,
        symTransforms: [matIdentity(), r180],
        guides: [
          { type: 'rotation', center: { x: 0, y: 0 }, order: 2 },
          { type: 'rotation', center: { x: hw, y: 0 }, order: 2 },
          { type: 'rotation', center: { x: 0, y: hh }, order: 2 },
          { type: 'rotation', center: { x: hw, y: hh }, order: 2 },
        ],
      };

    case 'pm':
      return {
        basisU: { x: W, y: 0 },
        basisV: { x: 0, y: H },
        rawPolygon: rectPoly,
        symTransforms: [matIdentity(), flipX],
        guides: [
          { type: 'mirror', from: { x: 0, y: -hh }, to: { x: 0, y: hh } },
          { type: 'mirror', from: { x: hw, y: -hh }, to: { x: hw, y: hh } },
        ],
      };

    case 'pg':
      return {
        basisU: { x: W, y: 0 },
        basisV: { x: 0, y: H },
        rawPolygon: rectPoly,
        symTransforms: [matIdentity(), matMultiply(matTranslate(0, hh), flipX)],
        guides: [
          { type: 'glide', from: { x: 0, y: -hh }, to: { x: 0, y: hh } },
          { type: 'glide', from: { x: hw, y: -hh }, to: { x: hw, y: hh } },
        ],
      };

    case 'pmm':
      return {
        basisU: { x: W, y: 0 },
        basisV: { x: 0, y: H },
        rawPolygon: rectPoly,
        symTransforms: [matIdentity(), flipX, flipY, r180],
        guides: [
          { type: 'mirror', from: { x: 0, y: -hh }, to: { x: 0, y: hh } },
          { type: 'mirror', from: { x: -hw, y: 0 }, to: { x: hw, y: 0 } },
          { type: 'rotation', center: { x: 0, y: 0 }, order: 2 },
        ],
      };

    case 'pmg':
      return {
        basisU: { x: W, y: 0 },
        basisV: { x: 0, y: H },
        rawPolygon: rectPoly,
        symTransforms: [
          matIdentity(),
          flipX,
          matMultiply(matTranslate(hw, 0), flipY),
          matMultiply(matTranslate(hw, 0), r180),
        ],
        guides: [
          { type: 'mirror', from: { x: 0, y: -hh }, to: { x: 0, y: hh } },
          { type: 'glide', from: { x: -hw, y: 0 }, to: { x: hw, y: 0 } },
          { type: 'rotation', center: { x: hw / 2, y: 0 }, order: 2 },
        ],
      };

    case 'pgg':
      return {
        basisU: { x: W, y: 0 },
        basisV: { x: 0, y: H },
        rawPolygon: rectPoly,
        symTransforms: [
          matIdentity(),
          r180,
          matMultiply(matTranslate(hw, hh), flipX),
          matMultiply(matTranslate(hw, hh), flipY),
        ],
        guides: [
          { type: 'glide', from: { x: hw / 2, y: -hh }, to: { x: hw / 2, y: hh } },
          { type: 'glide', from: { x: -hw, y: hh / 2 }, to: { x: hw, y: hh / 2 } },
          { type: 'rotation', center: { x: 0, y: 0 }, order: 2 },
        ],
      };

    case 'cm': {
      const u = { x: hw, y: hh };
      const v = { x: hw, y: -hh };
      return {
        basisU: u,
        basisV: v,
        rawPolygon: [
          { x: (-u.x - v.x) / 2, y: (-u.y - v.y) / 2 },
          { x: (u.x - v.x) / 2, y: (u.y - v.y) / 2 },
          { x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 },
          { x: (-u.x + v.x) / 2, y: (-u.y + v.y) / 2 },
        ],
        symTransforms: [matIdentity(), flipX],
        guides: [
          { type: 'mirror', from: { x: 0, y: -hh }, to: { x: 0, y: hh } },
          { type: 'glide', from: { x: hw / 2, y: -hh }, to: { x: hw / 2, y: hh } },
        ],
      };
    }

    case 'cmm': {
      const u = { x: hw, y: hh };
      const v = { x: hw, y: -hh };
      return {
        basisU: u,
        basisV: v,
        rawPolygon: [
          { x: (-u.x - v.x) / 2, y: (-u.y - v.y) / 2 },
          { x: (u.x - v.x) / 2, y: (u.y - v.y) / 2 },
          { x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 },
          { x: (-u.x + v.x) / 2, y: (-u.y + v.y) / 2 },
        ],
        symTransforms: [matIdentity(), flipX, flipY, r180],
        guides: [
          { type: 'mirror', from: { x: 0, y: -hh }, to: { x: 0, y: hh } },
          { type: 'mirror', from: { x: -hw, y: 0 }, to: { x: hw, y: 0 } },
          { type: 'rotation', center: { x: 0, y: 0 }, order: 2 },
          { type: 'rotation', center: { x: hw / 2, y: hh / 2 }, order: 2 },
        ],
      };
    }

    case 'p4':
      return {
        basisU: { x: S, y: 0 },
        basisV: { x: 0, y: S },
        rawPolygon: squarePoly,
        symTransforms: [matIdentity(), r90, r180, r270],
        guides: [
          { type: 'rotation', center: { x: 0, y: 0 }, order: 4 },
          { type: 'rotation', center: { x: sqH, y: sqH }, order: 4 },
          { type: 'rotation', center: { x: sqH, y: 0 }, order: 2 },
          { type: 'rotation', center: { x: 0, y: sqH }, order: 2 },
        ],
      };

    case 'p4m':
      return {
        basisU: { x: S, y: 0 },
        basisV: { x: 0, y: S },
        rawPolygon: squarePoly,
        symTransforms: [
          matIdentity(),
          r90,
          r180,
          r270,
          matReflect(0),
          matReflect(Math.PI / 4),
          matReflect(Math.PI / 2),
          matReflect((3 * Math.PI) / 4),
        ],
        guides: [
          { type: 'mirror', from: { x: -sqH, y: 0 }, to: { x: sqH, y: 0 } },
          { type: 'mirror', from: { x: 0, y: -sqH }, to: { x: 0, y: sqH } },
          { type: 'mirror', from: { x: -sqH, y: -sqH }, to: { x: sqH, y: sqH } },
          { type: 'mirror', from: { x: -sqH, y: sqH }, to: { x: sqH, y: -sqH } },
          { type: 'rotation', center: { x: 0, y: 0 }, order: 4 },
          { type: 'rotation', center: { x: sqH, y: sqH }, order: 4 },
        ],
      };

    case 'p4g': {
      // 4-fold rotation at (0,0), diagonal mirrors at ±x ± y = S/2
      const flipDiag = matReflect(Math.PI / 4);
      const flipAnti = matReflect(-Math.PI / 4);
      return {
        basisU: { x: S, y: 0 },
        basisV: { x: 0, y: S },
        rawPolygon: squarePoly,
        symTransforms: [
          matIdentity(),
          r90,
          r180,
          r270,
          matMultiply(matTranslate(sqH, sqH), flipAnti),
          matMultiply(matTranslate(sqH, -sqH), flipDiag),
          matMultiply(matTranslate(-sqH, -sqH), flipAnti),
          matMultiply(matTranslate(-sqH, sqH), flipDiag),
        ],
        guides: [
          { type: 'mirror', from: { x: 0, y: sqH }, to: { x: sqH, y: 0 } },
          { type: 'mirror', from: { x: sqH, y: 0 }, to: { x: 0, y: -sqH } },
          { type: 'mirror', from: { x: 0, y: -sqH }, to: { x: -sqH, y: 0 } },
          { type: 'mirror', from: { x: -sqH, y: 0 }, to: { x: 0, y: sqH } },
          { type: 'rotation', center: { x: 0, y: 0 }, order: 4 },
          { type: 'rotation', center: { x: sqH, y: 0 }, order: 2 },
          { type: 'rotation', center: { x: 0, y: sqH }, order: 2 },
        ],
      };
    }

    case 'p3': {
      const R = S * 0.6;
      const hexPoly = regularPolygon(6, R, -Math.PI / 2);
      const basisU = { x: s3 * R, y: 0 };
      const basisV = { x: (s3 * R) / 2, y: 1.5 * R };
      return {
        basisU,
        basisV,
        rawPolygon: hexPoly,
        symTransforms: [
          matIdentity(),
          matRotate((2 * Math.PI) / 3),
          matRotate((4 * Math.PI) / 3),
        ],
        guides: [
          { type: 'rotation', center: { x: 0, y: 0 }, order: 3 },
          { type: 'rotation', center: { x: (s3 * R) / 2, y: R / 2 }, order: 3 },
          { type: 'rotation', center: { x: 0, y: R }, order: 3 },
        ],
      };
    }

    case 'p3m1': {
      const R = S * 0.6;
      const hexPoly = regularPolygon(6, R, -Math.PI / 2);
      const basisU = { x: s3 * R, y: 0 };
      const basisV = { x: (s3 * R) / 2, y: 1.5 * R };
      const angles = [Math.PI / 6, Math.PI / 2, (5 * Math.PI) / 6];
      return {
        basisU,
        basisV,
        rawPolygon: hexPoly,
        symTransforms: [
          matIdentity(),
          matRotate((2 * Math.PI) / 3),
          matRotate((4 * Math.PI) / 3),
          ...angles.map((a) => matReflect(a)),
        ],
        guides: [
          ...angles.map((a) => ({
            type: 'mirror' as const,
            from: { x: -R * Math.cos(a), y: -R * Math.sin(a) },
            to: { x: R * Math.cos(a), y: R * Math.sin(a) },
          })),
          { type: 'rotation', center: { x: 0, y: 0 }, order: 3 },
        ],
      };
    }

    case 'p31m': {
      const R = S * 0.6;
      const hexPoly = regularPolygon(6, R, -Math.PI / 2);
      const basisU = { x: s3 * R, y: 0 };
      const basisV = { x: (s3 * R) / 2, y: 1.5 * R };
      const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
      return {
        basisU,
        basisV,
        rawPolygon: hexPoly,
        symTransforms: [
          matIdentity(),
          matRotate((2 * Math.PI) / 3),
          matRotate((4 * Math.PI) / 3),
          ...angles.map((a) => matReflect(a)),
        ],
        guides: [
          ...angles.map((a) => ({
            type: 'mirror' as const,
            from: { x: -R * Math.cos(a), y: -R * Math.sin(a) },
            to: { x: R * Math.cos(a), y: R * Math.sin(a) },
          })),
          { type: 'rotation', center: { x: 0, y: 0 }, order: 3 },
        ],
      };
    }

    case 'p6': {
      const R = S * 0.6;
      const hexPoly = regularPolygon(6, R, -Math.PI / 2);
      const basisU = { x: s3 * R, y: 0 };
      const basisV = { x: (s3 * R) / 2, y: 1.5 * R };
      return {
        basisU,
        basisV,
        rawPolygon: hexPoly,
        symTransforms: [0, 1, 2, 3, 4, 5].map((k) => matRotate((k * Math.PI) / 3)),
        guides: [
          { type: 'rotation', center: { x: 0, y: 0 }, order: 6 },
          { type: 'rotation', center: { x: (s3 * R) / 2, y: 0 }, order: 2 },
          { type: 'rotation', center: { x: (s3 * R) / 2, y: R / 2 }, order: 3 },
        ],
      };
    }

    case 'p6m': {
      const R = S * 0.6;
      const hexPoly = regularPolygon(6, R, -Math.PI / 2);
      const basisU = { x: s3 * R, y: 0 };
      const basisV = { x: (s3 * R) / 2, y: 1.5 * R };
      const rots = [0, 1, 2, 3, 4, 5].map((k) => matRotate((k * Math.PI) / 3));
      const refs = [0, 1, 2, 3, 4, 5].map((k) => matReflect((k * Math.PI) / 6));
      return {
        basisU,
        basisV,
        rawPolygon: hexPoly,
        symTransforms: [...rots, ...refs],
        guides: [
          ...[0, 1, 2, 3, 4, 5].map((k) => {
            const a = (k * Math.PI) / 6;
            return {
              type: 'mirror' as const,
              from: { x: -R * Math.cos(a), y: -R * Math.sin(a) },
              to: { x: R * Math.cos(a), y: R * Math.sin(a) },
            };
          }),
          { type: 'rotation', center: { x: 0, y: 0 }, order: 6 },
        ],
      };
    }
  }
}

/** Resolves any of the 17 Wallpaper Groups into visible instances and intra-cell symmetry transforms. */
export function resolveWallpaperGroup(
  config: PatternConfig,
  viewportBounds: Bounds2D,
  maxExtent = 0
): TilingResult {
  const spec = buildWallpaperSpec(config);
  const { centered, centroid } = centerPolygon(spec.rawPolygon);
  const meta = WALLPAPER_GROUPS_META.find((m) => m.id === config.wallpaperGroup)!;

  const slot: TileSlot = {
    id: 'slot-a',
    name: `${meta.code} (${meta.label})`,
    polygon: centered,
    defaultFill: config.slotColors['slot-a'] ?? '#263449',
  };

  const { minI, maxI, minJ, maxJ } = computeLatticeRange(
    spec.basisU,
    spec.basisV,
    viewportBounds,
    2,
    maxExtent
  );

  const colorCount = Math.max(2, Math.round(config.alternatingColorCount ?? 3));
  const instances: TileInstance[] = [];
  for (let i = minI; i <= maxI; i++) {
    for (let j = minJ; j <= maxJ; j++) {
      const tx = i * spec.basisU.x + j * spec.basisV.x + centroid.x;
      const ty = i * spec.basisU.y + j * spec.basisV.y + centroid.y;
      let colorIndex: number;
      if (colorCount === 2) {
        colorIndex = (((i + j) % 2) + 2) % 2;
      } else if (colorCount === 4) {
        colorIndex = ((((i % 2) + 2) % 2) + ((((j % 2) + 2) % 2) * 2)) % 4;
      } else {
        colorIndex = (((i + 2 * j) % colorCount) + colorCount) % colorCount;
      }
      instances.push({
        slotId: 'slot-a',
        transform: matTranslate(tx, ty),
        isPrimary: i === 0 && j === 0,
        colorIndex,
        cellCoords: { i, j, subIndex: 0 },
      });
    }
  }

  return {
    slots: [slot],
    instances,
    guides: spec.guides,
    isPeriodic: true,
    basisU: spec.basisU,
    basisV: spec.basisV,
    unitCellPlacements: [
      {
        slotId: 'slot-a',
        transform: matTranslate(centroid.x, centroid.y),
        colorIndex: 0,
      },
    ],
    intraTileTransforms: spec.symTransforms,
    description: `${meta.code} — ${meta.label}`,
  };
}
