import React, { useState } from 'react';
import {
  FlipHorizontal,
  FlipVertical,
  Grid,
  Layers,
  PenTool,
  RotateCw,
  Shapes,
} from 'lucide-react';
import { BASE_GRID_META } from '../engine/gridEngine.ts';
import { MULTI_POLYGON_META, type MultiPolygonGroup } from '../engine/multiTileEngine.ts';
import { WALLPAPER_GROUPS_META } from '../engine/symmetryEngine.ts';
import { usePatternStore } from '../store/usePatternStore.ts';
import type { BaseGridType, DemoMotifStyle, TileSlot } from '../types/pattern.ts';
import { LayersAndColorsPanel } from './LayersAndColorsPanel.tsx';

interface InspectorPanelProps {
  slots: TileSlot[];
  isPeriodic: boolean;
}

type InspectorTab = 'draw' | 'grids' | 'multi';

const MULTI_GROUP_TITLES: Record<MultiPolygonGroup, string> = {
  archimedean: '8 Tesselações Arquimedianas (Multi-Polígonos)',
  'classical-dual': 'Pentagonais, Duais & Islâmicos',
  'quasi-periodic': 'Quasi-Periódicos (Penrose)',
};

const MOTIF_LABELS: Array<{ id: DemoMotifStyle; label: string }> = [
  { id: 'rings', label: 'Anéis de Borda' },
  { id: 'directional', label: 'Direcional' },
  { id: 'botanical', label: 'Botânico' },
  { id: 'none', label: 'Nenhum' },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  slots,
  isPeriodic,
}) => {
  const { state, dispatch } = usePatternStore();
  const { config, selectedSlotId } = state;
  const [activeTab, setActiveTab] = useState<InspectorTab>('draw');

  const isMultiCategory = config.category === 'multi-polygon';
  const showAspectSlider =
    !isMultiCategory &&
    ((config.useWallpaperPreset &&
      ['p1', 'p2', 'pm', 'pg', 'cm', 'pmm', 'pmg', 'pgg', 'cmm'].includes(
        config.wallpaperGroup
      )) ||
      (!config.useWallpaperPreset &&
        ['rectangle', 'brick-h', 'brick-v', 'parallelogram'].includes(
          config.gridType
        )));

  const showBrickSlider =
    !isMultiCategory &&
    !config.useWallpaperPreset &&
    (config.gridType === 'brick-h' || config.gridType === 'brick-v');

  const showAngleSlider =
    !isMultiCategory &&
    !config.useWallpaperPreset &&
    (config.gridType === 'rhombic' || config.gridType === 'parallelogram');

  const isPenrose =
    isMultiCategory &&
    (config.multiPolygonPreset === 'penrose-p2' ||
      config.multiPolygonPreset === 'penrose-p3');

  return (
    <aside className="inspector-panel">
      {/* Top 3 Tabs */}
      <div className="tab-bar">
        <button
          className={`tab-btn ${activeTab === 'draw' ? 'active' : ''}`}
          onClick={() => setActiveTab('draw')}
        >
          <PenTool size={13} />
          <span>Desenho</span>
        </button>
        <button
          className={`tab-btn ${activeTab === 'grids' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('grids');
            dispatch({ type: 'UPDATE_CONFIG', patch: { category: 'grid-symmetry' } });
          }}
        >
          <Grid size={13} />
          <span>Grids</span>
        </button>
        <button
          className={`tab-btn ${activeTab === 'multi' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('multi');
            dispatch({ type: 'UPDATE_CONFIG', patch: { category: 'multi-polygon' } });
          }}
        >
          <Shapes size={13} />
          <span>Multi</span>
        </button>
      </div>

      <div className="inspector-scroll">
        {/* TAB 1: DRAWING LAYERS, PROPERTIES & GLOBAL PALETTE */}
        {activeTab === 'draw' && <LayersAndColorsPanel slots={slots} />}

        {/* TAB 2: GRIDS & WALLPAPER SYMMETRIES */}
        {activeTab === 'grids' && (
          <>
            <div className="section-block">
              <div className="section-title">Modo Estrutural</div>
              <div className="segmented-control">
                <button
                  className={`segmented-btn ${config.useWallpaperPreset ? 'active' : ''}`}
                  onClick={() =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      patch: { useWallpaperPreset: true },
                    })
                  }
                >
                  17 Simetrias Wallpaper
                </button>
                <button
                  className={`segmented-btn ${!config.useWallpaperPreset ? 'active' : ''}`}
                  onClick={() =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      patch: { useWallpaperPreset: false },
                    })
                  }
                >
                  Grid Base + Matriz
                </button>
              </div>
            </div>

            {config.useWallpaperPreset ? (
              <div className="section-block">
                <div className="section-title">
                  <span>Grupos de Simetria (Wallpaper)</span>
                  <span className="mono">{config.wallpaperGroup}</span>
                </div>
                <div className="preset-grid">
                  {WALLPAPER_GROUPS_META.map((grp) => (
                    <button
                      key={grp.id}
                      className={`preset-card ${
                        config.wallpaperGroup === grp.id ? 'active' : ''
                      }`}
                      onClick={() =>
                        dispatch({
                          type: 'UPDATE_CONFIG',
                          patch: { wallpaperGroup: grp.id },
                        })
                      }
                      title={grp.description}
                    >
                      <span className="preset-code mono">{grp.code}</span>
                      <span className="preset-name">{grp.label}</span>
                      <span className="preset-sub">{grp.family}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="section-block">
                  <div className="section-title">Malha Base (9 Tipos)</div>
                  <div className="preset-grid">
                    {(Object.keys(BASE_GRID_META) as BaseGridType[]).map((key) => (
                      <button
                        key={key}
                        className={`preset-card ${
                          config.gridType === key ? 'active' : ''
                        }`}
                        onClick={() =>
                          dispatch({
                            type: 'UPDATE_CONFIG',
                            patch: { gridType: key },
                          })
                        }
                        title={BASE_GRID_META[key].description}
                      >
                        <span className="preset-name">{BASE_GRID_META[key].label}</span>
                        <span className="preset-sub">
                          {BASE_GRID_META[key].description}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="section-block">
                  <div className="section-title">
                    <span>Matriz de Rotação por Tile</span>
                    <button
                      className={`btn btn-xs ${config.tileMatrix.enabled ? 'active' : ''}`}
                      onClick={() =>
                        dispatch({
                          type: 'TOGGLE_MATRIX_ENABLED',
                          enabled: !config.tileMatrix.enabled,
                        })
                      }
                    >
                      {config.tileMatrix.enabled ? 'Ativa' : 'Desativada'}
                    </button>
                  </div>

                  {config.tileMatrix.enabled && (
                    <>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className={`btn btn-xs ${config.tileMatrix.size === 2 ? 'active' : ''}`}
                          onClick={() => dispatch({ type: 'SET_MATRIX_SIZE', size: 2 })}
                        >
                          Bloco 2x2
                        </button>
                        <button
                          className={`btn btn-xs ${config.tileMatrix.size === 3 ? 'active' : ''}`}
                          onClick={() => dispatch({ type: 'SET_MATRIX_SIZE', size: 3 })}
                        >
                          Bloco 3x3
                        </button>
                      </div>

                      <div
                        className="matrix-grid"
                        style={{
                          gridTemplateColumns: `repeat(${config.tileMatrix.size}, 1fr)`,
                        }}
                      >
                        {config.tileMatrix.cells.map((cell, idx) => (
                          <div key={idx} className="matrix-cell">
                            <button
                              className="btn btn-xs"
                              style={{ width: '100%' }}
                              onClick={() =>
                                dispatch({
                                  type: 'CYCLE_MATRIX_CELL_ROTATION',
                                  index: idx,
                                })
                              }
                              title="Girar este tile da matriz"
                            >
                              <RotateCw size={11} />
                              <span className="mono">{cell.rotationSteps}x</span>
                            </button>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                className={`btn btn-xs ${cell.flipX ? 'active' : ''}`}
                                onClick={() =>
                                  dispatch({
                                    type: 'TOGGLE_MATRIX_CELL_FLIP',
                                    index: idx,
                                    axis: 'x',
                                  })
                                }
                                title="Espelhar horizontalmente"
                              >
                                <FlipHorizontal size={11} />
                              </button>
                              <button
                                className={`btn btn-xs ${cell.flipY ? 'active' : ''}`}
                                onClick={() =>
                                  dispatch({
                                    type: 'TOGGLE_MATRIX_CELL_FLIP',
                                    index: idx,
                                    axis: 'y',
                                  })
                                }
                                title="Espelhar verticalmente"
                              >
                                <FlipVertical size={11} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {/* TAB 3: MULTI-POLYGON TESSELLATIONS */}
        {activeTab === 'multi' && (
          <>
            {(['archimedean', 'classical-dual', 'quasi-periodic'] as MultiPolygonGroup[]).map(
              (groupKey) => {
                const items = MULTI_POLYGON_META.filter((m) => m.group === groupKey);
                return (
                  <div key={groupKey} className="section-block">
                    <div className="section-title">{MULTI_GROUP_TITLES[groupKey]}</div>
                    <div className="preset-grid">
                      {items.map((item) => (
                        <button
                          key={item.id}
                          className={`preset-card ${
                            config.multiPolygonPreset === item.id ? 'active' : ''
                          }`}
                          onClick={() => {
                            dispatch({
                              type: 'UPDATE_CONFIG',
                              patch: { multiPolygonPreset: item.id },
                            });
                            dispatch({ type: 'SELECT_SLOT', slotId: 'slot-a' });
                          }}
                          title={item.description}
                        >
                          <span className="preset-code mono">{item.code}</span>
                          <span className="preset-name">{item.label}</span>
                          <span className="preset-sub">{item.slotCountLabel}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }
            )}

            {!isPeriodic && (
              <div className="notice-box">
                <strong>Modo Quasi-Periódico (Penrose):</strong> Este padrão nunca se
                repete igualmente no plano. Ele exportará em PNG/SVG em qualquer tamanho,
                mas não gera um módulo retangular repetível infinito.
              </div>
            )}
          </>
        )}

        {/* GEOMETRIC PARAMETERS (when on Grids or Multi tab) */}
        {activeTab !== 'draw' && (
          <div className="section-block">
            <div className="section-title">Parâmetros da Malha</div>

            <div className="control-row">
              <div className="control-header">
                <span>Tamanho Base</span>
                <span className="mono">{config.tileSize} px</span>
              </div>
              <input
                type="range"
                min={60}
                max={320}
                step={4}
                value={config.tileSize}
                onChange={(e) =>
                  dispatch({
                    type: 'UPDATE_CONFIG',
                    patch: { tileSize: parseInt(e.target.value, 10) },
                  })
                }
              />
            </div>

            {showAspectSlider && (
              <div className="control-row">
                <div className="control-header">
                  <span>Proporção (Altura / Largura)</span>
                  <span className="mono">{config.aspectRatio.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.45}
                  max={2.0}
                  step={0.05}
                  value={config.aspectRatio}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      patch: { aspectRatio: parseFloat(e.target.value) },
                    })
                  }
                />
              </div>
            )}

            {showBrickSlider && (
              <div className="control-row">
                <div className="control-header">
                  <span>Deslocamento Tijolo</span>
                  <span className="mono">{Math.round(config.brickOffset * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.brickOffset}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      patch: { brickOffset: parseFloat(e.target.value) },
                    })
                  }
                />
                <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                  {[
                    { label: '1/2', val: 0.5 },
                    { label: '1/3', val: 1 / 3 },
                    { label: '1/4', val: 0.25 },
                  ].map((q) => (
                    <button
                      key={q.label}
                      className="btn btn-xs"
                      onClick={() =>
                        dispatch({
                          type: 'UPDATE_CONFIG',
                          patch: { brickOffset: q.val },
                        })
                      }
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {showAngleSlider && (
              <div className="control-row">
                <div className="control-header">
                  <span>Ângulo da Malha</span>
                  <span className="mono">{config.shearAngleDeg}°</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={150}
                  step={1}
                  value={config.shearAngleDeg}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      patch: { shearAngleDeg: parseInt(e.target.value, 10) },
                    })
                  }
                />
              </div>
            )}

            {isPenrose && (
              <div className="control-row">
                <div className="control-header">
                  <span>Gerações Penrose</span>
                  <span className="mono">{config.penroseGenerations}</span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={6}
                  step={1}
                  value={config.penroseGenerations}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      patch: { penroseGenerations: parseInt(e.target.value, 10) },
                    })
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* SLOTS & APPEARANCE (always available below) */}
        <div className="section-block">
          <div className="section-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Layers size={13} /> Slots de Polígonos ({slots.length})
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {slots.map((slot) => {
              const isSelected = slot.id === selectedSlotId;
              const currentColor = config.slotColors[slot.id] ?? slot.defaultFill;
              return (
                <div
                  key={slot.id}
                  className={`slot-row ${isSelected ? 'active' : ''}`}
                  onClick={() => dispatch({ type: 'SELECT_SLOT', slotId: slot.id })}
                >
                  <input
                    type="color"
                    className="color-input"
                    value={currentColor}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      dispatch({
                        type: 'SET_SLOT_COLOR',
                        slotId: slot.id,
                        color: e.target.value,
                      })
                    }
                    title="Cor base deste polígono"
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 12 }}>{slot.name}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                      {slot.polygon.length} vértices
                    </div>
                  </div>
                  {isSelected && (
                    <span className="brand-badge" style={{ fontSize: 10 }}>
                      Ativo
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 6,
            }}
          >
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Coloração Alternada (Escher)
            </span>
            <button
              className={`btn btn-xs ${config.alternatingColoring ? 'active' : ''}`}
              onClick={() =>
                dispatch({
                  type: 'UPDATE_CONFIG',
                  patch: { alternatingColoring: !config.alternatingColoring },
                })
              }
            >
              {config.alternatingColoring ? 'Ligada' : 'Desligada'}
            </button>
          </div>

          {config.alternatingColoring && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {config.alternatingPalette.map((col, idx) => (
                <input
                  key={idx}
                  type="color"
                  className="color-input"
                  value={col}
                  onChange={(e) =>
                    dispatch({
                      type: 'SET_ALTERNATING_PALETTE_COLOR',
                      index: idx,
                      color: e.target.value,
                    })
                  }
                  title={`Cor alternada ${idx + 1}`}
                />
              ))}
            </div>
          )}

          <div className="control-row" style={{ marginTop: 6 }}>
            <div className="control-header">
              <span>Motivo de Teste (Simetria e Bordas)</span>
            </div>
            <div className="preset-grid">
              {MOTIF_LABELS.map((m) => (
                <button
                  key={m.id}
                  className={`btn btn-xs ${config.demoMotif === m.id ? 'active' : ''}`}
                  onClick={() =>
                    dispatch({ type: 'UPDATE_CONFIG', patch: { demoMotif: m.id } })
                  }
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 6,
            }}
          >
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Fundo do Canvas
            </span>
            <input
              type="color"
              className="color-input"
              value={config.backgroundColor}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_CONFIG',
                  patch: { backgroundColor: e.target.value },
                })
              }
            />
          </div>
        </div>
      </div>
    </aside>
  );
};
