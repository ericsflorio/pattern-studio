import type { Bounds2D, PatternConfig, TilingResult } from '../types/pattern.ts';
import { resolveEscherTiling } from './escherEngine.ts';
import { resolveBaseGrid } from './gridEngine.ts';
import { resolveMultiPolygon } from './multiTileEngine.ts';
import { resolveWallpaperGroup } from './symmetryEngine.ts';

/**
 * Single entry point that resolves any PatternConfig + viewport bounds
 * into slots, culled tile instances, symmetry guides, and Escher edge guides.
 */
export function resolveTiling(
  config: PatternConfig,
  viewportBounds: Bounds2D
): TilingResult {
  if (config.category === 'escher') {
    return resolveEscherTiling(config, viewportBounds);
  }
  if (config.category === 'multi-polygon') {
    return resolveMultiPolygon(config, viewportBounds);
  }
  if (config.useWallpaperPreset) {
    return resolveWallpaperGroup(config, viewportBounds);
  }
  return resolveBaseGrid(config, viewportBounds);
}
