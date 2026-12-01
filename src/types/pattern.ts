/**
 * Core data models for Pattern Studio.
 * Phase 1: Grids, 17 Wallpaper Groups, 15 Multi-Polygon Tilings.
 * Phase 2: Drawing Tools (Primitives, Bezier Paths, Freehand-to-Bezier),
 *          Layers, Global Linked Swatches, and Undo/Redo History.
 * Phase 3: M.C. Escher Mode (Paired Bezier Edges, Heesch Rules & Multi-Slot Escher).
 * Phase 4: Bitmap Layers, 1:1 Photoshop Auto-Alignment Metadata & Multi-Size PNG/SVG Export.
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
 * Matches HTML5 Canvas `ctx.transform(a, b, c, d, tx, ty)` order directly.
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
export type PatternCategory = 'grid-symmetry' | 'multi-polygon' | 'escher';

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

/** All 9 M.C. Escher edge-paired tessellation presets. */
export type EscherPresetId =
  | 'escher-sq-t'
  | 'escher-sq-g'
  | 'escher-sq-gg'
  | 'escher-sq-c'
  | 'escher-sq-c4'
  | 'escher-hex-c3'
  | 'escher-hex-t'
  | 'escher-tri-c6'
  | 'escher-multi-488';

/** Edge pairing transformation rule in Escher Mode. */
export type EscherRuleKind = 'T' | 'G' | 'C' | 'R';

/** Metadata + slot-local Bezier anchors for a single Escher tile edge (master or partner). */
export interface EscherEdgeGuide {
  /** Storage key `${presetId}:${edgeId}` used in config.escherEdgeCurves. */
  curveKey: string;
  edgeId: string;
  slotId: string;
  isMaster: boolean;
  ruleKind: EscherRuleKind;
  color: string;
  /** Base undeformed edge endpoints in owning slot-local coordinates. */
  start: Vec2;
  end: Vec2;
  /** True when ruleKind === 'C' (master spans u in [0..0.5], auto-rotated 180° onto [0.5..1]). */
  isHalfEdge: boolean;
  /** Mapped cubic Bezier anchors of this edge in slot-local coordinates. */
  anchorsSlot: BezierAnchor[];
}

/** Embedded PNG tEXt metadata written on Template/Art exports for 1:1 round-trip alignment. */
export interface PatternStudioPngMeta {
  version: 1;
  exportKind: 'slot-template' | 'slot-art' | 'seamless-repeat' | 'pattern-sheet';
  slotId?: string;
  slotBounds?: Bounds2D;
  bleedRatio?: number;
  tileSize: number;
  category: PatternCategory;
  presetId: string;
}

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

/** Built-in test motifs used to verify symmetry, rotation, and seamless edge continuity. */
export type DemoMotifStyle = 'none' | 'directional' | 'rings' | 'botanical';

/** Available editor tools across Phases 1–4. */
export type ActiveTool =
  | 'select'
  | 'node'
  | 'escher'
  | 'tile-rotate'
  | 'pan'
  | 'pen'
  | 'freehand'
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'star'
  | 'line';

/** Hybrid (Option C) per-tile internal rotation rule mode. */
export type TileRotationRuleMode =
  | 'none'
  | 'checker'
  | 'sequence'
  | 'matrix'
  | 'random-seed';

/** Structural repetition rule + sparse manual overrides for per-tile internal rotation. */
export interface TileRotationConfig {
  rule: TileRotationRuleMode;
  stepX: number;
  stepY: number;
  checkerStep: number;
  seed: number;
  allowRandomFlip: boolean;
  targetSlotId: 'all' | string;
  /** Sparse relative step overrides keyed by `${slotId}:${i},${j},${subIndex}`. */
  overrides: Record<string, number>;
}

/** Global linked color swatch. Editing its `hex` updates all linked layers in real time. */
export interface ColorSwatch {
  id: string;
  name: string;
  hex: string;
}

/** Geometric primitive shape types supported directly in Pattern Studio. */
export type PrimitiveKind =
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'star'
  | 'line';

/** Supported handle behavior modes for cubic Bezier anchor points. */
export type BezierNodeMode =
  | 'auto-corner'
  | 'free'
  | 'smooth-symmetric'
  | 'smooth-aligned'
  | 'auto-smooth';

/**
 * A single cubic Bezier anchor point.
 * `inHandle` and `outHandle` are stored as offsets RELATIVE to `pos`.
 */
export interface BezierAnchor {
  pos: Vec2;
  inHandle: Vec2;
  outHandle: Vec2;
  /** When true, dragging one handle mirrors the opposite handle smoothly. */
  symmetric: boolean;
  /** Explicit handle mode controlling corner/tangent behavior (optional for legacy saves). */
  mode?: BezierNodeMode;
}

/** Draggable base-polygon vertex handle exposed in Escher Mode. */
export interface EscherVertexHandle {
  slotId: string;
  vertexIndex: number;
  posSlot: Vec2;
  movable: boolean;
}

/** Local transform of a layer inside its owning TileSlot coordinate space. */
export interface LayerTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  /** Rotation in radians. */
  rotation: number;
}

/** Shared properties across all drawable layer types. */
export interface BaseLayer {
  id: string;
  slotId: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  transform: LayerTransform;
  fillEnabled: boolean;
  fillColor: string;
  fillSwatchId?: string | null;
  strokeEnabled: boolean;
  strokeColor: string;
  strokeSwatchId?: string | null;
  strokeWidth: number;
}

/** Geometric primitive layer (rectangle, ellipse, triangle, regular N-gon, star, line). */
export interface PrimitiveLayer extends BaseLayer {
  kind: 'primitive';
  primitive: PrimitiveKind;
  width: number;
  height: number;
  sides?: number;
  innerRadiusRatio?: number;
}

/** Editable cubic Bezier path layer (from Pen tool or Freehand-to-Bezier conversion). */
export interface PathLayer extends BaseLayer {
  kind: 'path';
  anchors: BezierAnchor[];
  closed: boolean;
}

/** Imported bitmap image layer (supports free external images & 1:1 auto-aligned Photoshop round-trip). */
export interface BitmapLayer extends BaseLayer {
  kind: 'bitmap';
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  /** World-unit width inside the TileSlot coordinate space. */
  width: number;
  /** World-unit height inside the TileSlot coordinate space. */
  height: number;
  /** True when aligned 1:1 with a Template/Bleed box for seamless round-trip. */
  autoAligned: boolean;
  bleedRatio?: number;
  fileName?: string;
}

/** Union of all drawable layer types. */
export type PatternLayer = PrimitiveLayer | PathLayer | BitmapLayer;

/** Complete user-editable configuration of the current pattern project. */
export interface PatternConfig {
  category: PatternCategory;
  gridType: BaseGridType;
  wallpaperGroup: WallpaperGroupId;
  useWallpaperPreset: boolean;
  multiPolygonPreset: MultiPolygonPresetId;

  /** Phase 3: Active M.C. Escher edge-paired preset. */
  escherPreset: EscherPresetId;
  /**
   * Phase 3: Master edge Bezier curves stored in normalized (u, v) edge space
   * keyed by `${presetId}:${edgeId}`.
   */
  escherEdgeCurves: Record<string, BezierAnchor[]>;
  /**
   * Base polygon vertices for movable Escher presets normalized by `tileSize`,
   * keyed by preset ID.
   */
  escherVertices?: Partial<Record<EscherPresetId, Vec2[]>>;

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
  /** Hybrid internal tile rotation rules + sparse individual overrides. */
  tileRotation: TileRotationConfig;
  /** Max lattice cells from origin in each direction (0 = infinite viewport range). */
  patternExtent: number;
  backgroundColor: string;
  /** Custom fill overrides keyed by TileSlot.id. */
  slotColors: Record<string, string>;

  /** Escher-style figure-ground alternating coloring across neighbor tiles. */
  alternatingColoring: boolean;
  alternatingColorCount: 2 | 3 | 4;
  alternatingPalette: string[];

  /** Built-in visual verification motif drawn inside tiles. */
  demoMotif: DemoMotifStyle;

  /** User-drawn vector & bitmap layers attached to specific TileSlots. */
  layers: PatternLayer[];
  /** Global linked color swatches. */
  swatches: ColorSwatch[];
  /** When false (default), shapes crossing tile edges wrap seamlessly into neighbors. */
  clipToSlot: boolean;
  /** Default bleed ratio (e.g. 0.15 = 15%) for Photoshop Template exports & fallback 1:1 reimport. */
  exportBleedRatio: number;
}

/**
 * Editable polygon prototype inside a pattern.
 * Multi-polygon tilings expose 2 or 3 slots (e.g., Octagon + Square).
 */
export interface TileSlot {
  id: string;
  name: string;
  /** Vertices centered around the base polygon's centroid (0, 0) in slot-local coordinates. */
  polygon: Vec2[];
  /** Optional smooth Bezier boundary used by Escher Mode tiles. */
  bezierOutline?: BezierAnchor[];
  defaultFill: string;
  /** Cyclic rotational symmetry order (1 = asymmetric, 2 = 180°, 4 = 90°, 6 = 60°, etc.). */
  rotationalSymmetry?: number;
  /** Whether mirroring around slot-local X / Y axes preserves the boundary polygon. */
  mirrorSymmetry?: { x: boolean; y: boolean };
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
  /** Stable identifier `${slotId}:${i},${j},${subIndex}` for sparse per-tile overrides. */
  instanceKey?: string;
  /** Optional local rotation/flip applied ONLY to internal artwork (preserving slot borders). */
  contentTransform?: Mat2D;
  /** Effective discrete rotation step index applied to this instance's internal artwork. */
  rotationSteps?: number;
  /** True when this instance has an active manual click override on top of the base rule. */
  hasManualOverride?: boolean;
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
  /** Effective repeat period when periodic rotation rules expand the fundamental cell. */
  repeatBasisU?: Vec2;
  repeatBasisV?: Vec2;
  unitCellPlacements?: UnitCellPlacement[];
  /**
   * Optional intra-cell symmetry transforms (used by the 17 Wallpaper Groups).
   * When present, motifs and layers inside each cell are replicated through every transform.
   */
  intraTileTransforms?: Mat2D[];
  /** Phase 3: Escher master/partner edge guides on primary tiles. */
  escherEdgeGuides?: EscherEdgeGuide[];
  /** Movable/fixed base-polygon vertex handles on the primary Escher tile. */
  escherVertexHandles?: EscherVertexHandle[];
  /** Human-readable info badge about the active tiling. */
  description?: string;
}

/** Camera state for panning and zooming the 2D canvas. */
export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

/** Visual value/contrast diagnostic filter mode. */
export type ValueCheckMode = 'off' | 'grayscale' | 'silhouette';

/** Viewport display preferences. */
export interface ViewSettings {
  showGuides: boolean;
  /** Opacity (0..1) of surrounding neighbor tiles relative to the primary tile(s). */
  ghostOpacity: number;
  showSlotOutlines: boolean;
  /** Smart snapping to tile center, vertices, and edge midpoints. */
  snapEnabled: boolean;
  /** Side-by-side Split View (close-up editor + panoramic macro preview). */
  splitView: boolean;
  /** Value / silhouette diagnostic filter for checking figure-ground balance. */
  valueCheckMode: ValueCheckMode;
}

/** Saved project entry stored in the internal IndexedDB library. */
export interface SavedProjectRecord {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  thumbnailDataUrl: string;
  categoryLabel: string;
  layerCount: number;
  config: PatternConfig;
}

/** Continuous autosave draft stored in IndexedDB so work survives accidental tab closes. */
export interface AutosaveDraft {
  id: 'current-draft';
  projectId: string | null;
  projectName: string;
  updatedAt: number;
  config: PatternConfig;
}
