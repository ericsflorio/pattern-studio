import type {
  CameraState,
  DemoMotifStyle,
  Mat2D,
  PatternConfig,
  SymmetryGuide,
  TileInstance,
  TileSlot,
  TilingResult,
  Vec2,
  ViewSettings,
} from '../types/pattern.ts';
import { matIdentity } from './math2d.ts';

export interface RenderOptions {
  width: number;
  height: number;
  dpr: number;
  config: PatternConfig;
  tiling: TilingResult;
  camera: CameraState;
  view: ViewSettings;
  selectedSlotId: string;
}

/** Traces a closed polygon path on a 2D Canvas context. */
function tracePolygon(ctx: CanvasRenderingContext2D, pts: readonly Vec2[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

/**
 * Draws the built-in Phase 1 test motif inside a tile slot.
 * Helps verify rotation, mirror orientation, and seamless continuity across tile edges.
 */
function drawDemoMotif(
  ctx: CanvasRenderingContext2D,
  slot: TileSlot,
  motif: DemoMotifStyle,
  scale: number
): void {
  if (motif === 'none') return;

  if (motif === 'directional') {
    // Asymmetric arrow + offset dot so every rotation and mirror is immediately obvious
    ctx.save();
    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = Math.max(1.5, scale * 0.02);

    ctx.beginPath();
    ctx.moveTo(0, -scale * 0.24);
    ctx.lineTo(scale * 0.14, scale * 0.12);
    ctx.lineTo(0, scale * 0.04);
    ctx.lineTo(-scale * 0.14, scale * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Small side accent dot to reveal chirality (handedness / reflection)
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(scale * 0.15, -scale * 0.08, scale * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (motif === 'rings') {
    // Concentric rings + edge-crossing arcs to test seamless border continuity
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = Math.max(1.5, scale * 0.025);

    ctx.beginPath();
    ctx.arc(0, 0, scale * 0.18, 0, Math.PI * 2);
    ctx.stroke();

    // Small semicircles centered on each polygon vertex to check vertex alignment
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
    for (const v of slot.polygon) {
      ctx.beginPath();
      ctx.arc(v.x, v.y, scale * 0.14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (motif === 'botanical') {
    // Sweeping asymmetric leaf curve + stem that flows toward edges
    ctx.save();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.72)';
    ctx.strokeStyle = 'rgba(236, 253, 245, 0.85)';
    ctx.lineWidth = Math.max(1.5, scale * 0.02);

    ctx.beginPath();
    ctx.moveTo(-scale * 0.16, scale * 0.16);
    ctx.quadraticCurveTo(-scale * 0.05, -scale * 0.22, scale * 0.2, -scale * 0.14);
    ctx.quadraticCurveTo(scale * 0.1, scale * 0.14, -scale * 0.16, scale * 0.16);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(scale * 0.1, -scale * 0.18, scale * 0.04, 0, Math.PI * 2);
    ctx.fillStyle = '#f472b6';
    ctx.fill();
    ctx.restore();
  }
}

/** Estimates a good visual scale for motifs inside a polygon. */
function estimateSlotRadius(pts: readonly Vec2[]): number {
  let maxD = 20;
  for (const p of pts) {
    const d = Math.hypot(p.x, p.y);
    if (d > maxD) maxD = d;
  }
  return maxD;
}

/** Draws mirror lines, glide lines, and rotation centers over the primary cell. */
function drawSymmetryGuides(
  ctx: CanvasRenderingContext2D,
  guides: readonly SymmetryGuide[],
  zoom: number
): void {
  const invZ = 1 / Math.max(0.15, zoom);

  for (const g of guides) {
    if (g.type === 'mirror' || g.type === 'glide') {
      ctx.save();
      ctx.strokeStyle = g.type === 'mirror' ? '#22d3ee' : '#f59e0b';
      ctx.lineWidth = 1.75 * invZ;
      if (g.type === 'glide') {
        ctx.setLineDash([6 * invZ, 5 * invZ]);
      }
      ctx.beginPath();
      ctx.moveTo(g.from.x, g.from.y);
      ctx.lineTo(g.to.x, g.to.y);
      ctx.stroke();
      ctx.restore();
    } else if (g.type === 'rotation') {
      const r = 5.5 * invZ;
      ctx.save();
      ctx.translate(g.center.x, g.center.y);
      ctx.fillStyle = g.order >= 4 ? '#f472b6' : '#a78bfa';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2 * invZ;

      ctx.beginPath();
      if (g.order === 2) {
        // Diamond
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.75, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r * 0.75, 0);
      } else {
        const sides = g.order;
        for (let k = 0; k < sides; k++) {
          const ang = (k * 2 * Math.PI) / sides - Math.PI / 2;
          const x = r * Math.cos(ang);
          const y = r * Math.sin(ang);
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** Main HTML5 Canvas 2D render pass for Pattern Studio. */
export function renderPatternCanvas(
  ctx: CanvasRenderingContext2D,
  opts: RenderOptions
): void {
  const { width, height, dpr, config, tiling, camera, view, selectedSlotId } = opts;

  ctx.save();
  ctx.scale(dpr, dpr);

  // 1. Background fill
  ctx.fillStyle = config.backgroundColor;
  ctx.fillRect(0, 0, width, height);

  // 2. Apply world-to-screen camera transform
  ctx.translate(width / 2 + camera.x, height / 2 + camera.y);
  ctx.scale(camera.zoom, camera.zoom);

  const slotMap = new Map<string, TileSlot>();
  const slotRadiusMap = new Map<string, number>();
  for (const slot of tiling.slots) {
    slotMap.set(slot.id, slot);
    slotRadiusMap.set(slot.id, estimateSlotRadius(slot.polygon));
  }

  const intraTransforms: readonly Mat2D[] =
    tiling.intraTileTransforms && tiling.intraTileTransforms.length > 0
      ? tiling.intraTileTransforms
      : [matIdentity()];

  const drawSingleInstance = (inst: TileInstance, outlineOnly: boolean) => {
    const slot = slotMap.get(inst.slotId);
    if (!slot) return;

    ctx.save();
    ctx.transform(
      inst.transform.a,
      inst.transform.b,
      inst.transform.c,
      inst.transform.d,
      inst.transform.tx,
      inst.transform.ty
    );

    if (!outlineOnly) {
      const alpha = inst.isPrimary ? 1 : view.ghostOpacity;
      ctx.globalAlpha = alpha;

      const fill = config.alternatingColoring
        ? config.alternatingPalette[
            ((inst.colorIndex % config.alternatingPalette.length) +
              config.alternatingPalette.length) %
              config.alternatingPalette.length
          ]
        : (config.slotColors[slot.id] ?? slot.defaultFill);

      tracePolygon(ctx, slot.polygon);
      ctx.fillStyle = fill;
      ctx.fill();

      // Draw demo motif clipped inside tile boundaries (supports wallpaper intra-cell symmetries)
      if (config.demoMotif !== 'none' && alpha > 0.01) {
        ctx.save();
        tracePolygon(ctx, slot.polygon);
        ctx.clip();

        const radius = slotRadiusMap.get(slot.id) ?? 60;
        const motifScale =
          intraTransforms.length > 1 ? radius * 0.65 : radius * 0.95;

        for (const sym of intraTransforms) {
          ctx.save();
          ctx.transform(sym.a, sym.b, sym.c, sym.d, sym.tx, sym.ty);
          // Offset slightly inside fundamental domain when using wallpaper symmetries
          if (intraTransforms.length > 1) {
            ctx.translate(radius * 0.28, -radius * 0.14);
          }
          drawDemoMotif(ctx, slot, config.demoMotif, motifScale);
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // Tile polygon edges
    if (view.showGuides || view.showSlotOutlines) {
      tracePolygon(ctx, slot.polygon);
      if (inst.isPrimary) {
        const isSelected = inst.slotId === selectedSlotId;
        ctx.globalAlpha = 1;
        ctx.strokeStyle = isSelected ? '#38bdf8' : 'rgba(148, 163, 184, 0.85)';
        ctx.lineWidth = (isSelected ? 2.4 : 1.5) / Math.max(0.2, camera.zoom);
        if (!isSelected) {
          ctx.setLineDash([5 / camera.zoom, 4 / camera.zoom]);
        }
        ctx.stroke();
      } else if (view.showGuides) {
        ctx.globalAlpha = Math.max(0.2, view.ghostOpacity * 0.6);
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
        ctx.lineWidth = 1 / Math.max(0.2, camera.zoom);
        ctx.stroke();
      }
    }

    ctx.restore();
  };

  // Pass 1: Non-primary tiles first so primary highlight borders render cleanly on top
  for (const inst of tiling.instances) {
    if (!inst.isPrimary) {
      drawSingleInstance(inst, false);
    }
  }
  // Pass 2: Primary tiles
  for (const inst of tiling.instances) {
    if (inst.isPrimary) {
      drawSingleInstance(inst, false);
    }
  }

  // 3. Symmetry guides (mirror axes, glides, rotation centers)
  if (view.showGuides && tiling.guides.length > 0) {
    drawSymmetryGuides(ctx, tiling.guides, camera.zoom);
  }

  ctx.restore();
}
