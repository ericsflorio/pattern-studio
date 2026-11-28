/**
 * Core data models for Pattern Studio.
 * Designed in Phase 1 with clean extension hooks for Phases 2–5
 * (layers, vector shapes, Bezier paths, Escher edge pairing, and bitmap round-trip).
 */

/** 2D point or vector (analogous to UnityEngine.Vector2). */
export interface Vec2 {
  x: number;
  y: number;
}

/**
 * 2D affine transformation matrix stored as 6 numbers:
 *   x' = a * x + c * y + tx
 *   y' = b * x + d * y + ty
 * Matches HTML5 Canvas `ctx.transform(a, b, c, d, tx, ty)` order directly!
 */
export interface Mat2D {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

/** Axis-aligned bounding rectangle in world coordinates. */
export interface Bounds2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** High-level pattern mode. */
export type PatternCategory = 'grid-symmetry' | 'multi-polygon';

/** All 9 base single-polygon lattice grid types. */
export type BaseGridType =
  | 'square'
  | 'rectangle'
  | 'brick-h'
  | 'brick-v'
  | 'rhombic'
  | 'parallelogram'
  | 'hex-pointy'
  | 'hex-flat'
  | 'triangular';

/** All 17 crystallographic 2D Wallpaper Groups. */
export type WallpaperGroupId =
  | 'p1'
  | 'p2'
  | 'pm'
  | 'pg'
  | 'cm'
  | 'pmm'
  | 'pmg'
  | 'pgg'
  | 'cmm'
  | 'p4'
  | 'p4m'
  | 'p4g'
  | 'p3'
  | 'p3m1'
  | 'p31m'
  | 'p6'
  | 'p6m';

/**
 * All 15 Multi-Polygon tiling presets:
 * - 8 Archimedean (semi-regular) tilings
 * - 5 Dual / Pentagonal / Classical Islamic tilings
 * - 2 Quasi-periodic Penrose tilings
 */
export type MultiPolygonPresetId =
  | 'arch-4-8-8'
  | 'arch-3-6-3-6'
  | 'arch-3-12-12'
  | 'arch-3-4-6-4'
  | 'arch-4-6-12'
  | 'arch-3-3-3-4-4'
  | 'arch-3-3-4-3-4'
  | 'arch-3-3-3-3-6'
  | 'cairo-pentagonal'
  | 'floret-pentagonal'
  | 'rhombille'
  | 'islamic-star-cross'
  | 'islamic-hex-star'
  | 'penrose-p3'
  | 'penrose-p2';

/** Per-cell transform override used in the 2x2 or 3x3 Custom Tile Matrix (Truchet-style patterns). */
export interface TileMatrixCell {
  rotationSteps: number;
  flipX: boolean;
  flipY: boolean;
}

/** Configuration for per-tile rotation/mirroring over a repeating 2x2 or 3x3 block. */
export interface TileMatrixConfig {
  enabled: boolean;
  size: 2 | 3;
  cells: TileMatrixCell[];
}

/** Built-in test motifs used in Phase 1 to verify symmetry, rotation, and seamless edge continuity. */
export type DemoMotifStyle = 'none' | 'directional' | 'rings' | 'botanical';

/** Complete user-editable configuration of the current pattern structure. */
export interface PatternConfig {
  category: PatternCategory;
  gridType: BaseGridType;
  wallpaperGroup: WallpaperGroupId;
  useWallpaperPreset: boolean;
  multiPolygonPreset: MultiPolygonPresetId;

  /** Base size / scale of the tile in world pixels (default 160). */
  tileSize: number;
  /** Height/width ratio for rectangular, brick, and parallelogram grids. */
  aspectRatio: number;
  /** Offset fraction (0..1) for brick-h / brick-v grids. */
  brickOffset: number;
  /** Shear / opening angle in degrees for rhombic and parallelogram grids. */
  shearAngleDeg: number;
  /** Subdivision depth (3..6) for quasi-periodic Penrose tilings. */
  penroseGenerations: number;

  tileMatrix: TileMatrixConfig;
  backgroundColor: string;
  /** Custom fill overrides keyed by TileSlot.id. */
  slotColors: Record<string, string>;

  /** Escher-style figure-ground alternating coloring across neighbor tiles. */
  alternatingColoring: boolean;
  alternatingPalette: string[];

  /** Phase 1 visual verification motif drawn inside tiles. */
  demoMotif: DemoMotifStyle;
}

/**
 * Editable polygon prototype inside a pattern.
 * Multi-polygon tilings expose 2 or 3 slots (e.g., Octagon + Square).
 * Extension hook: `layers` and `escherEdges` will attach here in Phases 2 & 3.
 */
export interface TileSlot {
  id: string;
  name: string;
  /** Vertices centered around the slot's own centroid (0, 0) in slot-local coordinates. */
  polygon: Vec2[];
  defaultFill: string;
  /** Future Phase 2+ hook for vector shapes, Bezier paths, and bitmaps. */
  layers?: unknown[];
}

/** A concrete placed copy of a TileSlot on the infinite canvas. */
export interface TileInstance {
  slotId: string;
  transform: Mat2D;
  /** True for the primary editable representative copy near the origin. */
  isPrimary: boolean;
  /** Index used by alternatingColoring to assign contrasting colors to neighbors. */
  colorIndex: number;
  cellCoords: { i: number; j: number; subIndex: number };
}

/** Visual guide overlay for mirror axes, glide-reflection axes, and rotation centers. */
export type SymmetryGuide =
  | { type: 'mirror' | 'glide'; from: Vec2; to: Vec2 }
  | { type: 'rotation'; center: Vec2; order: 2 | 3 | 4 | 6 };

/** Placement recipe inside a single periodic unit cell. */
export interface UnitCellPlacement {
  slotId: string;
  transform: Mat2D;
  colorIndex: number;
}

/** Output produced by the tiling resolver for a given config and viewport bounds. */
export interface TilingResult {
  slots: TileSlot[];
  instances: TileInstance[];
  guides: SymmetryGuide[];
  isPeriodic: boolean;
  basisU?: Vec2;
  basisV?: Vec2;
  unitCellPlacements?: UnitCellPlacement[];
  /**
   * Optional intra-cell symmetry transforms (used by the 17 Wallpaper Groups).
   * When present, motifs inside each cell are replicated through every transform in this array.
   */
  intraTileTransforms?: Mat2D[];
  /** Human-readable info badge about the active tiling. */
  description?: string;
}

/** Camera state for panning and zooming the 2D canvas. */
export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

/** Viewport display preferences. */
export interface ViewSettings {
  showGuides: boolean;
  /** Opacity (0..1) of surrounding neighbor tiles relative to the primary tile(s). */
  ghostOpacity: number;
  showSlotOutlines: boolean;
}
