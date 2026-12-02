import React, { useMemo } from 'react';
import { sampleBezierPoints } from '../engine/bezierUtils.ts';
import { getEscherMasterEdges } from '../engine/escherEngine.ts';
import { applyMat, matMultiply } from '../engine/math2d.ts';
import { resolveTiling } from '../engine/tilingResolver.ts';
import { INITIAL_PATTERN_CONFIG } from '../store/usePatternStore.ts';
import type {
  BaseGridType,
  BezierAnchor,
  Bounds2D,
  EscherPresetId,
  MultiPolygonPresetId,
  PatternConfig,
  Vec2,
  WallpaperGroupId,
} from '../types/pattern.ts';

export type ThumbnailPresetSpec =
  | { kind: 'wallpaper'; id: WallpaperGroupId }
  | { kind: 'base-grid'; id: BaseGridType }
  | { kind: 'multi'; id: MultiPolygonPresetId }
  | { kind: 'escher'; id: EscherPresetId };

interface CachedTilePath {
  d: string;
  fill: string;
}

interface CachedMotifPath {
  d: string;
}

interface CachedGuideLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed: boolean;
}

interface CachedThumbnail {
  tiles: CachedTilePath[];
  motifs: CachedMotifPath[];
  guides: CachedGuideLine[];
}

const VIEW_BOUNDS: Bounds2D = {
  minX: -72,
  minY: -52,
  maxX: 72,
  maxY: 52,
};

// Distinct grayscale tones for differentiating adjacent tiles and slots
const GRAY_SHADES = ['#252a36', '#363d4e', '#485166', '#1e222c'];

const CANONICAL_CURVE_C: BezierAnchor[] = [
  { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.08, y: 0.1 }, symmetric: false, mode: 'free' },
  { pos: { x: 0.25, y: 0.13 }, inHandle: { x: -0.07, y: 0 }, outHandle: { x: 0.07, y: 0 }, symmetric: true, mode: 'smooth-symmetric' },
  { pos: { x: 0.5, y: 0 }, inHandle: { x: -0.08, y: -0.1 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'free' },
];

const CANONICAL_CURVE_FULL: BezierAnchor[] = [
  { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.12, y: 0.08 }, symmetric: false, mode: 'free' },
  { pos: { x: 0.32, y: 0.17 }, inHandle: { x: -0.09, y: 0 }, outHandle: { x: 0.09, y: 0 }, symmetric: true, mode: 'smooth-symmetric' },
  { pos: { x: 0.68, y: -0.14 }, inHandle: { x: -0.09, y: 0 }, outHandle: { x: 0.09, y: 0 }, symmetric: true, mode: 'smooth-symmetric' },
  { pos: { x: 1, y: 0 }, inHandle: { x: -0.12, y: 0.06 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'free' },
];

// Asymmetric flag motif used to reveal wallpaper symmetry transforms in grayscale
const WALLPAPER_FLAG_MOTIF: Vec2[] = [
  { x: 3, y: -11 },
  { x: 11, y: -11 },
  { x: 11, y: -7.5 },
  { x: 6.5, y: -7.5 },
  { x: 6.5, y: -3 },
  { x: 3, y: -3 },
];

const THUMBNAIL_CACHE = new Map<string, CachedThumbnail>();

function pointsToSvgPath(pts: Vec2[]): string {
  if (pts.length === 0) return '';
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)}`;
  }
  return d + 'Z';
}

function buildStaticConfig(spec: ThumbnailPresetSpec): PatternConfig {
  const base: PatternConfig = {
    ...INITIAL_PATTERN_CONFIG,
    tileSize: 44,
    aspectRatio: 0.72,
    brickOffset: 0.5,
    shearAngleDeg: 62,
    penroseGenerations: 4,
    patternExtent: 3,
    escherEdgeCurves: {},
    escherVertices: {},
    layers: [],
    alternatingColoring: false,
    demoMotif: 'none',
    tileRotation: {
      ...INITIAL_PATTERN_CONFIG.tileRotation,
      rule: 'none',
      overrides: {},
    },
  };

  if (spec.kind === 'wallpaper') {
    return {
      ...base,
      category: 'grid-symmetry',
      useWallpaperPreset: true,
      wallpaperGroup: spec.id,
      tileSize: 52,
      aspectRatio: 0.74,
    };
  }

  if (spec.kind === 'base-grid') {
    return {
      ...base,
      category: 'grid-symmetry',
      useWallpaperPreset: false,
      gridType: spec.id,
      tileSize: 42,
      aspectRatio: 0.7,
    };
  }

  if (spec.kind === 'multi') {
    const isPenrose = spec.id === 'penrose-p2' || spec.id === 'penrose-p3';
    return {
      ...base,
      category: 'multi-polygon',
      multiPolygonPreset: spec.id,
      tileSize: isPenrose ? 58 : 36,
      penroseGenerations: 4,
    };
  }

  // Escher: build deterministic canonical edge curves so interlocking geometry is visible
  const edgeCurves: Record<string, BezierAnchor[]> = {};
  const masterEdges = getEscherMasterEdges(spec.id);
  for (const edge of masterEdges) {
    const template = edge.ruleKind === 'C' ? CANONICAL_CURVE_C : CANONICAL_CURVE_FULL;
    edgeCurves[edge.curveKey] = template.map((a) => ({
      ...a,
      pos: { ...a.pos },
      inHandle: { ...a.inHandle },
      outHandle: { ...a.outHandle },
    }));
  }

  return {
    ...base,
    category: 'escher',
    escherPreset: spec.id,
    tileSize: spec.id === 'escher-multi-488' ? 42 : 46,
    escherEdgeCurves: edgeCurves,
  };
}

function getCacheKey(spec: ThumbnailPresetSpec): string {
  return `${spec.kind}:${spec.id}`;
}

function getOrComputeThumbnail(spec: ThumbnailPresetSpec): CachedThumbnail {
  const key = getCacheKey(spec);
  const cached = THUMBNAIL_CACHE.get(key);
  if (cached) return cached;

  const staticConfig = buildStaticConfig(spec);
  const tiling = resolveTiling(staticConfig, VIEW_BOUNDS);
  const slotMap = new Map(tiling.slots.map((s) => [s.id, s]));
  const slotIndexMap = new Map(tiling.slots.map((s, idx) => [s.id, idx]));

  const tiles: CachedTilePath[] = [];
  const motifs: CachedMotifPath[] = [];
  const guides: CachedGuideLine[] = [];

  for (const inst of tiling.instances) {
    const slot = slotMap.get(inst.slotId);
    if (!slot) continue;

    const rawOutline =
      slot.bezierOutline && slot.bezierOutline.length > 0
        ? sampleBezierPoints(slot.bezierOutline, true, 10)
        : slot.polygon;

    const worldPts = rawOutline.map((p) => applyMat(inst.transform, p));

    // Differentiate tiles in grayscale by slot index (for multi-slot) or alternating colorIndex
    const slotIdx = slotIndexMap.get(inst.slotId) ?? 0;
    const shadeIndex =
      tiling.slots.length > 1
        ? (slotIdx + (spec.kind === 'escher' ? inst.colorIndex : 0)) % GRAY_SHADES.length
        : (inst.colorIndex ?? 0) % GRAY_SHADES.length;

    tiles.push({
      d: pointsToSvgPath(worldPts),
      fill: GRAY_SHADES[shadeIndex],
    });

    if (spec.kind === 'wallpaper' && tiling.intraTileTransforms) {
      for (const sym of tiling.intraTileTransforms) {
        const combined = matMultiply(inst.transform, sym);
        const flagPts = WALLPAPER_FLAG_MOTIF.map((p) => applyMat(combined, p));
        motifs.push({ d: pointsToSvgPath(flagPts) });
      }
    }
  }

  if (spec.kind === 'wallpaper') {
    for (const g of tiling.guides) {
      if (g.type === 'mirror' || g.type === 'glide') {
        guides.push({
          x1: g.from.x,
          y1: g.from.y,
          x2: g.to.x,
          y2: g.to.y,
          dashed: g.type === 'glide',
        });
      }
    }
  }

  const result: CachedThumbnail = { tiles, motifs, guides };
  THUMBNAIL_CACHE.set(key, result);
  return result;
}

interface PresetThumbnailProps {
  spec: ThumbnailPresetSpec;
}

/**
 * Renders a static, cached grayscale SVG representation of a mesh preset.
 * Never reads live user parameters so cards remain consistent reference previews.
 */
export const PresetThumbnail: React.FC<PresetThumbnailProps> = React.memo(({ spec }) => {
  const thumb = useMemo(() => getOrComputeThumbnail(spec), [spec.kind, spec.id]);

  return (
    <svg
      className="preset-thumb-svg"
      viewBox="-68 -48 136 96"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect x="-68" y="-48" width="136" height="96" fill="#151821" />
      {thumb.tiles.map((t, idx) => (
        <path
          key={idx}
          d={t.d}
          fill={t.fill}
          stroke="#6b778d"
          strokeWidth={0.9}
          strokeLinejoin="round"
        />
      ))}
      {thumb.guides.map((g, idx) => (
        <line
          key={`g-${idx}`}
          x1={g.x1}
          y1={g.y1}
          x2={g.x2}
          y2={g.y2}
          stroke="#94a3b8"
          strokeOpacity={0.38}
          strokeWidth={0.8}
          strokeDasharray={g.dashed ? '2.5,2.5' : undefined}
        />
      ))}
      {thumb.motifs.map((m, idx) => (
        <path
          key={`m-${idx}`}
          d={m.d}
          fill="#cbd5e1"
          fillOpacity={0.55}
        />
      ))}
    </svg>
  );
});
