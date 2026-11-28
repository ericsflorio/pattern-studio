/**
 * Automated geometry and area-conservation verification script for Pattern Studio.
 * Run with: node scripts/verifyGeometry.ts
 */

import { INITIAL_PATTERN_CONFIG } from '../src/store/usePatternStore.ts';
import { BASE_GRID_META } from '../src/engine/gridEngine.ts';
import { MULTI_POLYGON_META } from '../src/engine/multiTileEngine.ts';
import { WALLPAPER_GROUPS_META } from '../src/engine/symmetryEngine.ts';
import { resolveTiling } from '../src/engine/tilingResolver.ts';
import {
  applyMatToPolygon,
  polygonArea,
  vecDist,
} from '../src/engine/math2d.ts';
import type {
  BaseGridType,
  Bounds2D,
  PatternConfig,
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

function verifyCommonResult(label: string, config: PatternConfig) {
  const res = resolveTiling(config, TEST_BOUNDS);
  assert(res.slots.length > 0, `${label}: expected >= 1 slot`);
  assert(res.instances.length > 0, `${label}: expected >= 1 instance`);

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

// 1. Verify all 9 Base Grids
for (const gridType of Object.keys(BASE_GRID_META) as BaseGridType[]) {
  const cfg: PatternConfig = {
    ...INITIAL_PATTERN_CONFIG,
    category: 'grid-symmetry',
    useWallpaperPreset: false,
    gridType,
  };
  const res = verifyCommonResult(`Grid[${gridType}]`, cfg);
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
    // Penrose checks: validate side length ratios on every rendered tile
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
          `penrose-p2 side ratio ${ (maxE / minE).toFixed(5) } !== PHI (${PHI.toFixed(5)})`
        );
      }
    }
    console.log(`OK   ${meta.code.padEnd(12)} slots=${res.slots.length} instances=${res.instances.length} (quasi-periodic)`);
  }
}

if (failures > 0) {
  throw new Error(`Verification FAILED with ${failures} error(s).`);
} else {
  console.log('\nAll 9 Base Grids, 17 Wallpaper Groups, and 15 Multi-Polygon Presets passed geometry verification!');
}
