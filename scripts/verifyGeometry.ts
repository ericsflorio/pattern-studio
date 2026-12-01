/**
 * Automated geometry, area-conservation, Bezier, and Escher verification script.
 * Run with: node scripts/verifyGeometry.ts
 */

import { INITIAL_PATTERN_CONFIG } from '../src/store/usePatternStore.ts';
import {
  evalCubicBezier,
  fitFreehandToBezier,
  getAnchorMode,
  hitTestLayer,
  insertNodeOnAnchors,
  recomputeAutoSmoothAnchors,
  sampleBezierPoints,
  setAnchorMode,
  splitBezierSegment,
  updateAnchorHandle,
} from '../src/engine/bezierUtils.ts';
import {
  ESCHER_PRESETS_META,
  createDefaultEscherCurve,
  getDefaultEscherNormVertices,
  getEscherMasterEdges,
  isEscherVertexMovable,
  moveEscherVertex,
} from '../src/engine/escherEngine.ts';
import {
  computeMinimalRectangularRepeat,
  computeSlotExportBox,
} from '../src/export/pngExporter.ts';
import {
  extractPatternStudioMeta,
  injectPatternStudioMeta,
  isPngBytes,
} from '../src/export/pngMetadata.ts';
import { exportPatternToSvg } from '../src/export/svgExporter.ts';
import {
  normalizeImportedConfig,
  parseProjectFromJson,
  sanitizeFilename,
  serializeProjectToJson,
} from '../src/storage/jsonIO.ts';
import { BASE_GRID_META } from '../src/engine/gridEngine.ts';
import { MULTI_POLYGON_META } from '../src/engine/multiTileEngine.ts';
import { WALLPAPER_GROUPS_META } from '../src/engine/symmetryEngine.ts';
import { resolveTiling } from '../src/engine/tilingResolver.ts';
import {
  applyMatToPolygon,
  detectPolygonRotationalSymmetry,
  polygonArea,
  polygonBounds,
  vecDist,
} from '../src/engine/math2d.ts';
import type {
  BaseGridType,
  BezierAnchor,
  Bounds2D,
  Mat2D,
  PathLayer,
  PatternConfig,
  PrimitiveLayer,
  Vec2,
} from '../src/types/pattern.ts';

const TEST_BOUNDS: Bounds2D = {
  minX: -600,
  minY: -450,
  maxX: 600,
  maxY: 450,
};

let failures = 0;

function assert(cond: boolean, message: string): void {
  if (!cond) {
    console.error(`FAIL: ${message}`);
    failures++;
  }
}

function assertRigidIsometry(label: string, m: Mat2D): void {
  const s1 = Math.hypot(m.a, m.b);
  const s2 = Math.hypot(m.c, m.d);
  const dot = Math.abs(m.a * m.c + m.b * m.d);
  assert(
    Math.abs(s1 - 1) < 1e-4 && Math.abs(s2 - 1) < 1e-4 && dot < 1e-4,
    `${label}: non-isometric transform (s1=${s1.toFixed(5)}, s2=${s2.toFixed(5)}, dot=${dot.toFixed(5)}) — artwork would stretch/distort`
  );
}

function verifyCommonResult(label: string, config: PatternConfig) {
  const res = resolveTiling(config, TEST_BOUNDS);
  assert(res.slots.length > 0, `${label}: expected >= 1 slot`);
  assert(res.instances.length > 0, `${label}: expected >= 1 instance`);

  for (const inst of res.instances) {
    assertRigidIsometry(`${label} instance(${inst.slotId})`, inst.transform);
    if (inst.contentTransform) {
      assertRigidIsometry(`${label} contentTransform(${inst.slotId})`, inst.contentTransform);
    }
  }
  if (res.intraTileTransforms) {
    res.intraTileTransforms.forEach((m, idx) => {
      assertRigidIsometry(`${label} intraTile[${idx}]`, m);
    });
  }

  for (const slot of res.slots) {
    assert(slot.polygon.length >= 3, `${label} (${slot.id}): < 3 vertices`);
    const area = polygonArea(slot.polygon);
    assert(Number.isFinite(area) && area > 1, `${label} (${slot.id}): invalid area ${area}`);
    for (const v of slot.polygon) {
      assert(Number.isFinite(v.x) && Number.isFinite(v.y), `${label}: NaN vertex`);
    }
    const hasPrimary = res.instances.some(
      (inst) => inst.slotId === slot.id && inst.isPrimary
    );
    assert(hasPrimary, `${label} (${slot.id}): missing primary instance`);
  }

  return res;
}

// 1. Verify all 9 Base Grids (default + non-unit tileRatio & shearAngle)
for (const gridType of Object.keys(BASE_GRID_META) as BaseGridType[]) {
  const cfg: PatternConfig = {
    ...INITIAL_PATTERN_CONFIG,
    category: 'grid-symmetry',
    useWallpaperPreset: false,
    gridType,
  };
  const res = verifyCommonResult(`Grid[${gridType}]`, cfg);
  verifyCommonResult(`GridNonUnit[${gridType}]`, {
    ...cfg,
    aspectRatio: 1.5,
    shearAngleDeg: 20,
  });
  if (res.basisU && res.basisV && res.unitCellPlacements) {
    const cellArea = Math.abs(res.basisU.x * res.basisV.y - res.basisU.y * res.basisV.x);
    const slotMap = new Map(res.slots.map((s) => [s.id, s]));
    const sumArea = res.unitCellPlacements.reduce(
      (acc, p) => acc + polygonArea(applyMatToPolygon(p.transform, slotMap.get(p.slotId)!.polygon)),
      0
    );
    const ratio = sumArea / cellArea;
    assert(
      Math.abs(ratio - 1) < 1e-5,
      `Grid[${gridType}]: area conservation ratio ${ratio.toFixed(6)} !== 1.0`
    );
  }
}

// 2. Verify all 17 Wallpaper Groups
for (const meta of WALLPAPER_GROUPS_META) {
  const cfg: PatternConfig = {
    ...INITIAL_PATTERN_CONFIG,
    category: 'grid-symmetry',
    useWallpaperPreset: true,
    wallpaperGroup: meta.id,
  };
  const res = verifyCommonResult(`Wallpaper[${meta.id}]`, cfg);
  assert(
    (res.intraTileTransforms?.length ?? 0) >= 1,
    `Wallpaper[${meta.id}]: missing intraTileTransforms`
  );
}

// 3. Verify all 15 Multi-Polygon Presets
const PHI = (1 + Math.sqrt(5)) / 2;
for (const meta of MULTI_POLYGON_META) {
  const cfg: PatternConfig = {
    ...INITIAL_PATTERN_CONFIG,
    category: 'multi-polygon',
    multiPolygonPreset: meta.id,
    penroseGenerations: 4,
  };
  const res = verifyCommonResult(`Multi[${meta.id}]`, cfg);

  if (res.isPeriodic && res.basisU && res.basisV && res.unitCellPlacements) {
    const cellArea = Math.abs(res.basisU.x * res.basisV.y - res.basisU.y * res.basisV.x);
    const slotMap = new Map(res.slots.map((s) => [s.id, s]));
    const sumArea = res.unitCellPlacements.reduce(
      (acc, p) => acc + polygonArea(applyMatToPolygon(p.transform, slotMap.get(p.slotId)!.polygon)),
      0
    );
    const ratio = sumArea / cellArea;
    assert(
      Math.abs(ratio - 1) < 1e-5,
      `Multi[${meta.id}]: area conservation ratio ${ratio.toFixed(6)} !== 1.0`
    );
    console.log(`OK   ${meta.code.padEnd(12)} slots=${res.slots.length} areaRatio=${ratio.toFixed(6)}`);
  } else {
    if (meta.id === 'penrose-p3') {
      const thickSlot = res.slots.find((s) => s.id === 'slot-a')!;
      const thinSlot = res.slots.find((s) => s.id === 'slot-b')!;
      const thickBox = polygonBounds(thickSlot.polygon);
      const thinBox = polygonBounds(thinSlot.polygon);
      const thickAspect = (thickBox.maxX - thickBox.minX) / (thickBox.maxY - thickBox.minY);
      const thinAspect = (thinBox.maxX - thinBox.minX) / (thinBox.maxY - thinBox.minY);
      const expectedThickAspect = Math.cos((36 * Math.PI) / 180) / Math.sin((36 * Math.PI) / 180);
      const expectedThinAspect = Math.cos((18 * Math.PI) / 180) / Math.sin((18 * Math.PI) / 180);
      assert(
        Math.abs(thickAspect - expectedThickAspect) < 1e-3,
        `penrose-p3 thick slot aspect ${thickAspect.toFixed(4)} !== ${expectedThickAspect.toFixed(4)}`
      );
      assert(
        Math.abs(thinAspect - expectedThinAspect) < 1e-3,
        `penrose-p3 thin slot aspect ${thinAspect.toFixed(4)} !== ${expectedThinAspect.toFixed(4)}`
      );
    }
    const slotMap = new Map(res.slots.map((s) => [s.id, s]));
    for (const inst of res.instances) {
      const worldPoly = applyMatToPolygon(inst.transform, slotMap.get(inst.slotId)!.polygon);
      assert(worldPoly.length === 4, `${meta.id}: Penrose tile does not have 4 vertices`);
      const edges = [0, 1, 2, 3].map((i) => vecDist(worldPoly[i], worldPoly[(i + 1) % 4]));
      if (meta.id === 'penrose-p3') {
        const minE = Math.min(...edges);
        const maxE = Math.max(...edges);
        assert(Math.abs(maxE / minE - 1) < 1e-4, `penrose-p3 edge mismatch: ${edges.join(', ')}`);
      } else {
        const minE = Math.min(...edges);
        const maxE = Math.max(...edges);
        assert(
          Math.abs(maxE / minE - PHI) < 1e-3,
          `penrose-p2 side ratio ${(maxE / minE).toFixed(5)} !== PHI (${PHI.toFixed(5)})`
        );
      }
    }
    console.log(`OK   ${meta.code.padEnd(12)} slots=${res.slots.length} instances=${res.instances.length} (quasi-periodic)`);
  }
}

// 4. Phase 2 Checks: Freehand-to-Bezier, de Casteljau Split, and Hit-Testing
const noisyCircle: Vec2[] = [];
for (let i = 0; i <= 80; i++) {
  const ang = (i * 2 * Math.PI) / 80;
  const wobble = Math.sin(i * 0.7) * 0.8;
  noisyCircle.push({
    x: 40 + (50 + wobble) * Math.cos(ang),
    y: -20 + (50 + wobble) * Math.sin(ang),
  });
}
const fitted = fitFreehandToBezier(noisyCircle, 3.5);
assert(fitted.closed, 'Freehand circle should auto-close');
assert(
  fitted.anchors.length >= 4 && fitted.anchors.length < 20,
  `Freehand circle simplified anchor count expected 4..19, got ${fitted.anchors.length}`
);
const fittedArea = polygonArea(sampleBezierPoints(fitted.anchors, fitted.closed, 12));
assert(fittedArea > 5000, `Freehand circle area too small: ${fittedArea}`);

const twoAnchors: BezierAnchor[] = [
  { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 30, y: -50 }, symmetric: false },
  { pos: { x: 100, y: 0 }, inHandle: { x: -30, y: -50 }, outHandle: { x: 0, y: 0 }, symmetric: false },
];
const expectedMid = evalCubicBezier(
  twoAnchors[0].pos,
  { x: 30, y: -50 },
  { x: 70, y: -50 },
  twoAnchors[1].pos,
  0.5
);
const splitAnchors = splitBezierSegment(twoAnchors, false, 0, 0.5);
assert(splitAnchors.length === 3, 'splitBezierSegment should insert 1 anchor');
assert(
  vecDist(splitAnchors[1].pos, expectedMid) < 1e-5,
  'splitBezierSegment midpoint does not match evalCubicBezier(0.5)'
);

const rectLayer: PrimitiveLayer = {
  id: 't-rect',
  slotId: 'slot-a',
  name: 'Rect',
  visible: true,
  locked: false,
  opacity: 1,
  transform: { x: 20, y: -10, scaleX: 1, scaleY: 1, rotation: 0 },
  fillEnabled: true,
  fillColor: '#38bdf8',
  strokeEnabled: true,
  strokeColor: '#ffffff',
  strokeWidth: 2,
  kind: 'primitive',
  primitive: 'rect',
  width: 60,
  height: 40,
};
assert(hitTestLayer(rectLayer, { x: 20, y: -10 }, 4), 'hitTestLayer missed rect center');
assert(!hitTestLayer(rectLayer, { x: 100, y: 100 }, 4), 'hitTestLayer false positive outside rect');

const pathLayer: PathLayer = {
  id: 't-path',
  slotId: 'slot-a',
  name: 'Path',
  visible: true,
  locked: false,
  opacity: 1,
  transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
  fillEnabled: true,
  fillColor: '#38bdf8',
  strokeEnabled: true,
  strokeColor: '#ffffff',
  strokeWidth: 2,
  kind: 'path',
  anchors: fitted.anchors,
  closed: true,
};
assert(hitTestLayer(pathLayer, { x: 0, y: 0 }, 4), 'hitTestLayer missed closed Bezier center');
assert(!hitTestLayer(pathLayer, { x: 200, y: 200 }, 4), 'hitTestLayer false positive outside closed Bezier');
console.log(
  `OK   Phase 2 Bezier/HitTest checks passed (freehand anchors=${fitted.anchors.length}, area=${fittedArea.toFixed(0)})`
);

// 5. Phase 3 Checks: All 9 Escher Presets with asymmetric curved deformations
for (const meta of ESCHER_PRESETS_META) {
  const masters = getEscherMasterEdges(meta.id);
  const customCurves: Record<string, BezierAnchor[]> = {};
  masters.forEach((m, idx) => {
    // Use non-zero asymmetric curved edges (including varied amplitudes)
    const curve = createDefaultEscherCurve(m.ruleKind, idx + (idx % 3));
    if (curve.length >= 3 && m.ruleKind !== 'C') {
      curve[1].pos.x += 0.07;
      curve[1].pos.y += idx % 2 === 0 ? 0.05 : -0.04;
    }
    customCurves[m.curveKey] = curve;
  });

  const cfg: PatternConfig = {
    ...INITIAL_PATTERN_CONFIG,
    category: 'escher',
    escherPreset: meta.id,
    escherEdgeCurves: customCurves,
  };
  const res = verifyCommonResult(`Escher[${meta.id}]`, cfg);
  assert(
    (res.escherEdgeGuides?.length ?? 0) >= 3,
    `Escher[${meta.id}]: missing escherEdgeGuides`
  );
  for (const s of res.slots) {
    assert(
      (s.bezierOutline?.length ?? 0) >= 4,
      `Escher[${meta.id}] (${s.id}): missing bezierOutline`
    );
  }

  if (res.basisU && res.basisV && res.unitCellPlacements) {
    const cellArea = Math.abs(res.basisU.x * res.basisV.y - res.basisU.y * res.basisV.x);
    const slotMap = new Map(res.slots.map((s) => [s.id, s]));
    const sumArea = res.unitCellPlacements.reduce(
      (acc, p) => acc + polygonArea(applyMatToPolygon(p.transform, slotMap.get(p.slotId)!.polygon)),
      0
    );
    const ratio = sumArea / cellArea;
    assert(
      Math.abs(ratio - 1) < 1e-3,
      `Escher[${meta.id}]: curved area conservation ratio ${ratio.toFixed(6)} !== 1.0`
    );
    console.log(`OK   Escher ${meta.code.padEnd(12)} slots=${res.slots.length} areaRatio=${ratio.toFixed(6)}`);
  }
}

// 6. Phase 4 Checks: PNG Metadata Round-Trip, Minimal Rectangular Repeat, and SVG Exporter
const minimalPng = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, // PNG signature
  0, 0, 0, 13, 73, 72, 68, 82, // IHDR len=13 + 'IHDR'
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, // 1x1 RGBA
  0x1f, 0x15, 0xc4, 0x89, // IHDR CRC
  0, 0, 0, 0, 73, 69, 78, 68, 0xae, 0x42, 0x60, 0x82, // IEND
]);

const testMeta = {
  version: 1 as const,
  exportKind: 'slot-template' as const,
  slotId: 'slot-a',
  slotBounds: { minX: -120, minY: -120, maxX: 120, maxY: 120 },
  bleedRatio: 0.15,
  tileSize: 160,
  category: 'escher' as const,
  presetId: 'escher-hex-c3',
};

const taggedPng = injectPatternStudioMeta(minimalPng, testMeta);
assert(isPngBytes(taggedPng), 'Tagged PNG lost signature');
const extractedMeta = extractPatternStudioMeta(taggedPng);
assert(extractedMeta !== null, 'Failed to extract PatternStudioMeta from tagged PNG');
assert(
  extractedMeta?.slotId === testMeta.slotId &&
    extractedMeta?.bleedRatio === testMeta.bleedRatio &&
    extractedMeta?.presetId === testMeta.presetId &&
    extractedMeta?.slotBounds?.minX === -120 &&
    extractedMeta?.slotBounds?.maxX === 120,
  'Extracted PatternStudioMeta mismatch'
);

// Verify computeMinimalRectangularRepeat across all periodic tilings
const repeatTestConfigs: Array<{ name: string; cfg: PatternConfig }> = [
  {
    name: 'brick-h(0.5)',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'grid-symmetry', useWallpaperPreset: false, gridType: 'brick-h', brickOffset: 0.5 },
  },
  {
    name: 'hex-pointy',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'grid-symmetry', useWallpaperPreset: false, gridType: 'hex-pointy' },
  },
  ...MULTI_POLYGON_META.filter((m) => !m.id.startsWith('penrose')).map((m) => ({
    name: `multi:${m.code}`,
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'multi-polygon' as const, multiPolygonPreset: m.id },
  })),
  ...ESCHER_PRESETS_META.map((m) => ({
    name: `escher:${m.code}`,
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'escher' as const, escherPreset: m.id },
  })),
];

for (const item of repeatTestConfigs) {
  const res = resolveTiling(item.cfg, TEST_BOUNDS);
  assert(res.basisU !== undefined && res.basisV !== undefined, `${item.name}: missing basis`);
  const rep = computeMinimalRectangularRepeat(res.basisU!, res.basisV!);
  assert(rep.exact, `${item.name}: expected exact minimal rectangular repeat`);
  assert(rep.width > 10 && rep.height > 10, `${item.name}: invalid repeat size`);
}

// Verify SVG export on an Escher config containing both primitive + Bezier path layers
const svgTestConfig: PatternConfig = {
  ...INITIAL_PATTERN_CONFIG,
  category: 'escher',
  escherPreset: 'escher-hex-c3',
  layers: [rectLayer, pathLayer],
};
const svgProbe = resolveTiling(svgTestConfig, TEST_BOUNDS);
const bleedBox = computeSlotExportBox(svgProbe.slots[0], 0.15);
assert(bleedBox.maxX > bleedBox.minX && bleedBox.maxY > bleedBox.minY, 'Invalid slot export box');

for (const mode of ['pattern-sheet', 'seamless-repeat', 'slot-template'] as const) {
  const svgOut = exportPatternToSvg(svgTestConfig, {
    mode,
    width: 800,
    height: 600,
    includeGuides: true,
  });
  assert(svgOut.includes('<svg') && svgOut.includes('</svg>'), `SVG ${mode} invalid root`);
  assert(svgOut.includes('<path'), `SVG ${mode} missing path elements`);
  assert(!svgOut.includes('NaN'), `SVG ${mode} contains NaN`);
}
console.log(`OK   Phase 4 PNG Metadata, ${repeatTestConfigs.length} Seamless Repeats & 3 SVG modes passed`);

// 7. Phase 5 Checks: Portable .pattern.json Round-Trip & Forward-Compatible Normalization
const jsonOut = serializeProjectToJson('Meu Lagarto Escher / Teste', svgTestConfig);
const parsedProj = parseProjectFromJson(jsonOut, INITIAL_PATTERN_CONFIG);
assert(parsedProj.name === 'Meu Lagarto Escher / Teste', 'Project name mismatch after JSON round-trip');
assert(parsedProj.config.escherPreset === 'escher-hex-c3', 'Escher preset mismatch after JSON round-trip');
assert(parsedProj.config.layers.length === 2, 'Layer count mismatch after JSON round-trip');
assert(sanitizeFilename('Meu Pattern: v1/2?') === 'Meu-Pattern_-v1_2_', 'sanitizeFilename failed');

// Partial legacy config merge check
const legacyNormalized = normalizeImportedConfig(
  { category: 'multi-polygon', multiPolygonPreset: 'cairo-pentagonal', tileSize: 200 },
  INITIAL_PATTERN_CONFIG
);
assert(legacyNormalized.multiPolygonPreset === 'cairo-pentagonal', 'Partial merge lost preset');
assert(legacyNormalized.exportBleedRatio === 0.15, 'Partial merge missed default exportBleedRatio');
assert(legacyNormalized.swatches.length === INITIAL_PATTERN_CONFIG.swatches.length, 'Partial merge lost default swatches');

let invalidThrew = false;
try {
  parseProjectFromJson('{"format":"wrong","config":{}}', INITIAL_PATTERN_CONFIG);
} catch {
  invalidThrew = true;
}
assert(invalidThrew, 'parseProjectFromJson should reject unknown format');
console.log('OK   Phase 5 Portable .pattern.json round-trip & merge checks passed');

// 8. Movable Escher Vertices, Unbounded Curves & 5-Mode Bezier Checks
const movableVertexTests: Array<{
  preset: PatternConfig['escherPreset'];
  vertexIndex: number;
  delta: Vec2;
}> = [
  { preset: 'escher-sq-t', vertexIndex: 1, delta: { x: 0.14, y: -0.09 } },
  { preset: 'escher-sq-g', vertexIndex: 0, delta: { x: -0.11, y: -0.08 } },
  { preset: 'escher-sq-gg', vertexIndex: 2, delta: { x: 0.16, y: 0.12 } },
  { preset: 'escher-sq-c', vertexIndex: 1, delta: { x: 0.18, y: 0.09 } },
  { preset: 'escher-hex-c3', vertexIndex: 1, delta: { x: 0.12, y: 0.08 } },
  { preset: 'escher-hex-t', vertexIndex: 2, delta: { x: 0.11, y: 0.1 } },
  { preset: 'escher-multi-488', vertexIndex: 1, delta: { x: 0.08, y: 0.07 } },
];

for (const vt of movableVertexTests) {
  assert(isEscherVertexMovable(vt.preset, vt.vertexIndex), `${vt.preset} v${vt.vertexIndex} should be movable`);
  const baseVerts = getDefaultEscherNormVertices(vt.preset);
  const target = {
    x: baseVerts[vt.vertexIndex].x + vt.delta.x,
    y: baseVerts[vt.vertexIndex].y + vt.delta.y,
  };
  const movedVerts = moveEscherVertex(vt.preset, baseVerts, vt.vertexIndex, target);
  const cfg: PatternConfig = {
    ...INITIAL_PATTERN_CONFIG,
    category: 'escher',
    escherPreset: vt.preset,
    escherVertices: { [vt.preset]: movedVerts },
  };
  const res = verifyCommonResult(`MovedEscher[${vt.preset}]`, cfg);
  assert(
    (res.escherVertexHandles?.length ?? 0) >= 3,
    `MovedEscher[${vt.preset}]: missing escherVertexHandles`
  );
  const cellArea = Math.abs(res.basisU!.x * res.basisV!.y - res.basisU!.y * res.basisV!.x);
  const sMap = new Map(res.slots.map((s) => [s.id, s]));
  const sumArea = res.unitCellPlacements!.reduce(
    (acc, p) => acc + polygonArea(applyMatToPolygon(p.transform, sMap.get(p.slotId)!.polygon)),
    0
  );
  const ratio = sumArea / cellArea;
  assert(
    Math.abs(ratio - 1) < 2e-3,
    `MovedEscher[${vt.preset}]: areaRatio=${ratio.toFixed(6)} !== 1.0`
  );
}

// Verify unbounded Escher curve (outside old [0.04..0.96] & ±0.42 clamps) still conserves area 1.0
const unboundedCfg: PatternConfig = {
  ...INITIAL_PATTERN_CONFIG,
  category: 'escher',
  escherPreset: 'escher-sq-t',
  escherEdgeCurves: {
    'escher-sq-t:e0': [
      { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0.65, y: -0.55 }, symmetric: false, mode: 'free' },
      { pos: { x: -0.35, y: 0.78 }, inHandle: { x: -0.25, y: -0.2 }, outHandle: { x: 0.35, y: 0.2 }, symmetric: false, mode: 'smooth-aligned' },
      { pos: { x: 1, y: 0 }, inHandle: { x: -0.5, y: 0.5 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'free' },
    ],
  },
};
const unboundedRes = verifyCommonResult('EscherUnbounded', unboundedCfg);
const ubCellArea = Math.abs(
  unboundedRes.basisU!.x * unboundedRes.basisV!.y - unboundedRes.basisU!.y * unboundedRes.basisV!.x
);
const ubSumArea = polygonArea(unboundedRes.slots[0].polygon);
assert(
  Math.abs(ubSumArea / ubCellArea - 1) < 2e-3,
  `EscherUnbounded: areaRatio=${(ubSumArea / ubCellArea).toFixed(6)} !== 1.0`
);

// Verify all 5 BezierNodeMode behaviors
let modeAnchors: BezierAnchor[] = [
  { pos: { x: 0, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'auto-corner' },
  { pos: { x: 50, y: -40 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'auto-corner' },
  { pos: { x: 100, y: 0 }, inHandle: { x: 0, y: 0 }, outHandle: { x: 0, y: 0 }, symmetric: false, mode: 'auto-corner' },
];
modeAnchors = setAnchorMode(modeAnchors, 1, 'smooth-symmetric', false);
assert(getAnchorMode(modeAnchors[1]) === 'smooth-symmetric', 'Should become smooth-symmetric');
assert(
  Math.abs(modeAnchors[1].inHandle.x + modeAnchors[1].outHandle.x) < 1e-4 &&
    Math.hypot(modeAnchors[1].outHandle.x, modeAnchors[1].outHandle.y) > 5,
  'smooth-symmetric should create equal opposite handles'
);
modeAnchors = setAnchorMode(modeAnchors, 1, 'smooth-aligned', false);
modeAnchors = updateAnchorHandle(modeAnchors, 1, 'out', { x: 30, y: 0 }, false, false);
assert(
  Math.abs(modeAnchors[1].inHandle.x) > 0 && Math.abs(modeAnchors[1].outHandle.x - 30) < 1e-4,
  'smooth-aligned should preserve opposite handle length while aligning direction'
);
modeAnchors = setAnchorMode(modeAnchors, 1, 'auto-smooth', false);
const autoBefore = { ...modeAnchors[1].outHandle };
modeAnchors[2].pos = { x: 120, y: -60 };
modeAnchors = recomputeAutoSmoothAnchors(modeAnchors, false);
assert(
  vecDist(autoBefore, modeAnchors[1].outHandle) > 1,
  'auto-smooth should update tangent when neighbor moves'
);
const inserted = insertNodeOnAnchors(modeAnchors, 0, false);
assert(inserted.anchors.length === 4 && inserted.insertedIndex === 1, 'insertNodeOnAnchors failed');
console.log('OK   Movable Escher vertices (7 presets), Unbounded curves & 5 Bezier node modes passed');

// 9. Option C Checks: Polygon Symmetry Orders, Hybrid Rotation Rules, Overrides & Pattern Extent
const symCases: Array<{
  label: string;
  cfg: PatternConfig;
  expectedOrders: number[];
}> = [
  {
    label: 'square',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'grid-symmetry', useWallpaperPreset: false, gridType: 'square' },
    expectedOrders: [4],
  },
  {
    label: 'rectangle(1.5)',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'grid-symmetry', useWallpaperPreset: false, gridType: 'rectangle', aspectRatio: 1.5 },
    expectedOrders: [2],
  },
  {
    label: 'hex-pointy',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'grid-symmetry', useWallpaperPreset: false, gridType: 'hex-pointy' },
    expectedOrders: [6],
  },
  {
    label: 'triangular',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'grid-symmetry', useWallpaperPreset: false, gridType: 'triangular' },
    expectedOrders: [3],
  },
  {
    label: 'arch-4-8-8',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'multi-polygon', multiPolygonPreset: 'arch-4-8-8' },
    expectedOrders: [8, 4],
  },
  {
    label: 'arch-3-12-12',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'multi-polygon', multiPolygonPreset: 'arch-3-12-12' },
    expectedOrders: [12, 3],
  },
  {
    label: 'cairo',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'multi-polygon', multiPolygonPreset: 'cairo-pentagonal' },
    expectedOrders: [1],
  },
  {
    label: 'islamic-star-cross',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'multi-polygon', multiPolygonPreset: 'islamic-star-cross' },
    expectedOrders: [8, 4],
  },
  {
    label: 'penrose-p3',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'multi-polygon', multiPolygonPreset: 'penrose-p3', penroseGenerations: 4 },
    expectedOrders: [2, 2],
  },
  {
    label: 'penrose-p2',
    cfg: { ...INITIAL_PATTERN_CONFIG, category: 'multi-polygon', multiPolygonPreset: 'penrose-p2', penroseGenerations: 4 },
    expectedOrders: [1, 1],
  },
];

for (const sc of symCases) {
  const res = resolveTiling(sc.cfg, TEST_BOUNDS);
  const gotOrders = res.slots.map((s) => detectPolygonRotationalSymmetry(s.polygon));
  assert(
    gotOrders.length === sc.expectedOrders.length &&
      gotOrders.every((o, idx) => o === sc.expectedOrders[idx]),
    `SymmetryOrder[${sc.label}]: expected [${sc.expectedOrders.join(',')}], got [${gotOrders.join(',')}]`
  );
}

// Verify Option C rules + manual overrides on Base Grids and Multi-Polygons
const optionCTests: PatternConfig[] = [
  {
    ...INITIAL_PATTERN_CONFIG,
    category: 'grid-symmetry',
    useWallpaperPreset: false,
    gridType: 'square',
    tileRotation: { ...INITIAL_PATTERN_CONFIG.tileRotation, rule: 'checker', checkerStep: 1, overrides: { 'slot-a:0,0,0': 2 } },
  },
  {
    ...INITIAL_PATTERN_CONFIG,
    category: 'grid-symmetry',
    useWallpaperPreset: false,
    gridType: 'hex-pointy',
    tileRotation: { ...INITIAL_PATTERN_CONFIG.tileRotation, rule: 'sequence', stepX: 1, stepY: 2 },
  },
  {
    ...INITIAL_PATTERN_CONFIG,
    category: 'grid-symmetry',
    useWallpaperPreset: false,
    gridType: 'rectangle',
    aspectRatio: 1.5,
    tileRotation: { ...INITIAL_PATTERN_CONFIG.tileRotation, rule: 'matrix' },
    tileMatrix: { ...INITIAL_PATTERN_CONFIG.tileMatrix, enabled: true, size: 2 },
  },
  {
    ...INITIAL_PATTERN_CONFIG,
    category: 'multi-polygon',
    multiPolygonPreset: 'arch-4-8-8',
    tileRotation: { ...INITIAL_PATTERN_CONFIG.tileRotation, rule: 'random-seed', seed: 1337, allowRandomFlip: true, overrides: { 'slot-a:0,0,0': 3 } },
  },
  {
    ...INITIAL_PATTERN_CONFIG,
    category: 'multi-polygon',
    multiPolygonPreset: 'penrose-p3',
    penroseGenerations: 4,
    tileRotation: { ...INITIAL_PATTERN_CONFIG.tileRotation, rule: 'checker', checkerStep: 1 },
  },
];

for (let i = 0; i < optionCTests.length; i++) {
  const res = verifyCommonResult(`OptionC[${i}]`, optionCTests[i]);
  assert(
    res.instances.some((inst) => inst.contentTransform !== undefined),
    `OptionC[${i}]: expected rotated contentTransform on instances`
  );
}

// Verify patternExtent caps zoom-out instance count, while ignoreExtent exports unbounded
const wideBounds: Bounds2D = { minX: -5000, minY: -5000, maxX: 5000, maxY: 5000 };
const boundedRes = resolveTiling(
  { ...INITIAL_PATTERN_CONFIG, category: 'grid-symmetry', useWallpaperPreset: false, gridType: 'square', patternExtent: 5 },
  wideBounds
);
assert(
  boundedRes.instances.length === 121, // (2*5 + 1)^2 = 11 * 11
  `patternExtent=5 should produce 121 instances in wide view, got ${boundedRes.instances.length}`
);
const exportRes = resolveTiling(
  { ...INITIAL_PATTERN_CONFIG, category: 'grid-symmetry', useWallpaperPreset: false, gridType: 'square', patternExtent: 5 },
  wideBounds,
  { ignoreExtent: true }
);
assert(
  exportRes.instances.length > boundedRes.instances.length,
  'ignoreExtent should allow more tiles for export than bounded viewport'
);
console.log('OK   Option C Symmetry Orders, Hybrid Rotation Rules, Overrides & Extent bounds passed');

if (failures > 0) {
  throw new Error(`Verification FAILED with ${failures} error(s).`);
} else {
  console.log('\nAll Phase 1 + Phase 2 + Phase 3 + Phase 4 + Phase 5 checks passed!');
}
