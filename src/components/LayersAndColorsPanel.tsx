import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Lock,
  Plus,
  RotateCcw,
  Spline,
  Target,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { resolveLayerColor } from '../engine/bezierUtils.ts';
import { usePatternStore } from '../store/usePatternStore.ts';
import type { PatternLayer, TileSlot } from '../types/pattern.ts';

interface LayersAndColorsPanelProps {
  slots: TileSlot[];
}

export const LayersAndColorsPanel: React.FC<LayersAndColorsPanelProps> = ({
  slots,
}) => {
  const { state, dispatch } = usePatternStore();
  const { config, selectedLayerId, selectedSlotId } = state;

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
      {/* 1. LAYERS LIST */}
      <div className="section-block">
        <div className="section-title">
          <span>Camadas ({config.layers.length})</span>
          <span className="mono" style={{ fontSize: 10 }}>
            Slot: {slotName(selectedSlotId)}
          </span>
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
            Nenhuma forma desenhada ainda. Escolha uma ferramenta na barra à esquerda
            (<strong>Caneta [P]</strong>, <strong>Mão Livre [B]</strong> ou{' '}
            <strong>Primitivas [R/O/T/Y/S/L]</strong>) e desenhe direto sobre o tile
            destacado.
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
                      {layer.kind === 'path'
                        ? `${layer.anchors.length} nós`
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
                      title={layer.visible ? 'Ocultar camada' : 'Mostrar camada'}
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
                      title={layer.locked ? 'Destravar' : 'Travar'}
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
                      title="Mover para cima"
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
                      title="Mover para baixo"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() =>
                        dispatch({ type: 'DUPLICATE_LAYER', layerId: layer.id })
                      }
                      title="Duplicar (Ctrl+D)"
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() =>
                        dispatch({ type: 'DELETE_LAYER', layerId: layer.id })
                      }
                      title="Excluir (Del)"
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
            <span>Objeto Selecionado</span>
            {selectedLayer.kind === 'path' && (
              <button
                className={`btn btn-xs ${state.activeTool === 'node' ? 'active' : ''}`}
                onClick={() => dispatch({ type: 'SET_TOOL', tool: 'node' })}
                title="Editar pontos e alças Bezier (Atalho: A)"
              >
                <Spline size={11} />
                <span>Editar Nós</span>
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input
              type="text"
              className="text-input"
              value={selectedLayer.name}
              onChange={(e) => updateLayer({ name: e.target.value })}
              placeholder="Nome da camada"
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

          {/* Opacity */}
          <div className="control-row">
            <div className="control-header">
              <span>Opacidade</span>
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

          {/* Fill Controls */}
          {!(selectedLayer.kind === 'primitive' && selectedLayer.primitive === 'line') && (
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
                onClick={() => updateLayer({ fillEnabled: !selectedLayer.fillEnabled })}
              >
                Preenchimento: {selectedLayer.fillEnabled ? 'Sim' : 'Não'}
              </button>

              {selectedLayer.fillEnabled && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {selectedLayer.fillSwatchId && (
                    <span className="brand-badge" style={{ fontSize: 9.5 }}>
                      Vinculada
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

          {/* Stroke Controls */}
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
              onClick={() => updateLayer({ strokeEnabled: !selectedLayer.strokeEnabled })}
            >
              Contorno: {selectedLayer.strokeEnabled ? 'Sim' : 'Não'}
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

          {/* Primitive-specific controls */}
          {selectedLayer.kind === 'primitive' &&
            (selectedLayer.primitive === 'polygon' ||
              selectedLayer.primitive === 'star') && (
              <div className="control-row">
                <div className="control-header">
                  <span>
                    {selectedLayer.primitive === 'star' ? 'Pontas' : 'Lados'}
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
                  <span>Raio Interno da Estrela</span>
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

          {/* Path-specific controls */}
          {selectedLayer.kind === 'path' && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className={`btn btn-xs ${selectedLayer.closed ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => updateLayer({ closed: !selectedLayer.closed })}
              >
                {selectedLayer.closed ? 'Caminho Fechado' : 'Caminho Aberto'}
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
              title="Espelhar horizontalmente"
            >
              <FlipHorizontal size={11} />
              <span>Esp. H</span>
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
              title="Espelhar verticalmente"
            >
              <FlipVertical size={11} />
              <span>Esp. V</span>
            </button>
            <button
              className="btn btn-xs"
              onClick={() =>
                updateLayer({
                  transform: { ...selectedLayer.transform, x: 0, y: 0 },
                })
              }
              title="Centralizar forma no centro do Tile"
            >
              <Target size={11} />
              <span>Centro</span>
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
              title="Resetar rotação"
            >
              <RotateCcw size={11} />
              <span>0°</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. GLOBAL LINKED COLOR PALETTE */}
      <div className="section-block">
        <div className="section-title">
          <span>Paleta Global (Cores Vinculadas)</span>
          <button
            className="btn btn-xs"
            onClick={() => dispatch({ type: 'ADD_SWATCH' })}
            title="Adicionar cor à paleta global"
          >
            <Plus size={11} />
            <span>Cor</span>
          </button>
        </div>

        <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
          Clique numa cor para aplicar no preenchimento (Shift+Clique para contorno).
          Alterar o quadradinho atualiza todas as formas vinculadas juntas.
        </div>

        <div className="swatch-grid">
          {config.swatches.map((sw) => {
            const linkedFill = selectedLayer?.fillSwatchId === sw.id;
            const linkedStroke = selectedLayer?.strokeSwatchId === sw.id;
            return (
              <div
                key={sw.id}
                className={`swatch-pill ${linkedFill || linkedStroke ? 'linked' : ''}`}
                onClick={(e) => {
                  if (!selectedLayer) return;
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
                title={`${sw.name}: Clique para aplicar no Fill • Shift+Clique para Contorno`}
              >
                <input
                  type="color"
                  className="color-input"
                  style={{ width: 18, height: 18 }}
                  value={sw.hex}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_SWATCH',
                      id: sw.id,
                      patch: { hex: e.target.value },
                    })
                  }
                />
                <span
                  style={{
                    flex: 1,
                    fontSize: 10.5,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {sw.name}
                </span>
                {config.swatches.length > 1 && (
                  <button
                    className="icon-btn"
                    style={{ padding: 1 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      dispatch({ type: 'DELETE_SWATCH', id: sw.id });
                    }}
                    title="Remover swatch"
                  >
                    <X size={10} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
};
