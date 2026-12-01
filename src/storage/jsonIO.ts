import { downloadExportFile } from '../export/pngExporter.ts';
import type { PatternConfig } from '../types/pattern.ts';

/**
 * Portable `.pattern.json` serialization & forward-compatible import helpers.
 * Pure TypeScript (no DOM dependencies) so it can be unit-tested in Node.
 */

export interface PatternJsonEnvelope {
  format: 'pattern-studio-project';
  version: 1;
  exportedAt: string;
  name: string;
  config: PatternConfig;
}

/** Strips characters that are invalid in Windows filenames. */
export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '-');
  return cleaned.length > 0 ? cleaned.slice(0, 80) : 'pattern';
}

/**
 * Merges an imported/stored partial PatternConfig with a complete fallback config,
 * ensuring older saves or partial files always contain every required field.
 */
export function normalizeImportedConfig(
  raw: Partial<PatternConfig> | null | undefined,
  fallback: PatternConfig
): PatternConfig {
  if (!raw || typeof raw !== 'object') {
    return JSON.parse(JSON.stringify(fallback)) as PatternConfig;
  }

  return {
    ...fallback,
    ...raw,
    tileMatrix: {
      enabled: raw.tileMatrix?.enabled ?? fallback.tileMatrix.enabled,
      size: raw.tileMatrix?.size === 3 ? 3 : 2,
      cells:
        Array.isArray(raw.tileMatrix?.cells) && raw.tileMatrix.cells.length > 0
          ? raw.tileMatrix.cells.map((c) => ({
              rotationSteps: Number(c.rotationSteps) || 0,
              flipX: Boolean(c.flipX),
              flipY: Boolean(c.flipY),
            }))
          : fallback.tileMatrix.cells.map((c) => ({ ...c })),
    },
    tileRotation: {
      rule:
        raw.tileRotation?.rule ??
        (raw.tileMatrix?.enabled ? 'matrix' : fallback.tileRotation.rule),
      stepX: Number.isFinite(raw.tileRotation?.stepX)
        ? Number(raw.tileRotation?.stepX)
        : fallback.tileRotation.stepX,
      stepY: Number.isFinite(raw.tileRotation?.stepY)
        ? Number(raw.tileRotation?.stepY)
        : fallback.tileRotation.stepY,
      checkerStep: Number.isFinite(raw.tileRotation?.checkerStep)
        ? Number(raw.tileRotation?.checkerStep)
        : fallback.tileRotation.checkerStep,
      seed: Number.isFinite(raw.tileRotation?.seed)
        ? Number(raw.tileRotation?.seed)
        : fallback.tileRotation.seed,
      allowRandomFlip: Boolean(
        raw.tileRotation?.allowRandomFlip ?? fallback.tileRotation.allowRandomFlip
      ),
      targetSlotId:
        typeof raw.tileRotation?.targetSlotId === 'string'
          ? raw.tileRotation.targetSlotId
          : fallback.tileRotation.targetSlotId,
      overrides:
        raw.tileRotation?.overrides && typeof raw.tileRotation.overrides === 'object'
          ? { ...raw.tileRotation.overrides }
          : {},
    },
    patternExtent:
      Number.isFinite(raw.patternExtent) && Number(raw.patternExtent) >= 0
        ? Math.min(40, Math.round(Number(raw.patternExtent)))
        : fallback.patternExtent,
    slotColors: {
      ...fallback.slotColors,
      ...(raw.slotColors && typeof raw.slotColors === 'object' ? raw.slotColors : {}),
    },
    escherEdgeCurves:
      raw.escherEdgeCurves && typeof raw.escherEdgeCurves === 'object'
        ? JSON.parse(JSON.stringify(raw.escherEdgeCurves))
        : {},
    escherVertices:
      raw.escherVertices && typeof raw.escherVertices === 'object'
        ? JSON.parse(JSON.stringify(raw.escherVertices))
        : {},
    alternatingPalette:
      Array.isArray(raw.alternatingPalette) && raw.alternatingPalette.length > 0
        ? [...raw.alternatingPalette]
        : [...fallback.alternatingPalette],
    layers: Array.isArray(raw.layers)
      ? (JSON.parse(JSON.stringify(raw.layers)) as PatternConfig['layers'])
      : [],
    swatches:
      Array.isArray(raw.swatches) && raw.swatches.length > 0
        ? (JSON.parse(JSON.stringify(raw.swatches)) as PatternConfig['swatches'])
        : fallback.swatches.map((s) => ({ ...s })),
  };
}

/** Serializes a Pattern Studio project into a pretty-printed `.pattern.json` string. */
export function serializeProjectToJson(
  name: string,
  config: PatternConfig
): string {
  const envelope: PatternJsonEnvelope = {
    format: 'pattern-studio-project',
    version: 1,
    exportedAt: new Date().toISOString(),
    name: name.trim() || 'Pattern sem nome',
    config,
  };
  return JSON.stringify(envelope, null, 2);
}

/** Parses and validates a `.pattern.json` file string, returning normalized project data. */
export function parseProjectFromJson(
  rawJson: string,
  fallbackConfig: PatternConfig
): { name: string; config: PatternConfig } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Arquivo JSON inválido ou corrompido.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Formato de projeto inválido.');
  }

  const obj = parsed as Partial<PatternJsonEnvelope>;
  if (obj.format !== 'pattern-studio-project' || !obj.config) {
    throw new Error('Este arquivo não é um projeto válido do Pattern Studio (.pattern.json).');
  }

  return {
    name:
      typeof obj.name === 'string' && obj.name.trim().length > 0
        ? obj.name.trim()
        : 'Pattern Importado',
    config: normalizeImportedConfig(obj.config, fallbackConfig),
  };
}

/** Downloads the current project as a portable `.pattern.json` file. */
export function downloadProjectJson(name: string, config: PatternConfig): void {
  const json = serializeProjectToJson(name, config);
  downloadExportFile(
    json,
    `${sanitizeFilename(name)}.pattern.json`,
    'application/json'
  );
}
