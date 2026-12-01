import { renderPatternCanvas } from '../engine/canvasRenderer.ts';
import { ensureBitmapsLoaded } from '../engine/imageCache.ts';
import { matIdentity, polygonBounds } from '../engine/math2d.ts';
import { resolveTiling } from '../engine/tilingResolver.ts';
import type {
  Bounds2D,
  PatternConfig,
  PatternStudioPngMeta,
  TileSlot,
  Vec2,
} from '../types/pattern.ts';
import { injectPatternStudioMeta } from './pngMetadata.ts';

/** Computes the bounding box of a TileSlot expanded by `bleedRatio` (for Photoshop round-trip). */
export function computeSlotExportBox(slot: TileSlot, bleedRatio: number): Bounds2D {
  const tight = polygonBounds(slot.polygon);
  const w = tight.maxX - tight.minX;
  const h = tight.maxY - tight.minY;
  const pad = Math.max(w, h) * Math.max(0, bleedRatio);
  return {
    minX: tight.minX - pad,
    minY: tight.minY - pad,
    maxX: tight.maxX + pad,
    maxY: tight.maxY + pad,
  };
}

/**
 * Computes the minimal axis-aligned rectangular seamless repeat period (width, height)
 * for any 2D Bravais lattice (basisU, basisV) — works for orthogonal, brick, hex,
 * triangular, Archimedean, Cairo, Floret, and Escher lattices!
 */
export function computeMinimalRectangularRepeat(
  basisU: Vec2,
  basisV: Vec2
): { width: number; height: number; exact: boolean } {
  const scale = Math.max(
    Math.hypot(basisU.x, basisU.y),
    Math.hypot(basisV.x, basisV.y),
    1
  );
  const tol = 1e-4 * scale;

  let minWidth = Infinity;
  let minHeight = Infinity;

  for (let a = -12; a <= 12; a++) {
    for (let b = -12; b <= 12; b++) {
      if (a === 0 && b === 0) continue;
      const vx = a * basisU.x + b * basisV.x;
      const vy = a * basisU.y + b * basisV.y;

      if (Math.abs(vy) <= tol) {
        const w = Math.abs(vx);
        if (w > tol && w < minWidth) {
          minWidth = w;
        }
      }
      if (Math.abs(vx) <= tol) {
        const h = Math.abs(vy);
        if (h > tol && h < minHeight) {
          minHeight = h;
        }
      }
    }
  }

  if (Number.isFinite(minWidth) && Number.isFinite(minHeight)) {
    return { width: minWidth, height: minHeight, exact: true };
  }

  return {
    width: Math.max(10, Math.abs(basisU.x) + Math.abs(basisV.x)),
    height: Math.max(10, Math.abs(basisU.y) + Math.abs(basisV.y)),
    exact: false,
  };
}

/** Returns the active preset identifier for metadata tagging. */
export function getActivePresetId(config: PatternConfig): string {
  if (config.category === 'escher') return config.escherPreset;
  if (config.category === 'multi-polygon') return config.multiPolygonPreset;
  return config.useWallpaperPreset ? config.wallpaperGroup : config.gridType;
}

/** Renders a full multi-resolution Pattern Sheet composition onto an offscreen canvas. */
export async function renderPatternSheetToCanvas(
  config: PatternConfig,
  widthPx: number,
  heightPx: number,
  scale: number,
  transparentBg: boolean,
  showGuides: boolean
): Promise<HTMLCanvasElement> {
  await ensureBitmapsLoaded(config.layers);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(16, Math.round(widthPx));
  canvas.height = Math.max(16, Math.round(heightPx));
  const ctx = canvas.getContext('2d')!;

  const zoom = Math.max(0.1, scale);
  const halfW = canvas.width / (2 * zoom);
  const halfH = canvas.height / (2 * zoom);

  const tiling = resolveTiling(
    config,
    {
      minX: -halfW,
      minY: -halfH,
      maxX: halfW,
      maxY: halfH,
    },
    { ignoreExtent: true }
  );

  renderPatternCanvas(ctx, {
    width: canvas.width,
    height: canvas.height,
    dpr: 1,
    config,
    tiling,
    camera: { x: 0, y: 0, zoom },
    view: {
      showGuides,
      ghostOpacity: 1,
      showSlotOutlines: showGuides,
      snapEnabled: false,
      splitView: false,
      valueCheckMode: 'off',
    },
    selectedSlotId: tiling.slots[0]?.id ?? 'slot-a',
    transparentBackground: transparentBg,
  });

  return canvas;
}

/** Renders an exact minimal rectangular seamless repeat tile ready for Photoshop Define Pattern. */
export async function renderSeamlessRepeatToCanvas(
  config: PatternConfig,
  targetWidthPx: number,
  transparentBg: boolean
): Promise<{
  canvas: HTMLCanvasElement;
  widthPx: number;
  heightPx: number;
  exact: boolean;
}> {
  await ensureBitmapsLoaded(config.layers);

  const probe = resolveTiling(
    config,
    {
      minX: -200,
      minY: -200,
      maxX: 200,
      maxY: 200,
    },
    { ignoreExtent: true }
  );

  const basisU = probe.repeatBasisU ?? probe.basisU ?? { x: config.tileSize, y: 0 };
  const basisV = probe.repeatBasisV ?? probe.basisV ?? { x: 0, y: config.tileSize };
  const repeat = computeMinimalRectangularRepeat(basisU, basisV);

  const widthPx = Math.max(16, Math.round(targetWidthPx));
  const zoom = widthPx / repeat.width;
  const heightPx = Math.max(16, Math.round(repeat.height * zoom));

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d')!;

  const padW = repeat.width * 1.25;
  const padH = repeat.height * 1.25;
  const tiling = resolveTiling(
    config,
    {
      minX: -padW,
      minY: -padH,
      maxX: padW,
      maxY: padH,
    },
    { ignoreExtent: true }
  );

  renderPatternCanvas(ctx, {
    width: widthPx,
    height: heightPx,
    dpr: 1,
    config,
    tiling,
    camera: { x: 0, y: 0, zoom },
    view: {
      showGuides: false,
      ghostOpacity: 1,
      showSlotOutlines: false,
      snapEnabled: false,
      splitView: false,
      valueCheckMode: 'off',
    },
    selectedSlotId: tiling.slots[0]?.id ?? 'slot-a',
    transparentBackground: transparentBg,
  });

  return { canvas, widthPx, heightPx, exact: repeat.exact };
}

export interface SlotTemplateExportOptions {
  includeTileFill: boolean;
  includeArtwork: boolean;
  includeGuideOutline: boolean;
  includeNeighborGuides: boolean;
  transparentBg: boolean;
}

/**
 * Renders a single TileSlot in its canonical upright slot-local coordinate space
 * with bleed margin and embedded PatternStudioPngMeta for 1:1 Photoshop round-trip.
 */
export async function renderSlotTemplateToCanvas(
  config: PatternConfig,
  slotId: string,
  longestSidePx: number,
  bleedRatio: number,
  options: SlotTemplateExportOptions
): Promise<{ canvas: HTMLCanvasElement; meta: PatternStudioPngMeta }> {
  await ensureBitmapsLoaded(config.layers);

  const probe = resolveTiling(config, {
    minX: -400,
    minY: -400,
    maxX: 400,
    maxY: 400,
  });

  const slot = probe.slots.find((s) => s.id === slotId) ?? probe.slots[0];
  const box = computeSlotExportBox(slot, bleedRatio);
  const boxW = box.maxX - box.minX;
  const boxH = box.maxY - box.minY;
  const maxDim = Math.max(boxW, boxH, 1);
  const zoom = Math.max(64, longestSidePx) / maxDim;

  const widthPx = Math.max(32, Math.round(boxW * zoom));
  const heightPx = Math.max(32, Math.round(boxH * zoom));

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d')!;

  const cx = (box.minX + box.maxX) * 0.5;
  const cy = (box.minY + box.maxY) * 0.5;

  // Render slot artwork in canonical slot-local upright space
  const slotOnlyConfig: PatternConfig = {
    ...config,
    demoMotif: 'none',
    layers: options.includeArtwork
      ? config.layers.filter((l) => l.slotId === slot.id)
      : [],
  };

  const singleSlotTiling = {
    slots: [slot],
    instances: [
      {
        slotId: slot.id,
        transform: matIdentity(),
        isPrimary: true,
        colorIndex: 0,
        cellCoords: { i: 0, j: 0, subIndex: 0 },
      },
    ],
    guides: [],
    isPeriodic: true,
    intraTileTransforms: probe.intraTileTransforms,
  };

  renderPatternCanvas(ctx, {
    width: widthPx,
    height: heightPx,
    dpr: 1,
    config: slotOnlyConfig,
    tiling: singleSlotTiling,
    camera: { x: -cx * zoom, y: -cy * zoom, zoom },
    view: {
      showGuides: false,
      ghostOpacity: 1,
      showSlotOutlines: false,
      snapEnabled: false,
      splitView: false,
      valueCheckMode: 'off',
    },
    selectedSlotId: slot.id,
    transparentBackground: options.transparentBg,
    skipTileFills: !options.includeTileFill,
  });

  // Draw crisp Photoshop guide overlays on top (slot boundary, bleed ticks, crosshair)
  ctx.save();
  ctx.translate(widthPx * 0.5 - cx * zoom, heightPx * 0.5 - cy * zoom);
  ctx.scale(zoom, zoom);
  const invZ = 1 / zoom;

  if (options.includeNeighborGuides) {
    // Draw subtle bleed reference frame showing the outer bleed limit
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.5 * invZ;
    ctx.setLineDash([6 * invZ, 6 * invZ]);
    ctx.strokeRect(
      box.minX + 2 * invZ,
      box.minY + 2 * invZ,
      boxW - 4 * invZ,
      boxH - 4 * invZ
    );
  }

  if (options.includeGuideOutline) {
    // High-contrast dual-stroke dashed outline so it is visible on light or dark Photoshop backgrounds
    const traceBoundary = () => {
      ctx.beginPath();
      if (slot.bezierOutline && slot.bezierOutline.length >= 3) {
        const anchors = slot.bezierOutline;
        ctx.moveTo(anchors[0].pos.x, anchors[0].pos.y);
        for (let i = 0; i < anchors.length; i++) {
          const a0 = anchors[i];
          const a1 = anchors[(i + 1) % anchors.length];
          ctx.bezierCurveTo(
            a0.pos.x + a0.outHandle.x,
            a0.pos.y + a0.outHandle.y,
            a1.pos.x + a1.inHandle.x,
            a1.pos.y + a1.inHandle.y,
            a1.pos.x,
            a1.pos.y
          );
        }
      } else {
        ctx.moveTo(slot.polygon[0].x, slot.polygon[0].y);
        for (let i = 1; i < slot.polygon.length; i++) {
          ctx.lineTo(slot.polygon[i].x, slot.polygon[i].y);
        }
      }
      ctx.closePath();
    };

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.lineWidth = 3.5 * invZ;
    traceBoundary();
    ctx.stroke();

    ctx.setLineDash([8 * invZ, 6 * invZ]);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2 * invZ;
    traceBoundary();
    ctx.stroke();

    // Center registration crosshair at (0, 0)
    const cross = 10 * invZ;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6 * invZ;
    ctx.beginPath();
    ctx.moveTo(-cross, 0);
    ctx.lineTo(cross, 0);
    ctx.moveTo(0, -cross);
    ctx.lineTo(0, cross);
    ctx.stroke();
  }

  ctx.restore();

  const meta: PatternStudioPngMeta = {
    version: 1,
    exportKind: 'slot-template',
    slotId: slot.id,
    slotBounds: box,
    bleedRatio,
    tileSize: config.tileSize,
    category: config.category,
    presetId: getActivePresetId(config),
  };

  return { canvas, meta };
}

/** Converts an HTMLCanvasElement to PNG bytes, optionally injecting PatternStudioMeta. */
export async function canvasToPngBytes(
  canvas: HTMLCanvasElement,
  meta?: PatternStudioPngMeta
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))),
      'image/png'
    );
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return meta ? injectPatternStudioMeta(bytes, meta) : bytes;
}

/** Triggers a browser file download for binary or text export data. */
export function downloadExportFile(
  data: Uint8Array | string,
  filename: string,
  mimeType: string
): void {
  const blobPart: BlobPart =
    typeof data === 'string'
      ? data
      : new Uint8Array(data).buffer;
  const blob = new Blob([blobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
