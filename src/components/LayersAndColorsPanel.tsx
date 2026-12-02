import React, { useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Image,
  Lock,
  RefreshCw,
  RotateCcw,
  Scan,
  Spline,
  Target,
  Trash2,
  Unlock,
} from 'lucide-react';
import { createLayerId, resolveLayerColor } from '../engine/bezierUtils.ts';
import { readImageFile } from '../engine/imageCache.ts';
import { computeSlotExportBox } from '../export/pngExporter.ts';
import { extractPatternStudioMeta } from '../export/pngMetadata.ts';
import { usePatternStore } from '../store/usePatternStore.ts';
import type { BitmapLayer, PatternLayer, TileSlot } from '../types/pattern.ts';

interface LayersAndColorsPanelProps {
  slots: TileSlot[];
}

export const LayersAndColorsPanel: React.FC<LayersAndColorsPanelProps> = ({
  slots,
}) => {
  const { state, dispatch } = usePatternStore();
  const { config, selectedLayerId, selectedSlotId } = state;

  const autoImportInputRef = useRef<HTMLInputElement | null>(null);
  const freeImportInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const selectedLayer =
    config.layers.find((l) => l.id === selectedLayerId) ?? null;

  // Show topmost layers first in the list (reverse of draw order)
  const reversedLayers = [...config.layers].reverse();

  const slotName = (slotId: string) =>
    slots.find((s) => s.id === slotId)?.name ?? slotId;

  const updateLayer = (patch: Partial<PatternLayer>) => {
    if (!selectedLayer) return;
    dispatch({ type: 'UPDATE_LAYER', layerId: selectedLayer.id, patch });
  };

  const handleImportImage = async (
    file: File,
    mode: 'auto-align' | 'free'
  ) => {
    const loaded = await readImageFile(file);
    const meta = extractPatternStudioMeta(loaded.bytes);

    if (mode === 'auto-align' || (meta && meta.slotBounds)) {
      const targetSlotId =
        meta?.slotId && slots.some((s) => s.id === meta.slotId)
          ? meta.slotId
          : selectedSlotId;
      const targetSlot = slots.find((s) => s.id === targetSlotId) ?? slots[0];
      const bleed = meta?.bleedRatio ?? config.exportBleedRatio;
      const box = meta?.slotBounds ?? computeSlotExportBox(targetSlot, bleed);
      const cx = (box.minX + box.maxX) * 0.5;
      const cy = (box.minY + box.maxY) * 0.5;

      const bitmapLayer: BitmapLayer = {
        id: createLayerId('bmp'),
        slotId: targetSlot.id,
        name: loaded.fileName.replace(/\.[^.]+$/, '') || 'Photoshop Art',
        visible: true,
        locked: false,
        opacity: 1,
        transform: { x: cx, y: cy, scaleX: 1, scaleY: 1, rotation: 0 },
        fillEnabled: false,
        fillColor: '#ffffff',
        strokeEnabled: false,
        strokeColor: '#ffffff',
        strokeWidth: 0,
        kind: 'bitmap',
        dataUrl: loaded.dataUrl,
        naturalWidth: loaded.naturalWidth,
        naturalHeight: loaded.naturalHeight,
        width: box.maxX - box.minX,
        height: box.maxY - box.minY,
        autoAligned: true,
        bleedRatio: bleed,
        fileName: loaded.fileName,
      };
      dispatch({ type: 'ADD_LAYER', layer: bitmapLayer });
      return;
    }

    // Free external image: fit comfortably inside active slot (~70% of tileSize)
    const targetSize = Math.max(40, config.tileSize * 0.7);
    const aspect = loaded.naturalWidth / Math.max(1, loaded.naturalHeight);
    const w = aspect >= 1 ? targetSize : targetSize * aspect;
    const h = aspect >= 1 ? targetSize / aspect : targetSize;

    const bitmapLayer: BitmapLayer = {
      id: createLayerId('bmp'),
      slotId: selectedSlotId,
      name: loaded.fileName.replace(/\.[^.]+$/, '') || 'Image',
      visible: true,
      locked: false,
      opacity: 1,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
      fillEnabled: false,
      fillColor: '#ffffff',
      strokeEnabled: false,
      strokeColor: '#ffffff',
      strokeWidth: 0,
      kind: 'bitmap',
      dataUrl: loaded.dataUrl,
      naturalWidth: loaded.naturalWidth,
      naturalHeight: loaded.naturalHeight,
      width: w,
      height: h,
      autoAligned: false,
      fileName: loaded.fileName,
    };
    dispatch({ type: 'ADD_LAYER', layer: bitmapLayer });
  };

  const handleHotSwap = async (file: File) => {
    if (!selectedLayer || selectedLayer.kind !== 'bitmap') return;
    const loaded = await readImageFile(file);
    dispatch({
      type: 'REPLACE_BITMAP_DATA',
      layerId: selectedLayer.id,
      dataUrl: loaded.dataUrl,
      naturalWidth: loaded.naturalWidth,
      naturalHeight: loaded.naturalHeight,
      fileName: loaded.fileName,
    });
  };

  const effectiveFill = selectedLayer
    ? resolveLayerColor(
        selectedLayer.fillColor,
        selectedLayer.fillSwatchId,
        config.swatches
      )
    : '#38bdf8';

  const effectiveStroke = selectedLayer
    ? resolveLayerColor(
        selectedLayer.strokeColor,
        selectedLayer.strokeSwatchId,
        config.swatches
      )
    : '#f8fafc';

  return (
    <>
      {/* Hidden file inputs for Bitmap Import & Hot-Swap */}
      <input
        ref={autoImportInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportImage(f, 'auto-align');
          e.target.value = '';
        }}
      />
      <input
        ref={freeImportInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportImage(f, 'free');
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleHotSwap(f);
          e.target.value = '';
        }}
      />

      {/* COMPACT ACTIVE SLOT SWITCHER (multi-slot tilings only) */}
      {slots.length > 1 && (
        <div className="section-block">
          <div className="section-title">
            <span>Active Slot</span>
          </div>
          <div className="slot-chip-row">
            {slots.map((slot) => {
              const isSelected = slot.id === selectedSlotId;
              const slotColor = config.slotColors[slot.id] ?? slot.defaultFill;
              return (
                <button
                  key={slot.id}
                  type="button"
                  className={`btn btn-xs ${isSelected ? 'active' : ''}`}
                  onClick={() => dispatch({ type: 'SELECT_SLOT', slotId: slot.id })}
                  title={`Draw and edit in slot ${slot.name}`}
                >
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 3,
                      background: slotColor,
                      border: '1px solid rgba(255,255,255,0.28)',
                      flexShrink: 0,
                    }}
                  />
                  <span>{slot.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 1. LAYERS LIST & BITMAP IMPORT */}
      <div className="section-block">
        <div className="section-title">
          <span>Layers ({config.layers.length})</span>
          <span className="mono" style={{ fontSize: 10 }}>
            Slot: {slotName(selectedSlotId)}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button
            className="btn btn-xs"
            onClick={() => autoImportInputRef.current?.click()}
            title="Import a Photoshop-edited PNG auto-aligned 1:1 to the tile (even without metadata)"
          >
            <Scan size={12} />
            <span>Reimport (1:1)</span>
          </button>
          <button
            className="btn btn-xs"
            onClick={() => freeImportInputRef.current?.click()}
            title="Insert any external PNG/JPG/WebP with free position and scale"
          >
            <Image size={12} />
            <span>Free Image</span>
          </button>
        </div>

        {reversedLayers.length === 0 ? (
          <div
            style={{
              fontSize: 11.5,
              color: 'var(--text-muted)',
              padding: '10px 8px',
              background: 'var(--bg-surface)',
              borderRadius: 7,
              border: '1px dashed var(--border-subtle)',
              lineHeight: 1.45,
            }}
          >
            No shapes or images yet. Draw with the tools on the left or drag a
            PNG/JPG image directly onto the canvas!
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {reversedLayers.map((layer) => {
              const isSelected = layer.id === selectedLayerId;
              const swatchHex = resolveLayerColor(
                layer.fillColor,
                layer.fillSwatchId,
                config.swatches
              );
              return (
                <div
                  key={layer.id}
                  className={`layer-row ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    dispatch({ type: 'SELECT_LAYER', layerId: layer.id });
                    dispatch({ type: 'SELECT_SLOT', slotId: layer.slotId });
                  }}
                >
                  {layer.kind === 'bitmap' ? (
                    <img
                      src={layer.dataUrl}
                      alt=""
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: 3,
                        objectFit: 'cover',
                        border: '1px solid var(--border-strong)',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 3,
                        background: layer.fillEnabled ? swatchHex : 'transparent',
                        border: `2px solid ${
                          layer.strokeEnabled
                            ? resolveLayerColor(
                                layer.strokeColor,
                                layer.strokeSwatchId,
                                config.swatches
                              )
                            : swatchHex
                        }`,
                        flexShrink: 0,
                      }}
                    />
                  )}

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        opacity: layer.visible ? 1 : 0.45,
                      }}
                    >
                      {layer.name}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {slotName(layer.slotId)} •{' '}
                      {layer.kind === 'bitmap'
                        ? layer.autoAligned
                          ? 'Bitmap 1:1'
                          : 'Free Bitmap'
                        : layer.kind === 'path'
                        ? `${layer.anchors.length} nodes`
                        : layer.primitive}
                    </div>
                  </div>

                  <div
                    className="layer-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      className={`icon-btn ${layer.visible ? '' : 'active'}`}
                      onClick={() =>
                        dispatch({
                          type: 'UPDATE_LAYER',
                          layerId: layer.id,
                          patch: { visible: !layer.visible },
                        })
                      }
                      title={layer.visible ? 'Hide layer' : 'Show layer'}
                    >
                      {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                    <button
                      className={`icon-btn ${layer.locked ? 'active' : ''}`}
                      onClick={() =>
                        dispatch({
                          type: 'UPDATE_LAYER',
                          layerId: layer.id,
                          patch: { locked: !layer.locked },
                        })
                      }
                      title={layer.locked ? 'Unlock' : 'Lock'}
                    >
                      {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() =>
                        dispatch({
                          type: 'REORDER_LAYER',
                          layerId: layer.id,
                          direction: 'up',
                        })
                      }
                      title="Move up"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() =>
                        dispatch({
                          type: 'REORDER_LAYER',
                          layerId: layer.id,
                          direction: 'down',
                        })
                      }
                      title="Move down"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() =>
                        dispatch({ type: 'DUPLICATE_LAYER', layerId: layer.id })
                      }
                      title="Duplicate (Ctrl+D)"
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() =>
                        dispatch({ type: 'DELETE_LAYER', layerId: layer.id })
                      }
                      title="Delete (Del)"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. SELECTED LAYER PROPERTIES */}
      {selectedLayer && (
        <div className="section-block">
          <div className="section-title">
            <span>Selected Object</span>
            {selectedLayer.kind === 'path' && (
              <button
                className={`btn btn-xs ${state.activeTool === 'node' ? 'active' : ''}`}
                onClick={() => dispatch({ type: 'SET_TOOL', tool: 'node' })}
                title="Edit Bezier nodes and handles (Shortcut: A)"
              >
                <Spline size={11} />
                <span>Edit Nodes</span>
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input
              type="text"
              className="text-input"
              value={selectedLayer.name}
              onChange={(e) => updateLayer({ name: e.target.value })}
              placeholder="Layer name"
            />
            <select
              className="select-input"
              value={selectedLayer.slotId}
              onChange={(e) => {
                updateLayer({ slotId: e.target.value });
                dispatch({ type: 'SELECT_SLOT', slotId: e.target.value });
              }}
            >
              {slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Bitmap-specific controls (Hot-Swap & 1:1 Alignment) */}
          {selectedLayer.kind === 'bitmap' && (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: 6,
                  background: 'var(--bg-surface)',
                  borderRadius: 7,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <img
                  src={selectedLayer.dataUrl}
                  alt={selectedLayer.name}
                  className="bitmap-thumb"
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {selectedLayer.fileName ?? 'Image'}
                  </div>
                  <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                    {selectedLayer.naturalWidth} × {selectedLayer.naturalHeight} px
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn btn-xs"
                  style={{ flex: 1 }}
                  onClick={() => replaceInputRef.current?.click()}
                  title="Swap image file while keeping position, scale, rotation, and opacity"
                >
                  <RefreshCw size={12} />
                  <span>Replace Image (Hot-Swap)</span>
                </button>
                <button
                  className={`btn btn-xs ${selectedLayer.autoAligned ? 'active' : ''}`}
                  onClick={() =>
                    updateLayer({ autoAligned: !selectedLayer.autoAligned })
                  }
                  title="Lock or unlock manual position/scale adjustments"
                >
                  {selectedLayer.autoAligned ? 'Locked 1:1' : 'Free'}
                </button>
              </div>

              <div className="control-row">
                <div className="control-header">
                  <span>Fit 1:1 with Bleed</span>
                  <span className="mono">
                    {Math.round((selectedLayer.bleedRatio ?? config.exportBleedRatio) * 100)}%
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 5 }}>
                  {[0, 0.1, 0.15, 0.25].map((bleed) => (
                    <button
                      key={bleed}
                      className="btn btn-xs"
                      style={{ flex: 1 }}
                      onClick={() => {
                        const slot =
                          slots.find((s) => s.id === selectedLayer.slotId) ?? slots[0];
                        if (!slot) return;
                        dispatch({
                          type: 'REALIGN_BITMAP_TO_SLOT',
                          layerId: selectedLayer.id,
                          slotBounds: computeSlotExportBox(slot, bleed),
                          bleedRatio: bleed,
                        });
                      }}
                    >
                      {Math.round(bleed * 100)}%
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Opacity */}
          <div className="control-row">
            <div className="control-header">
              <span>Opacity</span>
              <span className="mono">{Math.round(selectedLayer.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={selectedLayer.opacity}
              onChange={(e) =>
                updateLayer({ opacity: parseFloat(e.target.value) })
              }
            />
          </div>

          {/* Vector Fill & Stroke Controls (non-bitmap only) */}
          {selectedLayer.kind !== 'bitmap' && (
            <>
              {!(
                selectedLayer.kind === 'primitive' &&
                selectedLayer.primitive === 'line'
              ) && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    justifyContent: 'space-between',
                  }}
                >
                  <button
                    className={`btn btn-xs ${selectedLayer.fillEnabled ? 'active' : ''}`}
                    onClick={() =>
                      updateLayer({ fillEnabled: !selectedLayer.fillEnabled })
                    }
                  >
                    Fill: {selectedLayer.fillEnabled ? 'Yes' : 'No'}
                  </button>

                  {selectedLayer.fillEnabled && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {selectedLayer.fillSwatchId && (
                        <span className="brand-badge" style={{ fontSize: 9.5 }}>
                          Linked
                        </span>
                      )}
                      <input
                        type="color"
                        className="color-input"
                        value={effectiveFill}
                        onChange={(e) =>
                          updateLayer({
                            fillColor: e.target.value,
                            fillSwatchId: null,
                          })
                        }
                      />
                    </div>
                  )}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  justifyContent: 'space-between',
                }}
              >
                <button
                  className={`btn btn-xs ${selectedLayer.strokeEnabled ? 'active' : ''}`}
                  onClick={() =>
                    updateLayer({ strokeEnabled: !selectedLayer.strokeEnabled })
                  }
                >
                    Stroke: {selectedLayer.strokeEnabled ? 'Yes' : 'No'}
                </button>

                {selectedLayer.strokeEnabled && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="range"
                      min={0.5}
                      max={24}
                      step={0.5}
                      value={selectedLayer.strokeWidth}
                      onChange={(e) =>
                        updateLayer({ strokeWidth: parseFloat(e.target.value) })
                      }
                      style={{ width: 82 }}
                    />
                    <span className="mono" style={{ fontSize: 10.5, width: 28 }}>
                      {selectedLayer.strokeWidth}px
                    </span>
                    <input
                      type="color"
                      className="color-input"
                      value={effectiveStroke}
                      onChange={(e) =>
                        updateLayer({
                          strokeColor: e.target.value,
                          strokeSwatchId: null,
                        })
                      }
                    />
                  </div>
                )}
              </div>

              {/* Quick linked swatches strip */}
              {config.swatches.length > 0 && (
                <div className="quick-swatch-row" title="Click = Fill • Shift+Click = Stroke">
                  <span style={{ fontSize: 10.5, color: 'var(--text-muted)', marginRight: 2 }}>
                    Palette:
                  </span>
                  {config.swatches.map((sw) => {
                    const isLinked =
                      selectedLayer.fillSwatchId === sw.id ||
                      selectedLayer.strokeSwatchId === sw.id;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        className={`quick-swatch-dot ${isLinked ? 'linked' : ''}`}
                        style={{ background: sw.hex }}
                        onClick={(e) => {
                          if (e.shiftKey) {
                            updateLayer({
                              strokeEnabled: true,
                              strokeColor: sw.hex,
                              strokeSwatchId: sw.id,
                            });
                          } else {
                            updateLayer({
                              fillEnabled: true,
                              fillColor: sw.hex,
                              fillSwatchId: sw.id,
                            });
                          }
                        }}
                        title={`${sw.name}: Click = Fill • Shift+Click = Stroke`}
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* Primitive-specific controls */}
          {selectedLayer.kind === 'primitive' &&
            (selectedLayer.primitive === 'polygon' ||
              selectedLayer.primitive === 'star') && (
              <div className="control-row">
                <div className="control-header">
                  <span>
                    {selectedLayer.primitive === 'star' ? 'Points' : 'Sides'}
                  </span>
                  <span className="mono">{selectedLayer.sides ?? 5}</span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={16}
                  step={1}
                  value={selectedLayer.sides ?? 5}
                  onChange={(e) =>
                    updateLayer({ sides: parseInt(e.target.value, 10) })
                  }
                />
              </div>
            )}

          {selectedLayer.kind === 'primitive' &&
            selectedLayer.primitive === 'star' && (
              <div className="control-row">
                <div className="control-header">
                  <span>Star Inner Radius</span>
                  <span className="mono">
                    {Math.round((selectedLayer.innerRadiusRatio ?? 0.45) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.18}
                  max={0.85}
                  step={0.02}
                  value={selectedLayer.innerRadiusRatio ?? 0.45}
                  onChange={(e) =>
                    updateLayer({ innerRadiusRatio: parseFloat(e.target.value) })
                  }
                />
              </div>
            )}

          {selectedLayer.kind === 'path' && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className={`btn btn-xs ${selectedLayer.closed ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => updateLayer({ closed: !selectedLayer.closed })}
              >
                {selectedLayer.closed ? 'Closed Path' : 'Open Path'}
              </button>
            </div>
          )}

          {/* Quick Transform Actions */}
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            <button
              className="btn btn-xs"
              onClick={() =>
                updateLayer({
                  transform: {
                    ...selectedLayer.transform,
                    scaleX: -selectedLayer.transform.scaleX,
                  },
                })
              }
              title="Flip horizontally"
            >
              <FlipHorizontal size={11} />
              <span>Flip H</span>
            </button>
            <button
              className="btn btn-xs"
              onClick={() =>
                updateLayer({
                  transform: {
                    ...selectedLayer.transform,
                    scaleY: -selectedLayer.transform.scaleY,
                  },
                })
              }
              title="Flip vertically"
            >
              <FlipVertical size={11} />
              <span>Flip V</span>
            </button>
            <button
              className="btn btn-xs"
              onClick={() =>
                updateLayer({
                  transform: { ...selectedLayer.transform, x: 0, y: 0 },
                })
              }
              title="Center shape in tile"
            >
              <Target size={11} />
              <span>Center</span>
            </button>
            <button
              className="btn btn-xs"
              onClick={() =>
                updateLayer({
                  transform: {
                    ...selectedLayer.transform,
                    rotation: 0,
                    scaleX: Math.abs(selectedLayer.transform.scaleX),
                    scaleY: Math.abs(selectedLayer.transform.scaleY),
                  },
                })
              }
              title="Reset rotation"
            >
              <RotateCcw size={11} />
              <span>0°</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
