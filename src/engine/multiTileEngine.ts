import type {
  Bounds2D,
  MultiPolygonPresetId,
  PatternConfig,
  TileInstance,
  TileSlot,
  TilingResult,
  UnitCellPlacement,
  Vec2,
} from '../types/pattern.ts';
import {
  applyMat,
  boundsOverlap,
  centerPolygon,
  computeLatticeRange,
  matFromTrianglePair,
  matMultiply,
  matRotate,
  matTranslate,
  polygonBounds,
  regularPolygon,
  vecAdd,
  vecDist,
  vecScale,
  vecSub,
} from './math2d.ts';

export type MultiPolygonGroup = 'archimedean' | 'classical-dual' | 'quasi-periodic';

export interface MultiPolygonMeta {
  id: MultiPolygonPresetId;
  code: string;
  label: string;
  group: MultiPolygonGroup;
  slotCountLabel: string;
  description: string;
}

export const MULTI_POLYGON_META: MultiPolygonMeta[] = [
  // 8 Archimedean (Semi-Regular) Tilings
  { id: 'arch-4-8-8', code: '4.8.8', label: 'Octógonos + Quadrados', group: 'archimedean', slotCountLabel: '2 Slots', description: 'Padrão clássico de piso octogonal truncado' },
  { id: 'arch-3-6-3-6', code: '3.6.3.6', label: 'Hexágonos + Triângulos (Kagome)', group: 'archimedean', slotCountLabel: '2 Slots', description: 'Malha trihexagonal clássica de cestaria' },
  { id: 'arch-3-12-12', code: '3.12.12', label: 'Dodecágonos + Triângulos', group: 'archimedean', slotCountLabel: '2 Slots', description: 'Hexagonal truncada com grandes dodecágonos' },
  { id: 'arch-3-4-6-4', code: '3.4.6.4', label: 'Hexágonos + Quadrados + Triângulos', group: 'archimedean', slotCountLabel: '3 Slots', description: 'Rombitrihexagonal com 3 polígonos distintos' },
  { id: 'arch-4-6-12', code: '4.6.12', label: 'Dodecágonos + Hexágonos + Quadrados', group: 'archimedean', slotCountLabel: '3 Slots', description: 'Grande tesselação arquimediana de 3 formas' },
  { id: 'arch-3-3-3-4-4', code: '3.3.3.4.4', label: 'Quadrados + Triângulos (Faixas)', group: 'archimedean', slotCountLabel: '2 Slots', description: 'Faixas alternadas de quadrados e triângulos' },
  { id: 'arch-3-3-4-3-4', code: '3.3.4.3.4', label: 'Quadrados + Triângulos (Snub)', group: 'archimedean', slotCountLabel: '2 Slots', description: 'Quadrados inclinados ligados por triângulos' },
  { id: 'arch-3-3-3-3-6', code: '3.3.3.3.6', label: 'Hexágonos + Triângulos (Snub)', group: 'archimedean', slotCountLabel: '2 Slots', description: 'Hexágonos cercados por espiral de triângulos' },

  // 5 Dual / Pentagonal / Islamic Tilings
  { id: 'cairo-pentagonal', code: 'Cairo', label: 'Pentagonal do Cairo', group: 'classical-dual', slotCountLabel: '1 Slot (4 rot.)', description: 'Pentágonos encaixados em 4 orientações (dual 3.3.4.3.4)' },
  { id: 'floret-pentagonal', code: 'Floret', label: 'Pentagonal Floret', group: 'classical-dual', slotCountLabel: '1 Slot (6 rot.)', description: 'Flores hexagonais de 6 pentágonos (dual 3.3.3.3.6)' },
  { id: 'rhombille', code: 'Cubos 3D', label: 'Rhombille (Tumbling Blocks)', group: 'classical-dual', slotCountLabel: '3 Slots', description: '3 losangos formando ilusão isométrica de cubos' },
  { id: 'islamic-star-cross', code: 'Estrela 8', label: 'Estrela de 8 Pontas + Cruz', group: 'classical-dual', slotCountLabel: '2 Slots', description: 'Azulejaria islâmica clássica estrela e cruz mourisca' },
  { id: 'islamic-hex-star', code: 'Estrela 6', label: 'Estrela de 6 Pontas + Hexágonos', group: 'classical-dual', slotCountLabel: '2 Slots', description: 'Mosaico geométrico com estrelas de 6 pontas' },

  // 2 Quasi-Periodic Penrose Tilings
  { id: 'penrose-p3', code: 'Penrose P3', label: 'Penrose Losangos (Fino + Grosso)', group: 'quasi-periodic', slotCountLabel: '2 Slots', description: 'Quasi-periódico: simetria de 5 pontas que nunca se repete igualmente' },
  { id: 'penrose-p2', code: 'Penrose P2', label: 'Penrose Pipas + Dardos', group: 'quasi-periodic', slotCountLabel: '2 Slots', description: 'Quasi-periódico clássico de Roger Penrose (Pipas e Dardos)' },
];

const DEFAULT_SLOT_PALETTE = ['#2b4c7e', '#1f6f78', '#7c4d3a', '#4f467a'];

function makeSlot(
  id: string,
  name: string,
  rawPolygon: Vec2[],
  defaultIndex: number,
  config: PatternConfig
): { slot: TileSlot; centroid: Vec2 } {
  const { centered, centroid } = centerPolygon(rawPolygon);
  const slot: TileSlot = {
    id,
    name,
    polygon: centered,
    defaultFill: config.slotColors[id] ?? DEFAULT_SLOT_PALETTE[defaultIndex % DEFAULT_SLOT_PALETTE.length],
  };
  return { slot, centroid };
}

interface PeriodicMultiDefinition {
  slots: TileSlot[];
  basisU: Vec2;
  basisV: Vec2;
  placements: UnitCellPlacement[];
}

/**
 * Builds exact periodic multi-polygon tilings.
 * Every slot polygon is centered at its own centroid (0, 0), and every placement's Mat2D
 * positions and rotates it cleanly with zero gaps or overlaps.
 */
function buildPeriodicMultiDefinition(
  preset: MultiPolygonPresetId,
  config: PatternConfig
): PeriodicMultiDefinition {
  const a = Math.max(24, config.tileSize * 0.5);
  const s2 = Math.SQRT2;
  const s3 = Math.sqrt(3);

  switch (preset) {
    case 'arch-4-8-8': {
      const r8 = (a * (1 + s2)) / 2;
      const basisU = { x: 2 * r8, y: 0 };
      const basisV = { x: 0, y: 2 * r8 };

      const oct = makeSlot('slot-a', 'Octógono', regularPolygon(8, a, Math.PI / 8), 0, config);
      const sq = makeSlot('slot-b', 'Quadrado', regularPolygon(4, a, 0), 1, config);

      return {
        slots: [oct.slot, sq.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(oct.centroid.x, oct.centroid.y), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(r8 + sq.centroid.x, r8 + sq.centroid.y), colorIndex: 1 },
        ],
      };
    }

    case 'arch-3-6-3-6': {
      const basisU = { x: 2 * a, y: 0 };
      const basisV = { x: a, y: a * s3 };

      const hex = makeSlot('slot-a', 'Hexágono', regularPolygon(6, a, 0), 0, config);
      const tri = makeSlot('slot-b', 'Triângulo', regularPolygon(3, a, -Math.PI / 2), 1, config);

      const t1Pos = { x: a, y: (a * s3) / 3 };
      const t2Pos = { x: a, y: (-a * s3) / 3 };

      return {
        slots: [hex.slot, tri.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(hex.centroid.x, hex.centroid.y), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(t1Pos.x, t1Pos.y), colorIndex: 1 },
          {
            slotId: 'slot-b',
            transform: matMultiply(matTranslate(t2Pos.x, t2Pos.y), matRotate(Math.PI)),
            colorIndex: 2,
          },
        ],
      };
    }

    case 'arch-3-12-12': {
      const r12 = (a * (2 + s3)) / 2;
      const basisU = { x: 2 * r12, y: 0 };
      const basisV = { x: r12, y: r12 * s3 };

      const dodec = makeSlot('slot-a', 'Dodecágono', regularPolygon(12, a, Math.PI / 12), 0, config);
      const tri = makeSlot('slot-b', 'Triângulo', regularPolygon(3, a, -Math.PI / 2), 1, config);

      const t1 = { x: r12, y: r12 / s3 };
      const t2 = { x: 2 * r12, y: (2 * r12) / s3 };

      return {
        slots: [dodec.slot, tri.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(dodec.centroid.x, dodec.centroid.y), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(t1.x, t1.y), colorIndex: 1 },
          {
            slotId: 'slot-b',
            transform: matMultiply(matTranslate(t2.x, t2.y), matRotate(Math.PI)),
            colorIndex: 2,
          },
        ],
      };
    }

    case 'arch-3-4-6-4': {
      const L = a * (s3 + 1);
      const basisU = { x: L, y: 0 };
      const basisV = { x: L / 2, y: (L * s3) / 2 };

      const hex = makeSlot('slot-a', 'Hexágono', regularPolygon(6, a, Math.PI / 6), 0, config);
      const sq = makeSlot('slot-b', 'Quadrado', regularPolygon(4, a, Math.PI / 4), 1, config);
      const tri = makeSlot('slot-c', 'Triângulo', regularPolygon(3, a, Math.PI / 2), 2, config);

      const sq1 = vecScale(basisU, 0.5);
      const sq2 = vecScale(basisV, 0.5);
      const sq3 = vecScale(vecSub(basisV, basisU), 0.5);

      const t1 = vecScale(vecAdd(basisU, basisV), 1 / 3);
      const t2 = vecScale(vecAdd(basisU, basisV), 2 / 3);

      return {
        slots: [hex.slot, sq.slot, tri.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(hex.centroid.x, hex.centroid.y), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(sq1.x, sq1.y), colorIndex: 1 },
          { slotId: 'slot-b', transform: matMultiply(matTranslate(sq2.x, sq2.y), matRotate(Math.PI / 3)), colorIndex: 1 },
          { slotId: 'slot-b', transform: matMultiply(matTranslate(sq3.x, sq3.y), matRotate((2 * Math.PI) / 3)), colorIndex: 1 },
          { slotId: 'slot-c', transform: matTranslate(t1.x, t1.y), colorIndex: 2 },
          { slotId: 'slot-c', transform: matMultiply(matTranslate(t2.x, t2.y), matRotate(Math.PI)), colorIndex: 3 },
        ],
      };
    }

    case 'arch-4-6-12': {
      const L = a * (3 + s3);
      const basisU = { x: L, y: 0 };
      const basisV = { x: L / 2, y: (L * s3) / 2 };

      const dodec = makeSlot('slot-a', 'Dodecágono', regularPolygon(12, a, Math.PI / 12), 0, config);
      const hex = makeSlot('slot-b', 'Hexágono', regularPolygon(6, a, 0), 1, config);
      const sq = makeSlot('slot-c', 'Quadrado', regularPolygon(4, a, Math.PI / 4), 2, config);

      const sq1 = vecScale(basisU, 0.5);
      const sq2 = vecScale(basisV, 0.5);
      const sq3 = vecScale(vecSub(basisV, basisU), 0.5);

      const h1 = vecScale(vecAdd(basisU, basisV), 1 / 3);
      const h2 = vecScale(vecAdd(basisU, basisV), 2 / 3);

      return {
        slots: [dodec.slot, hex.slot, sq.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(dodec.centroid.x, dodec.centroid.y), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(h1.x, h1.y), colorIndex: 1 },
          { slotId: 'slot-b', transform: matTranslate(h2.x, h2.y), colorIndex: 1 },
          { slotId: 'slot-c', transform: matTranslate(sq1.x, sq1.y), colorIndex: 2 },
          { slotId: 'slot-c', transform: matMultiply(matTranslate(sq2.x, sq2.y), matRotate(Math.PI / 3)), colorIndex: 2 },
          { slotId: 'slot-c', transform: matMultiply(matTranslate(sq3.x, sq3.y), matRotate((2 * Math.PI) / 3)), colorIndex: 2 },
        ],
      };
    }

    case 'arch-3-3-3-4-4': {
      const h = (a * s3) / 2;
      const basisU = { x: a, y: 0 };
      const basisV = { x: a / 2, y: a + h };

      const sq = makeSlot('slot-a', 'Quadrado', regularPolygon(4, a, Math.PI / 4), 0, config);
      const tri = makeSlot('slot-b', 'Triângulo', regularPolygon(3, a, Math.PI / 2), 1, config);

      const t1 = { x: 0, y: a / 2 + h / 3 };
      const t2 = { x: a / 2, y: a / 2 + (2 * h) / 3 };

      return {
        slots: [sq.slot, tri.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(sq.centroid.x, sq.centroid.y), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(t1.x, t1.y), colorIndex: 1 },
          { slotId: 'slot-b', transform: matMultiply(matTranslate(t2.x, t2.y), matRotate(Math.PI)), colorIndex: 2 },
        ],
      };
    }

    case 'arch-3-3-4-3-4': {
      const L = (a * (s3 + 1)) / s2;
      const basisU = { x: L, y: 0 };
      const basisV = { x: 0, y: L };
      const d = a / 2 + a / (2 * s3);

      const sq = makeSlot('slot-a', 'Quadrado', regularPolygon(4, a, Math.PI / 4), 0, config);
      const tri = makeSlot('slot-b', 'Triângulo', regularPolygon(3, a, 0), 1, config);

      const placements: UnitCellPlacement[] = [
        { slotId: 'slot-a', transform: matRotate(Math.PI / 12), colorIndex: 0 },
        {
          slotId: 'slot-a',
          transform: matMultiply(matTranslate(L / 2, L / 2), matRotate(-Math.PI / 12)),
          colorIndex: 1,
        },
      ];

      for (let k = 0; k < 4; k++) {
        const ang = Math.PI / 12 + (k * Math.PI) / 2;
        const pos = { x: d * Math.cos(ang), y: d * Math.sin(ang) };
        placements.push({
          slotId: 'slot-b',
          transform: matMultiply(matTranslate(pos.x, pos.y), matRotate(ang)),
          colorIndex: 2 + (k % 2),
        });
      }

      return {
        slots: [sq.slot, tri.slot],
        basisU,
        basisV,
        placements,
      };
    }

    case 'arch-3-3-3-3-6': {
      const e1 = { x: a, y: 0 };
      const e2 = { x: a / 2, y: (a * s3) / 2 };
      const basisU = { x: 2 * e1.x + e2.x, y: 2 * e1.y + e2.y };
      const basisV = { x: -e1.x + 3 * e2.x, y: -e1.y + 3 * e2.y };

      const hex = makeSlot('slot-a', 'Hexágono', regularPolygon(6, a, 0), 0, config);
      const tri = makeSlot('slot-b', 'Triângulo', regularPolygon(3, a, Math.PI / 2), 1, config);

      const upCoords: Array<[number, number]> = [
        [1, 0],
        [0, 1],
        [-1, 1],
        [1, -1],
      ];
      const downCoords: Array<[number, number]> = [
        [0, 0],
        [0, 1],
        [-1, 1],
        [1, -1],
      ];

      const placements: UnitCellPlacement[] = [
        { slotId: 'slot-a', transform: matTranslate(hex.centroid.x, hex.centroid.y), colorIndex: 0 },
      ];

      upCoords.forEach(([p, q], idx) => {
        const pos = vecAdd(vecScale(e1, p + 1 / 3), vecScale(e2, q + 1 / 3));
        placements.push({
          slotId: 'slot-b',
          transform: matTranslate(pos.x, pos.y),
          colorIndex: 1 + (idx % 2),
        });
      });

      downCoords.forEach(([p, q], idx) => {
        const pos = vecAdd(vecScale(e1, p + 2 / 3), vecScale(e2, q + 2 / 3));
        placements.push({
          slotId: 'slot-b',
          transform: matMultiply(matTranslate(pos.x, pos.y), matRotate(Math.PI)),
          colorIndex: 2 + (idx % 2),
        });
      });

      return {
        slots: [hex.slot, tri.slot],
        basisU,
        basisV,
        placements,
      };
    }

    case 'cairo-pentagonal': {
      const L = a * 2.2;
      const basisU = { x: L, y: 0 };
      const basisV = { x: 0, y: L };
      const d = L / Math.sqrt(6);
      const deg15 = (15 * Math.PI) / 180;
      const c15 = Math.cos(deg15);
      const s15 = Math.sin(deg15);

      const rawPentagon: Vec2[] = [
        { x: 0, y: 0 },
        { x: d * c15, y: d * s15 },
        { x: L / 2, y: L / 2 },
        { x: d * s15, y: L / 2 + d * s15 },
        { x: -d * s15, y: d * c15 },
      ];

      const pent = makeSlot('slot-a', 'Pentágono Cairo', rawPentagon, 0, config);
      const placements: UnitCellPlacement[] = [0, 1, 2, 3].map((k) => ({
        slotId: 'slot-a',
        transform: matMultiply(
          matRotate((k * Math.PI) / 2),
          matTranslate(pent.centroid.x, pent.centroid.y)
        ),
        colorIndex: k,
      }));

      return {
        slots: [pent.slot],
        basisU,
        basisV,
        placements,
      };
    }

    case 'floret-pentagonal': {
      const e1 = { x: a, y: 0 };
      const e2 = { x: a / 2, y: (a * s3) / 2 };
      const basisU = { x: 2 * e1.x + e2.x, y: 2 * e1.y + e2.y };
      const basisV = { x: -e1.x + 3 * e2.x, y: -e1.y + 3 * e2.y };

      const rawPetal: Vec2[] = [
        { x: 0, y: 0 },
        { x: a, y: (a * s3) / 3 },
        { x: 1.5 * a, y: (a * s3) / 6 },
        { x: 1.5 * a, y: (-a * s3) / 6 },
        { x: a, y: (-a * s3) / 3 },
      ];

      const petal = makeSlot('slot-a', 'Pétala Floret', rawPetal, 0, config);
      const placements: UnitCellPlacement[] = [0, 1, 2, 3, 4, 5].map((k) => ({
        slotId: 'slot-a',
        transform: matMultiply(
          matRotate((k * Math.PI) / 3),
          matTranslate(petal.centroid.x, petal.centroid.y)
        ),
        colorIndex: k % 3,
      }));

      return {
        slots: [petal.slot],
        basisU,
        basisV,
        placements,
      };
    }

    case 'rhombille': {
      const basisU = { x: a * s3, y: 0 };
      const basisV = { x: (a * s3) / 2, y: 1.5 * a };
      const V = regularPolygon(6, a, -Math.PI / 2);

      const top = makeSlot('slot-a', 'Face Topo', [{ x: 0, y: 0 }, V[5], V[0], V[1]], 0, config);
      const right = makeSlot('slot-b', 'Face Direita', [{ x: 0, y: 0 }, V[1], V[2], V[3]], 1, config);
      const left = makeSlot('slot-c', 'Face Esquerda', [{ x: 0, y: 0 }, V[3], V[4], V[5]], 2, config);

      return {
        slots: [top.slot, right.slot, left.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(top.centroid.x, top.centroid.y), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(right.centroid.x, right.centroid.y), colorIndex: 1 },
          { slotId: 'slot-c', transform: matTranslate(left.centroid.x, left.centroid.y), colorIndex: 2 },
        ],
      };
    }

    case 'islamic-star-cross': {
      const r = a * 0.72;
      const L = 2 * r * s2;
      const basisU = { x: L, y: 0 };
      const basisV = { x: 0, y: L };

      const outer: Vec2[] = [
        { x: r * s2, y: 0 },
        { x: r, y: r },
        { x: 0, y: r * s2 },
        { x: -r, y: r },
        { x: -r * s2, y: 0 },
        { x: -r, y: -r },
        { x: 0, y: -r * s2 },
        { x: r, y: -r },
      ];
      const m = r * (s2 - 1);
      const inner: Vec2[] = [
        { x: r, y: m },
        { x: m, y: r },
        { x: -m, y: r },
        { x: -r, y: m },
        { x: -r, y: -m },
        { x: -m, y: -r },
        { x: m, y: -r },
        { x: r, y: -m },
      ];
      const rawStar: Vec2[] = [];
      for (let k = 0; k < 8; k++) {
        rawStar.push(outer[k], inner[k]);
      }

      const rawCross: Vec2[] = [
        { x: 0, y: -r * s2 },
        { x: m, y: -r },
        { x: m, y: -m },
        { x: r, y: -m },
        { x: r * s2, y: 0 },
        { x: r, y: m },
        { x: m, y: m },
        { x: m, y: r },
        { x: 0, y: r * s2 },
        { x: -m, y: r },
        { x: -m, y: m },
        { x: -r, y: m },
        { x: -r * s2, y: 0 },
        { x: -r, y: -m },
        { x: -m, y: -m },
        { x: -m, y: -r },
      ];

      const star = makeSlot('slot-a', 'Estrela 8 Pontas', rawStar, 0, config);
      const cross = makeSlot('slot-b', 'Cruz Mourisca', rawCross, 1, config);

      return {
        slots: [star.slot, cross.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(star.centroid.x, star.centroid.y), colorIndex: 0 },
          {
            slotId: 'slot-b',
            transform: matTranslate(L / 2 + cross.centroid.x, L / 2 + cross.centroid.y),
            colorIndex: 1,
          },
        ],
      };
    }

    case 'islamic-hex-star': {
      const basisU = { x: 2 * a * s3, y: 0 };
      const basisV = { x: a * s3, y: 3 * a };

      const rawStar6: Vec2[] = [];
      for (let k = 0; k < 6; k++) {
        const angOuter = (k * Math.PI) / 3;
        const angInner = angOuter + Math.PI / 6;
        rawStar6.push(
          { x: a * s3 * Math.cos(angOuter), y: a * s3 * Math.sin(angOuter) },
          { x: a * Math.cos(angInner), y: a * Math.sin(angInner) }
        );
      }

      const star6 = makeSlot('slot-a', 'Estrela 6 Pontas', rawStar6, 0, config);
      const hex = makeSlot('slot-b', 'Hexágono', regularPolygon(6, a, Math.PI / 6), 1, config);

      return {
        slots: [star6.slot, hex.slot],
        basisU,
        basisV,
        placements: [
          { slotId: 'slot-a', transform: matTranslate(star6.centroid.x, star6.centroid.y), colorIndex: 0 },
          { slotId: 'slot-b', transform: matTranslate(a * s3, a), colorIndex: 1 },
          { slotId: 'slot-b', transform: matTranslate(2 * a * s3, 2 * a), colorIndex: 2 },
        ],
      };
    }

    default:
      throw new Error(`Unexpected Penrose preset in periodic builder: ${preset}`);
  }
}

// ---------------------------------------------------------------------------
// Quasi-Periodic Penrose Tilings (P3 Rhombuses and P2 Kites & Darts)
// ---------------------------------------------------------------------------

const PHI = (1 + Math.sqrt(5)) / 2;

interface RobinsonTriangle {
  kind: 'A' | 'B'; // P3: 'A'=thick, 'B'=thin | P2: 'A'=kiteHalf, 'B'=dartHalf
  A: Vec2;
  B: Vec2;
  C: Vec2;
}

function edgeMidpointKey(p1: Vec2, p2: Vec2): string {
  const mx = Math.round(((p1.x + p2.x) * 0.5) * 1000);
  const my = Math.round(((p1.y + p2.y) * 0.5) * 1000);
  return `${mx}:${my}`;
}

function lerpPt(p1: Vec2, p2: Vec2, t: number): Vec2 {
  return { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t };
}

function resolvePenrose(
  preset: 'penrose-p3' | 'penrose-p2',
  config: PatternConfig,
  viewportBounds: Bounds2D
): TilingResult {
  const generations = Math.max(3, Math.min(6, Math.round(config.penroseGenerations)));
  const targetEdge = Math.max(24, config.tileSize * 0.5);
  const initRadius = targetEdge * Math.pow(PHI, generations) * (preset === 'penrose-p2' ? 1.0 : 0.9);

  // Start with a 10-triangle decagonal wheel centered at (0, 0)
  let tris: RobinsonTriangle[] = [];
  for (let i = 0; i < 10; i++) {
    const ang1 = ((2 * i - 1) * Math.PI) / 10;
    const ang2 = ((2 * i + 1) * Math.PI) / 10;
    const p1 = { x: initRadius * Math.cos(ang1), y: initRadius * Math.sin(ang1) };
    const p2 = { x: initRadius * Math.cos(ang2), y: initRadius * Math.sin(ang2) };
    // Alternate mirroring around wheel spokes so adjacent half-triangles match cleanly
    if (i % 2 === 0) {
      tris.push({ kind: 'A', A: { x: 0, y: 0 }, B: p1, C: p2 });
    } else {
      tris.push({ kind: 'A', A: { x: 0, y: 0 }, B: p2, C: p1 });
    }
  }

  if (preset === 'penrose-p3') {
    // P3 Robinson deflation: 'A' = thick (36°-72°-72°), 'B' = thin (108°-36°-36°)
    for (let g = 0; g < generations; g++) {
      const next: RobinsonTriangle[] = [];
      for (const t of tris) {
        if (t.kind === 'A') {
          const P = lerpPt(t.A, t.B, 1 / PHI);
          next.push({ kind: 'A', A: t.C, B: P, C: t.B });
          next.push({ kind: 'B', A: P, B: t.C, C: t.A });
        } else {
          const Q = lerpPt(t.B, t.A, 1 / PHI);
          const R = lerpPt(t.B, t.C, 1 / PHI);
          next.push({ kind: 'B', A: R, B: t.C, C: t.A });
          next.push({ kind: 'B', A: Q, B: R, C: t.B });
          next.push({ kind: 'A', A: R, B: Q, C: t.A });
        }
      }
      tris = next;
    }

    // Measure actual final edge length of generated triangles to match canonical slots
    const sample = tris[0];
    const edgeLen = vecDist(sample.A, sample.B); // long side (which equals short side of B, wait: in A, |AB|=|AC|=L, |BC|=L/phi; rhombuses have side L!)
    const thickAngleHalf = (36 * Math.PI) / 180;
    const thinAngleHalf = (18 * Math.PI) / 180;
    const thickDx = edgeLen * Math.cos(thickAngleHalf);
    const thickDy = edgeLen * Math.sin(thickAngleHalf);
    const thinDx = edgeLen * Math.cos(thinAngleHalf);
    const thinDy = edgeLen * Math.sin(thinAngleHalf);

    // Canonical centered Thick Rhombus (vertices: apexA1, B, apexA2, C)
    const rawThick: Vec2[] = [
      { x: -thickDx, y: 0 },
      { x: 0, y: thickDy },
      { x: thickDx, y: 0 },
      { x: 0, y: -thickDy },
    ];
    // Canonical centered Thin Rhombus (vertices: apexA1, B, apexA2, C) — wait: in P3 thin B, A=108°, |AB|=|AC|=L/phi, |BC|=L -> NO: in A(P3) |BC|=L? Wait: check B=108°, |AB|=|AC|=L_short, |BC|=L_long!
    // In P3, a Thick Rhombus glues two A's along BC (shared base BC, apexes A1 & A2, side = |AB| = |AC| = L_long)!
    // A Thin Rhombus glues two B's along BC (shared base BC, apexes A1 & A2)! Look: in gen g, A's |AB|=L_long and B's |AB|=L_short? Wait: in A -> A(C, P, B) has legs |CP|=L_short, |CB|=L_short! Wait: in A -> B(P, C, A) has legs |PC|=L_short, |PA|=L_short! So at EVERY gen, |AB|=|AC| of BOTH A and B have the SAME side length!!
    // Check: in A (36°-72°-72°), |AB|=|AC|=L, |BC|=L/phi. In B (108°-36°-36°), |BC|=L_base, |AB|=|AC|=L_base/phi! Notice in B(P, C, A): |PA| = |BA|/phi = L/phi, |PC| = L/phi, and |AC| = L! So B's legs |AB|,|AC| are L/phi, wait: A's child A(C,P,B) had legs |CB|=L/phi, |CP|=L/phi! YES — at gen g+1, ALL A's AND B's have legs = L_prev / phi = SAME edge length `edgeLen`!!
    const thinShortH = edgeLen * Math.sin((36 * Math.PI) / 180);
    const thinLongW = edgeLen * Math.cos((36 * Math.PI) / 180);
    const rawThin: Vec2[] = [
      { x: -thinShortH, y: 0 },
      { x: 0, y: thinLongW },
      { x: thinShortH, y: 0 },
      { x: 0, y: -thinLongW },
    ];
    void thinDx;
    void thinDy;

    const thickSlot = makeSlot('slot-a', 'Losango Grosso (72°)', rawThick, 0, config);
    const thinSlot = makeSlot('slot-b', 'Losango Fino (36°)', rawThin, 1, config);

    // Pair half-triangles by shared base edge BC
    const map = new Map<string, RobinsonTriangle>();
    const instances: TileInstance[] = [];
    let bestThickDist = Infinity;
    let bestThinDist = Infinity;
    let bestThickIdx = -1;
    let bestThinIdx = -1;

    const padBounds: Bounds2D = {
      minX: viewportBounds.minX - edgeLen * 2,
      minY: viewportBounds.minY - edgeLen * 2,
      maxX: viewportBounds.maxX + edgeLen * 2,
      maxY: viewportBounds.maxY + edgeLen * 2,
    };

    for (const tri of tris) {
      const key = `${tri.kind}:${edgeMidpointKey(tri.B, tri.C)}`;
      const partner = map.get(key);
      if (!partner) {
        map.set(key, tri);
        continue;
      }
      map.delete(key);

      // Form rhombus [A1, B, A2, C]
      const quad = [partner.A, partner.B, tri.A, partner.C];
      if (!boundsOverlap(polygonBounds(quad), padBounds)) {
        continue;
      }

      const slot = tri.kind === 'A' ? thickSlot.slot : thinSlot.slot;
      const transform = matFromTrianglePair(
        slot.polygon[0],
        slot.polygon[1],
        slot.polygon[3],
        partner.A,
        partner.B,
        partner.C
      );
      const center = applyMat(transform, { x: 0, y: 0 });
      const dist = Math.hypot(center.x, center.y);

      const idx = instances.length;
      if (tri.kind === 'A' && dist < bestThickDist) {
        bestThickDist = dist;
        bestThickIdx = idx;
      } else if (tri.kind === 'B' && dist < bestThinDist) {
        bestThinDist = dist;
        bestThinIdx = idx;
      }

      instances.push({
        slotId: slot.id,
        transform,
        isPrimary: false,
        colorIndex: tri.kind === 'A' ? 0 : 1,
        cellCoords: { i: idx, j: 0, subIndex: 0 },
      });
    }

    if (bestThickIdx >= 0) instances[bestThickIdx].isPrimary = true;
    if (bestThinIdx >= 0) instances[bestThinIdx].isPrimary = true;

    return {
      slots: [thickSlot.slot, thinSlot.slot],
      instances,
      guides: [],
      isPeriodic: false,
      description: `Penrose P3 (${generations} gerações) • Quasi-periódico`,
    };
  }

  // Penrose P2: 'A' = kiteHalf (36° at A, 72° at B,C; |AB|=|AC|=L, |BC|=L/phi; mirror axis AC)
  //             'B' = dartHalf (108° at A, 36° at B,C; |AB|=|AC|=L/phi, |BC|=L; mirror axis AC)
  for (let g = 0; g < generations; g++) {
    const next: RobinsonTriangle[] = [];
    for (const t of tris) {
      if (t.kind === 'A') {
        const Q = lerpPt(t.A, t.B, 1 / PHI);
        const R = lerpPt(t.C, t.A, 1 / PHI);
        next.push({ kind: 'B', A: R, B: Q, C: t.A });
        next.push({ kind: 'A', A: t.C, B: R, C: Q });
        next.push({ kind: 'A', A: t.C, B: t.B, C: Q });
      } else {
        const P = lerpPt(t.C, t.B, 1 / PHI);
        next.push({ kind: 'A', A: t.C, B: t.A, C: P });
        next.push({ kind: 'B', A: P, B: t.A, C: t.B });
      }
    }
    tris = next;
  }

  // Find an actual kiteHalf to determine final edge length L (long side of Kite)
  const firstKite = tris.find((t) => t.kind === 'A') ?? tris[0];
  const L = vecDist(firstKite.A, firstKite.B);
  const Lshort = L / PHI;
  const s36 = Math.sin((36 * Math.PI) / 180);
  const c36 = Math.cos((36 * Math.PI) / 180);
  const s72 = Math.sin((72 * Math.PI) / 180);
  const c72 = Math.cos((72 * Math.PI) / 180);

  // Canonical Kite: A=(0,0), C=(L,0), B=(L*c36, L*s36), B'=(L*c36, -L*s36) -> centered!
  const rawKite: Vec2[] = [
    { x: 0, y: 0 },
    { x: L * c36, y: L * s36 },
    { x: L, y: 0 },
    { x: L * c36, y: -L * s36 },
  ];
  // Canonical Dart: C=(0,0) tip, B=(L*c36, L*s36) wait: |CB|=L, |AC|=Lshort, A=(Lshort, 0)
  // Wait: in dartHalf(A,B,C), A is 108° notch, C is 36° tip, |AC|=Lshort, |CB|=L!
  // Let C=(0,0), A=(Lshort, 0), then B = (L*c36, L*s36)? Check: |CB|=L, angle C=36°!
  // Check |AB|: (L*c36 - L/phi)^2 + (L*s36)^2 = L^2*(c36^2 + s36^2 - 2*c36/phi + 1/phi^2)
  // Since 2*c36 = phi, 2*c36/phi = 1! So |AB|^2 = L^2*(1 - 1 + 1/phi^2) = (L/phi)^2! Exact!
  const rawDart: Vec2[] = [
    { x: Lshort, y: 0 }, // A (108° reflex notch)
    { x: L * c36, y: L * s36 }, // B (36° wing)
    { x: 0, y: 0 }, // C (72° tip)
    { x: L * c36, y: -L * s36 }, // B' (36° wing)
  ];
  void s72;
  void c72;

  const kiteSlot = makeSlot('slot-a', 'Pipa (Kite)', rawKite, 0, config);
  const dartSlot = makeSlot('slot-b', 'Dardo (Dart)', rawDart, 1, config);

  // Pair both kiteHalf and dartHalf along their mirror axis AC
  const map = new Map<string, RobinsonTriangle>();
  const instances: TileInstance[] = [];
  let bestKiteDist = Infinity;
  let bestDartDist = Infinity;
  let bestKiteIdx = -1;
  let bestDartIdx = -1;

  const padBounds: Bounds2D = {
    minX: viewportBounds.minX - L * 2,
    minY: viewportBounds.minY - L * 2,
    maxX: viewportBounds.maxX + L * 2,
    maxY: viewportBounds.maxY + L * 2,
  };

  for (const tri of tris) {
    const key = `${tri.kind}:${edgeMidpointKey(tri.A, tri.C)}`;
    const partner = map.get(key);
    if (!partner) {
      map.set(key, tri);
      continue;
    }
    map.delete(key);

    const quad = [tri.A, tri.B, tri.C, partner.B];
    if (!boundsOverlap(polygonBounds(quad), padBounds)) {
      continue;
    }

    const slot = tri.kind === 'A' ? kiteSlot.slot : dartSlot.slot;
    // Canonical polygon vertices: [0]=A, [1]=B, [2]=C, [3]=B'
    const transform = matFromTrianglePair(
      slot.polygon[0],
      slot.polygon[1],
      slot.polygon[2],
      tri.A,
      tri.B,
      tri.C
    );
    const center = applyMat(transform, { x: 0, y: 0 });
    const dist = Math.hypot(center.x, center.y);

    const idx = instances.length;
    if (tri.kind === 'A' && dist < bestKiteDist) {
      bestKiteDist = dist;
      bestKiteIdx = idx;
    } else if (tri.kind === 'B' && dist < bestDartDist) {
      bestDartDist = dist;
      bestDartIdx = idx;
    }

    instances.push({
      slotId: slot.id,
      transform,
      isPrimary: false,
      colorIndex: tri.kind === 'A' ? 0 : 1,
      cellCoords: { i: idx, j: 0, subIndex: 0 },
    });
  }

  if (bestKiteIdx >= 0) instances[bestKiteIdx].isPrimary = true;
  if (bestDartIdx >= 0) instances[bestDartIdx].isPrimary = true;

  return {
    slots: [kiteSlot.slot, dartSlot.slot],
    instances,
    guides: [],
    isPeriodic: false,
    description: `Penrose P2 (${generations} gerações) • Quasi-periódico`,
  };
}

/** Resolves any of the 15 Multi-Polygon tiling presets. */
export function resolveMultiPolygon(
  config: PatternConfig,
  viewportBounds: Bounds2D
): TilingResult {
  if (config.multiPolygonPreset === 'penrose-p3' || config.multiPolygonPreset === 'penrose-p2') {
    return resolvePenrose(config.multiPolygonPreset, config, viewportBounds);
  }

  const def = buildPeriodicMultiDefinition(config.multiPolygonPreset, config);
  const meta = MULTI_POLYGON_META.find((m) => m.id === config.multiPolygonPreset)!;
  const { minI, maxI, minJ, maxJ } = computeLatticeRange(
    def.basisU,
    def.basisV,
    viewportBounds,
    2
  );

  const instances: TileInstance[] = [];
  const primaryAssigned = new Set<string>();

  for (let i = minI; i <= maxI; i++) {
    for (let j = minJ; j <= maxJ; j++) {
      const tx = i * def.basisU.x + j * def.basisV.x;
      const ty = i * def.basisU.y + j * def.basisV.y;
      const latticeMat = matTranslate(tx, ty);

      def.placements.forEach((p, subIndex) => {
        const finalMat = matMultiply(latticeMat, p.transform);
        let isPrimary = false;
        if (i === 0 && j === 0 && !primaryAssigned.has(p.slotId)) {
          isPrimary = true;
          primaryAssigned.add(p.slotId);
        }

        const altOffset =
          def.slots.length === 1
            ? (p.colorIndex + (((i + j) % 2) + 2) % 2) % 4
            : p.colorIndex;

        instances.push({
          slotId: p.slotId,
          transform: finalMat,
          isPrimary,
          colorIndex: altOffset,
          cellCoords: { i, j, subIndex },
        });
      });
    }
  }

  return {
    slots: def.slots,
    instances,
    guides: [],
    isPeriodic: true,
    basisU: def.basisU,
    basisV: def.basisV,
    unitCellPlacements: def.placements,
    description: `${meta.code} — ${meta.label} (${meta.slotCountLabel})`,
  };
}
