import type {
  Bounds2D,
  Mat2D,
  PatternConfig,
  TileRotationConfig,
  TileSlot,
  TilingResult,
} from '../types/pattern.ts';
import { resolveEscherTiling } from './escherEngine.ts';
import { resolveBaseGrid } from './gridEngine.ts';
import {
  detectPolygonAxisSymmetry,
  detectPolygonRotationalSymmetry,
  matMultiply,
  matRotate,
  matScale,
} from './math2d.ts';
import { resolveMultiPolygon } from './multiTileEngine.ts';
import { resolveWallpaperGroup } from './symmetryEngine.ts';

const FALLBACK_ROTATION: TileRotationConfig = {
  rule: 'none',
  stepX: 1,
  stepY: 0,
  checkerStep: 1,
  seed: 42,
  allowRandomFlip: false,
  targetSlotId: 'all',
  overrides: {},
};

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return Math.max(1, x);
}

function lcm(a: number, b: number): number {
  return Math.max(1, (a * b) / gcd(a, b));
}

function hashCoords(
  seed: number,
  slotId: string,
  i: number,
  j: number,
  subIndex: number
): number {
  let slotHash = 2166136261;
  for (let k = 0; k < slotId.length; k++) {
    slotHash ^= slotId.charCodeAt(k);
    slotHash = Math.imul(slotHash, 16777619);
  }
  let h =
    Math.imul(seed | 0, 374761393) ^
    Math.imul(i | 0, 668265263) ^
    Math.imul(j | 0, 2147483647) ^
    Math.imul(subIndex | 0, 1274126177) ^
    slotHash;
  h = Math.imul(h ^ (h >>> 15), 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 13), 0x85ebca6b);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Single entry point that resolves any PatternConfig + viewport bounds
 * into slots (with symmetry metadata), bounded instances (with Option C internal
 * artwork rotations), symmetry guides, and Escher edge guides.
 */
export function resolveTiling(
  config: PatternConfig,
  viewportBounds: Bounds2D,
  options?: { ignoreExtent?: boolean }
): TilingResult {
  const maxExtent = options?.ignoreExtent
    ? 0
    : Math.max(0, Math.round(config.patternExtent ?? 10));

  let result: TilingResult;
  if (config.category === 'escher') {
    result = resolveEscherTiling(config, viewportBounds, maxExtent);
  } else if (config.category === 'multi-polygon') {
    result = resolveMultiPolygon(config, viewportBounds, maxExtent);
  } else if (config.useWallpaperPreset) {
    result = resolveWallpaperGroup(config, viewportBounds, maxExtent);
  } else {
    result = resolveBaseGrid(config, viewportBounds, maxExtent);
  }

  // Wallpaper groups replicate symmetries inside a single unit cell, and Escher presets have sculpted edges.
  const disableTileRotation =
    config.category === 'escher' ||
    (config.category === 'grid-symmetry' && config.useWallpaperPreset);

  const slotMap = new Map<string, TileSlot>();
  for (const slot of result.slots) {
    if (disableTileRotation || (slot.bezierOutline && slot.bezierOutline.length > 0)) {
      slot.rotationalSymmetry = 1;
      slot.mirrorSymmetry = { x: false, y: false };
    } else {
      slot.rotationalSymmetry = detectPolygonRotationalSymmetry(slot.polygon);
      slot.mirrorSymmetry = detectPolygonAxisSymmetry(slot.polygon);
    }
    slotMap.set(slot.id, slot);
  }

  const rotCfg = config.tileRotation ?? FALLBACK_ROTATION;
  const legacyMatrixActive =
    config.tileMatrix?.enabled && rotCfg.rule === 'none';
  const activeRule = legacyMatrixActive ? 'matrix' : rotCfg.rule;
  const overrides = rotCfg.overrides ?? {};

  let activeManualCount = 0;

  if (!disableTileRotation) {
    for (const inst of result.instances) {
      const { i, j, subIndex } = inst.cellCoords;
      const key = `${inst.slotId}:${i},${j},${subIndex}`;
      inst.instanceKey = key;

      const slot = slotMap.get(inst.slotId);
      const order = slot?.rotationalSymmetry ?? 1;
      const mirror = slot?.mirrorSymmetry ?? { x: false, y: false };
      if (order <= 1 && !mirror.x && !mirror.y) {
        inst.rotationSteps = 0;
        inst.hasManualOverride = false;
        continue;
      }

      const ruleApplies =
        rotCfg.targetSlotId === 'all' || rotCfg.targetSlotId === inst.slotId;

      let baseSteps = 0;
      let flipX = false;
      let flipY = false;

      if (ruleApplies) {
        if (activeRule === 'checker') {
          const parity = (((i + j + subIndex) % 2) + 2) % 2;
          baseSteps = parity === 1 ? rotCfg.checkerStep : 0;
        } else if (activeRule === 'sequence') {
          baseSteps =
            i * rotCfg.stepX + j * rotCfg.stepY + subIndex * rotCfg.stepX;
        } else if (activeRule === 'matrix') {
          const n = config.tileMatrix.size === 3 ? 3 : 2;
          const mx = ((i % n) + n) % n;
          const my = ((j % n) + n) % n;
          const cell = config.tileMatrix.cells[my * n + mx];
          if (cell) {
            baseSteps = cell.rotationSteps;
            flipX = cell.flipX && mirror.x;
            flipY = cell.flipY && mirror.y;
          }
        } else if (activeRule === 'random-seed') {
          const h = hashCoords(rotCfg.seed, inst.slotId, i, j, subIndex);
          baseSteps = order > 1 ? h % order : 0;
          if (rotCfg.allowRandomFlip) {
            if (mirror.x && ((h >>> 8) & 1) === 1) flipX = true;
            if (mirror.y && ((h >>> 9) & 1) === 1) flipY = true;
          }
        }
      }

      const rawManual = overrides[key] ?? 0;
      const normalizedManual =
        order > 1 ? ((rawManual % order) + order) % order : 0;
      const hasOverride = normalizedManual !== 0;
      if (hasOverride) activeManualCount++;

      const totalSteps =
        order > 1
          ? (((baseSteps + normalizedManual) % order) + order) % order
          : 0;

      inst.rotationSteps = totalSteps;
      inst.hasManualOverride = hasOverride;

      if (totalSteps !== 0 || flipX || flipY) {
        const angleRad = order > 1 ? (totalSteps * 2 * Math.PI) / order : 0;
        let localMat: Mat2D = matRotate(angleRad);
        if (flipX || flipY) {
          localMat = matMultiply(localMat, matScale(flipX ? -1 : 1, flipY ? -1 : 1));
        }
        inst.contentTransform = localMat;
      }
    }
  }

  // Compute exact seamless repeat period when periodic rotation rules expand the unit cell
  if (result.isPeriodic && result.basisU && result.basisV) {
    let multU = 1;
    let multV = 1;

    if (!disableTileRotation && activeManualCount === 0) {
      if (activeRule === 'checker') {
        multU = 2;
        multV = 2;
      } else if (activeRule === 'matrix') {
        const size = config.tileMatrix.size === 3 ? 3 : 2;
        multU = size;
        multV = size;
      } else if (activeRule === 'sequence') {
        let pU = 1;
        let pV = 1;
        for (const slot of result.slots) {
          const order = slot.rotationalSymmetry ?? 1;
          if (order <= 1) continue;
          if (rotCfg.targetSlotId !== 'all' && rotCfg.targetSlotId !== slot.id) continue;
          const stepU = rotCfg.stepX === 0 ? 1 : order / gcd(order, rotCfg.stepX);
          const stepV = rotCfg.stepY === 0 ? 1 : order / gcd(order, rotCfg.stepY);
          pU = Math.min(24, lcm(pU, stepU));
          pV = Math.min(24, lcm(pV, stepV));
        }
        multU = pU;
        multV = pV;
      }
    }

    result.repeatBasisU = {
      x: result.basisU.x * multU,
      y: result.basisU.y * multU,
    };
    result.repeatBasisV = {
      x: result.basisV.x * multV,
      y: result.basisV.y * multV,
    };
  }

  return result;
}
