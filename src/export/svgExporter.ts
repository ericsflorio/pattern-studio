import {
  getLayerTransformMatrix,
  resolveLayerColor,
  samplePrimitivePoints,
} from '../engine/bezierUtils.ts';
import { matIdentity, matMultiply } from '../engine/math2d.ts';
import { resolveTiling } from '../engine/tilingResolver.ts';
import type {
  BezierAnchor,
  ColorSwatch,
  Mat2D,
  PatternConfig,
  PatternLayer,
  TileSlot,
  Vec2,
} from '../types/pattern.ts';
import {
  computeMinimalRectangularRepeat,
  computeSlotExportBox,
} from './pngExporter.ts';

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(3).replace(/\.?0+$/, '') : '0';
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function matToSvgAttr(m: Mat2D): string {
  return `matrix(${fmt(m.a)} ${fmt(m.b)} ${fmt(m.c)} ${fmt(m.d)} ${fmt(m.tx)} ${fmt(m.ty)})`;
}

/** Converts cubic Bezier anchors into an SVG path `d` attribute string. */
export function bezierAnchorsToSvgPath(
  anchors: readonly BezierAnchor[],
  closed: boolean
): string {
  if (anchors.length === 0) return '';
  const parts: string[] = [`M ${fmt(anchors[0].pos.x)} ${fmt(anchors[0].pos.y)}`];
  const segCount = closed ? anchors.length : anchors.length - 1;

  for (let i = 0; i < segCount; i++) {
    const a0 = anchors[i];
    const a1 = anchors[(i + 1) % anchors.length];
    const c1x = a0.pos.x + a0.outHandle.x;
    const c1y = a0.pos.y + a0.outHandle.y;
    const c2x = a1.pos.x + a1.inHandle.x;
    const c2y = a1.pos.y + a1.inHandle.y;
    parts.push(
      `C ${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(a1.pos.x)} ${fmt(a1.pos.y)}`
    );
  }
  if (closed && anchors.length >= 2) {
    parts.push('Z');
  }
  return parts.join(' ');
}

/** Converts a closed polygon into an SVG path `d` attribute string. */
export function polygonToSvgPath(pts: readonly Vec2[]): string {
  if (pts.length === 0) return '';
  const parts = [`M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`];
  for (let i = 1; i < pts.length; i++) {
    parts.push(`L ${fmt(pts[i].x)} ${fmt(pts[i].y)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

function slotOutlineToSvgPath(slot: TileSlot): string {
  if (slot.bezierOutline && slot.bezierOutline.length >= 3) {
    return bezierAnchorsToSvgPath(slot.bezierOutline, true);
  }
  return polygonToSvgPath(slot.polygon);
}

/** Serializes a single PatternLayer into an SVG element string. */
export function layerToSvgElement(
  layer: PatternLayer,
  swatches: readonly ColorSwatch[]
): string {
  const mat = getLayerTransformMatrix(layer.transform);
  const opacityAttr = layer.opacity < 0.999 ? ` opacity="${fmt(layer.opacity)}"` : '';
  const transformAttr = `transform="${matToSvgAttr(mat)}"`;

  if (layer.kind === 'bitmap') {
    const hw = layer.width * 0.5;
    const hh = layer.height * 0.5;
    return `<image href="${escapeXml(layer.dataUrl)}" x="${fmt(-hw)}" y="${fmt(-hh)}" width="${fmt(layer.width)}" height="${fmt(layer.height)}" ${transformAttr}${opacityAttr} />`;
  }

  const fill =
    layer.fillEnabled && !(layer.kind === 'primitive' && layer.primitive === 'line')
      ? resolveLayerColor(layer.fillColor, layer.fillSwatchId, swatches)
      : 'none';

  const strokeAttrs =
    layer.strokeEnabled && layer.strokeWidth > 0
      ? ` stroke="${resolveLayerColor(layer.strokeColor, layer.strokeSwatchId, swatches)}" stroke-width="${fmt(layer.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"`
      : ' stroke="none"';

  if (layer.kind === 'primitive') {
    if (layer.primitive === 'rect') {
      return `<rect x="${fmt(-layer.width * 0.5)}" y="${fmt(-layer.height * 0.5)}" width="${fmt(layer.width)}" height="${fmt(layer.height)}" fill="${fill}"${strokeAttrs} ${transformAttr}${opacityAttr} />`;
    }
    if (layer.primitive === 'ellipse') {
      return `<ellipse cx="0" cy="0" rx="${fmt(Math.abs(layer.width) * 0.5)}" ry="${fmt(Math.abs(layer.height) * 0.5)}" fill="${fill}"${strokeAttrs} ${transformAttr}${opacityAttr} />`;
    }
    const pts = samplePrimitivePoints(layer);
    const d =
      layer.primitive === 'line'
        ? `M ${fmt(pts[0].x)} ${fmt(pts[0].y)} L ${fmt(pts[1].x)} ${fmt(pts[1].y)}`
        : polygonToSvgPath(pts);
    return `<path d="${d}" fill="${fill}"${strokeAttrs} ${transformAttr}${opacityAttr} />`;
  }

  const d = bezierAnchorsToSvgPath(layer.anchors, layer.closed);
  return `<path d="${d}" fill="${fill}"${strokeAttrs} ${transformAttr}${opacityAttr} />`;
}

export interface SvgExportOptions {
  mode: 'pattern-sheet' | 'seamless-repeat' | 'slot-template';
  width: number;
  height: number;
  scale?: number;
  slotId?: string;
  bleedRatio?: number;
  transparentBg?: boolean;
  includeGuides?: boolean;
}

/**
 * Exports the pattern (vector shapes, Bezier curves, Escher silhouettes, and tile fills)
 * as a clean, Illustrator-ready SVG 1.1 document.
 */
export function exportPatternToSvg(
  config: PatternConfig,
  options: SvgExportOptions
): string {
  const width = Math.max(16, Math.round(options.width));
  let height = Math.max(16, Math.round(options.height));

  if (options.mode === 'slot-template') {
    const probe = resolveTiling(config, { minX: -400, minY: -400, maxX: 400, maxY: 400 });
    const slot =
      probe.slots.find((s) => s.id === options.slotId) ?? probe.slots[0];
    const box = computeSlotExportBox(slot, options.bleedRatio ?? config.exportBleedRatio);
    const boxW = box.maxX - box.minX;
    const boxH = box.maxY - box.minY;
    const zoom = width / Math.max(boxW, boxH, 1);
    const svgW = Math.max(16, Math.round(boxW * zoom));
    const svgH = Math.max(16, Math.round(boxH * zoom));

    const slotLayers = config.layers.filter((l) => l.visible && l.slotId === slot.id);
    const intra =
      probe.intraTileTransforms && probe.intraTileTransforms.length > 0
        ? probe.intraTileTransforms
        : [matIdentity()];

    const fill = config.slotColors[slot.id] ?? slot.defaultFill;
    const dSlot = slotOutlineToSvgPath(slot);

    const layerXml: string[] = [];
    for (const sym of intra) {
      const inner = slotLayers
        .map((l) => layerToSvgElement(l, config.swatches))
        .join('\n      ');
      if (inner) {
        layerXml.push(`    <g transform="${matToSvgAttr(sym)}">\n      ${inner}\n    </g>`);
      }
    }

    const bgRect = options.transparentBg
      ? ''
      : `\n  <rect x="${fmt(box.minX)}" y="${fmt(box.minY)}" width="${fmt(boxW)}" height="${fmt(boxH)}" fill="${config.backgroundColor}" />`;

    const guideXml = options.includeGuides
      ? `\n  <g id="guides">\n    <path d="${dSlot}" fill="none" stroke="#38bdf8" stroke-width="${fmt(2 / zoom)}" stroke-dasharray="${fmt(6 / zoom)} ${fmt(4 / zoom)}" />\n  </g>`
      : '';

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="${fmt(box.minX)} ${fmt(box.minY)} ${fmt(boxW)} ${fmt(boxH)}">${bgRect}
  <g id="tile-fills">
    <path d="${dSlot}" fill="${fill}" />
  </g>
  <g id="layers">
${layerXml.join('\n')}
  </g>${guideXml}
</svg>`;
  }

  let viewMinX: number;
  let viewMinY: number;
  let viewW: number;
  let viewH: number;

  if (options.mode === 'seamless-repeat') {
    const probe = resolveTiling(
      config,
      { minX: -200, minY: -200, maxX: 200, maxY: 200 },
      { ignoreExtent: true }
    );
    const basisU = probe.repeatBasisU ?? probe.basisU ?? { x: config.tileSize, y: 0 };
    const basisV = probe.repeatBasisV ?? probe.basisV ?? { x: 0, y: config.tileSize };
    const repeat = computeMinimalRectangularRepeat(basisU, basisV);
    const zoom = width / repeat.width;
    height = Math.max(16, Math.round(repeat.height * zoom));
    viewW = repeat.width;
    viewH = repeat.height;
    viewMinX = -viewW * 0.5;
    viewMinY = -viewH * 0.5;
  } else {
    const zoom = Math.max(0.1, options.scale ?? 1);
    viewW = width / zoom;
    viewH = height / zoom;
    viewMinX = -viewW * 0.5;
    viewMinY = -viewH * 0.5;
  }

  const tiling = resolveTiling(
    config,
    {
      minX: viewMinX - viewW * 0.25,
      minY: viewMinY - viewH * 0.25,
      maxX: viewMinX + viewW * 1.25,
      maxY: viewMinY + viewH * 1.25,
    },
    { ignoreExtent: true }
  );

  const slotMap = new Map(tiling.slots.map((s) => [s.id, s]));
  const paletteLen = Math.max(
    1,
    Math.min(config.alternatingColorCount ?? 4, config.alternatingPalette.length)
  );
  const intra =
    tiling.intraTileTransforms && tiling.intraTileTransforms.length > 0
      ? tiling.intraTileTransforms
      : [matIdentity()];

  const fillPaths: string[] = [];
  const layerGroups: string[] = [];
  const guidePaths: string[] = [];
  const clipDefs: string[] = [];

  tiling.instances.forEach((inst, instIdx) => {
    const slot = slotMap.get(inst.slotId);
    if (!slot) return;
    const dSlot = slotOutlineToSvgPath(slot);
    const fill = config.alternatingColoring
      ? config.alternatingPalette[
          ((inst.colorIndex % paletteLen) + paletteLen) % paletteLen
        ]
      : (config.slotColors[slot.id] ?? slot.defaultFill);

    fillPaths.push(
      `    <path d="${dSlot}" fill="${fill}" transform="${matToSvgAttr(inst.transform)}" />`
    );

    if (options.includeGuides) {
      guidePaths.push(
        `    <path d="${dSlot}" fill="none" stroke="rgba(203,213,225,0.4)" stroke-width="1" transform="${matToSvgAttr(inst.transform)}" />`
      );
    }

    const slotLayers = config.layers.filter((l) => l.visible && l.slotId === slot.id);
    if (slotLayers.length > 0) {
      let clipAttr = '';
      if (config.clipToSlot) {
        const clipId = `clip-${instIdx}`;
        clipDefs.push(`    <clipPath id="${clipId}"><path d="${dSlot}" /></clipPath>`);
        clipAttr = ` clip-path="url(#${clipId})"`;
      }

      const symItems: string[] = [];
      const baseContentMat = inst.contentTransform
        ? matMultiply(inst.transform, inst.contentTransform)
        : inst.transform;
      for (const sym of intra) {
        const composed = matMultiply(baseContentMat, sym);
        const shapes = slotLayers
          .map((l) => layerToSvgElement(l, config.swatches))
          .join('\n      ');
        symItems.push(`    <g transform="${matToSvgAttr(composed)}">\n      ${shapes}\n    </g>`);
      }

      if (clipAttr) {
        const innerSymXml = intra
          .map((sym) => {
            const innerMat = inst.contentTransform
              ? matMultiply(inst.contentTransform, sym)
              : sym;
            return `      <g transform="${matToSvgAttr(innerMat)}">\n        ${slotLayers
              .map((l) => layerToSvgElement(l, config.swatches))
              .join('\n        ')}\n      </g>`;
          })
          .join('\n');
        layerGroups.push(
          `    <g transform="${matToSvgAttr(inst.transform)}"${clipAttr}>\n${innerSymXml}\n    </g>`
        );
      } else {
        layerGroups.push(symItems.join('\n'));
      }
    }
  });

  const defsXml =
    clipDefs.length > 0 ? `\n  <defs>\n${clipDefs.join('\n')}\n  </defs>` : '';
  const bgRect = options.transparentBg
    ? ''
    : `\n  <rect x="${fmt(viewMinX)}" y="${fmt(viewMinY)}" width="${fmt(viewW)}" height="${fmt(viewH)}" fill="${config.backgroundColor}" />`;
  const guidesXml =
    options.includeGuides && guidePaths.length > 0
      ? `\n  <g id="guides">\n${guidePaths.join('\n')}\n  </g>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${fmt(viewMinX)} ${fmt(viewMinY)} ${fmt(viewW)} ${fmt(viewH)}">${defsXml}${bgRect}
  <g id="tile-fills">
${fillPaths.join('\n')}
  </g>
  <g id="layers">
${layerGroups.join('\n')}
  </g>${guidesXml}
</svg>`;
}
