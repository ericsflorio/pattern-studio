import React, { useState } from 'react';
import {
  Dices,
  FlipHorizontal,
  FlipVertical,
  Grid,
  Layers,
  PenTool,
  Puzzle,
  RotateCcw,
  RotateCw,
  Shapes,
} from 'lucide-react';
import {
  ESCHER_PRESETS_META,
  hasAnyMovableEscherVertex,
  type EscherPresetGroup,
} from '../engine/escherEngine.ts';
import { BASE_GRID_META } from '../engine/gridEngine.ts';
import { MULTI_POLYGON_META, type MultiPolygonGroup } from '../engine/multiTileEngine.ts';
import { WALLPAPER_GROUPS_META } from '../engine/symmetryEngine.ts';
import { usePatternStore } from '../store/usePatternStore.ts';
import type {
  BaseGridType,
  DemoMotifStyle,
  TileRotationRuleMode,
  TileSlot,
} from '../types/pattern.ts';
import { LayersAndColorsPanel } from './LayersAndColorsPanel.tsx';

interface InspectorPanelProps {
  slots: TileSlot[];
  isPeriodic: boolean;
}

type InspectorTab = 'draw' | 'grids' | 'multi' | 'escher';

const MULTI_GROUP_TITLES: Record<MultiPolygonGroup, string> = {
  archimedean: '8 Tesselações Arquimedianas (Multi-Polígonos)',
  'classical-dual': 'Pentagonais, Duais & Islâmicos',
  'quasi-periodic': 'Quasi-Periódicos (Penrose)',
};

const ESCHER_GROUP_TITLES: Record<EscherPresetGroup, string> = {
  square: 'Quadrados Escher',
  'hex-tri': 'Hexágonos & Triângulos Escher',
  multi: 'Multi-Polígono Escher',
};

const ESCHER_PALETTES: Array<{ name: string; count: 2 | 3 | 4; colors: string[] }> = [
  { name: 'Escher Clássico', count: 3, colors: ['#1e3a5f', '#e2c799', '#8c3b2b', '#4f467a'] },
  { name: 'Répteis', count: 3, colors: ['#2d6a4f', '#e9c46a', '#264653', '#e76f51'] },
  { name: 'Oceano & Coral', count: 2, colors: ['#1d4e89', '#f79256', '#7dcfb6', '#fbd1a2'] },
  { name: 'Noite & Ouro', count: 4, colors: ['#1a1f36', '#d4a373', '#3d5a80', '#98c1d9'] },
];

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
  const isGridsCategory = config.category === 'grid-symmetry';

  const showAspectSlider =
    isGridsCategory &&
    ((config.useWallpaperPreset &&
      ['p1', 'p2', 'pm', 'pg', 'cm', 'pmm', 'pmg', 'pgg', 'cmm'].includes(
        config.wallpaperGroup
      )) ||
      (!config.useWallpaperPreset &&
        ['rectangle', 'brick-h', 'brick-v', 'parallelogram'].includes(
          config.gridType
        )));

  const showBrickSlider =
    isGridsCategory &&
    !config.useWallpaperPreset &&
    (config.gridType === 'brick-h' || config.gridType === 'brick-v');

  const showAngleSlider =
    isGridsCategory &&
    !config.useWallpaperPreset &&
    (config.gridType === 'rhombic' || config.gridType === 'parallelogram');

  const isPenrose =
    isMultiCategory &&
    (config.multiPolygonPreset === 'penrose-p2' ||
      config.multiPolygonPreset === 'penrose-p3');

  return (
    <aside className="inspector-panel">
      {/* Top 4 Tabs */}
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
        <button
          className={`tab-btn ${activeTab === 'escher' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('escher');
            const presetMeta = ESCHER_PRESETS_META.find(
              (m) => m.id === config.escherPreset
            );
            dispatch({
              type: 'UPDATE_CONFIG',
              patch: {
                category: 'escher',
                alternatingColoring: true,
                alternatingColorCount: presetMeta?.defaultColors ?? 3,
                demoMotif: 'none',
              },
            });
            dispatch({ type: 'SET_TOOL', tool: 'escher' });
          }}
        >
          <Puzzle size={13} />
          <span>Escher</span>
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

        {/* TAB 4: M.C. ESCHER MODE */}
        {activeTab === 'escher' && (
          <>
            <div className="section-block">
              <div className="section-title">Esculpir Arestas Pareadas</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className={`btn btn-xs ${state.activeTool === 'escher' ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => dispatch({ type: 'SET_TOOL', tool: 'escher' })}
                  title="Ativar ferramenta de esculpir bordas Escher (E)"
                >
                  <Puzzle size={12} />
                  <span>Esculpir Bordas (E)</span>
                </button>
                <button
                  className="btn btn-xs"
                  onClick={() => dispatch({ type: 'RANDOMIZE_ESCHER_EDGES' })}
                  title="Gerar variação orgânica aleatória nas bordas"
                >
                  <Dices size={12} />
                  <span>Orgânica</span>
                </button>
                <button
                  className="btn btn-xs"
                  onClick={() => dispatch({ type: 'RESET_ESCHER_EDGES' })}
                  title="Voltar todas as bordas para linhas retas"
                >
                  <RotateCcw size={12} />
                  <span>Retas</span>
                </button>
                {hasAnyMovableEscherVertex(config.escherPreset) && (
                  <button
                    className="btn btn-xs"
                    disabled={!config.escherVertices?.[config.escherPreset]}
                    onClick={() => dispatch({ type: 'RESET_ESCHER_VERTICES' })}
                    title="Restaurar posição original dos vértices do polígono"
                  >
                    <RotateCcw size={12} />
                    <span>Vértices</span>
                  </button>
                )}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Arraste os nós/alças livremente ou os losangos dourados (◇) para
                deformar a geometria base do tile. Use os botões flutuantes no topo
                para escolher o modo de cada nó (Quina, Livre, Simétrico, Alinhado,
                Auto) ou puxe a alça pontilhada de qualquer vértice!
              </div>
            </div>

            {(['square', 'hex-tri', 'multi'] as EscherPresetGroup[]).map((groupKey) => {
              const items = ESCHER_PRESETS_META.filter((m) => m.group === groupKey);
              return (
                <div key={groupKey} className="section-block">
                  <div className="section-title">{ESCHER_GROUP_TITLES[groupKey]}</div>
                  <div className="preset-grid">
                    {items.map((item) => (
                      <button
                        key={item.id}
                        className={`preset-card ${
                          config.escherPreset === item.id ? 'active' : ''
                        }`}
                        onClick={() => {
                          dispatch({
                            type: 'UPDATE_CONFIG',
                            patch: {
                              category: 'escher',
                              escherPreset: item.id,
                              alternatingColorCount: item.defaultColors,
                            },
                          });
                          dispatch({ type: 'SELECT_SLOT', slotId: 'slot-a' });
                          dispatch({ type: 'SELECT_ESCHER_NODE', node: null });
                        }}
                        title={item.description}
                      >
                        <span className="preset-code mono">{item.code}</span>
                        <span className="preset-name">{item.label}</span>
                        <span className="preset-sub">{item.description}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="section-block">
              <div className="section-title">Paletas Escher (Figura-Fundo)</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {([2, 3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    className={`btn btn-xs ${
                      config.alternatingColorCount === cnt ? 'active' : ''
                    }`}
                    style={{ flex: 1 }}
                    onClick={() =>
                      dispatch({
                        type: 'UPDATE_CONFIG',
                        patch: {
                          alternatingColoring: true,
                          alternatingColorCount: cnt,
                        },
                      })
                    }
                  >
                    {cnt} Cores
                  </button>
                ))}
              </div>
              <div className="preset-grid">
                {ESCHER_PALETTES.map((pal) => (
                  <button
                    key={pal.name}
                    className="preset-card"
                    onClick={() =>
                      dispatch({
                        type: 'APPLY_ESCHER_PALETTE',
                        palette: pal.colors,
                        count: pal.count,
                      })
                    }
                  >
                    <span className="preset-name">{pal.name}</span>
                    <div style={{ display: 'flex', gap: 4, marginTop: 3 }}>
                      {pal.colors.slice(0, pal.count).map((hex, i) => (
                        <span
                          key={i}
                          style={{
                            width: 14,
                            height: 10,
                            borderRadius: 2,
                            background: hex,
                            border: '1px solid rgba(255,255,255,0.2)',
                          }}
                        />
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* OPTION C: INTERNAL TILE ROTATION (Base Grids & Multi-Polygons) */}
        {((activeTab === 'grids' && !config.useWallpaperPreset) ||
          activeTab === 'multi') &&
          (() => {
            const rotatableSlots = slots.filter((s) => (s.rotationalSymmetry ?? 1) > 1);
            const activeRotSlot =
              config.tileRotation.targetSlotId !== 'all'
                ? rotatableSlots.find((s) => s.id === config.tileRotation.targetSlotId)
                : rotatableSlots[0];
            const primaryOrder = activeRotSlot?.rotationalSymmetry ?? rotatableSlots[0]?.rotationalSymmetry ?? 4;
            const stepDeg = Math.round(360 / Math.max(1, primaryOrder));
            const anyAxisSym = rotatableSlots.some(
              (s) => s.mirrorSymmetry?.x || s.mirrorSymmetry?.y
            );
            const overrideCount = Object.keys(config.tileRotation.overrides).length;
            const ruleOptions: Array<{ id: TileRotationRuleMode; label: string }> = [
              { id: 'none', label: 'Nenhuma' },
              { id: 'checker', label: 'Xadrez' },
              { id: 'sequence', label: 'Sequência' },
              { id: 'matrix', label: 'Matriz' },
              { id: 'random-seed', label: 'Aleatório' },
            ];

            return (
              <div className="section-block">
                <div className="section-title">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <RotateCw size={12} /> Rotação Interna de Tiles
                  </span>
                  <button
                    className={`btn btn-xs ${state.activeTool === 'tile-rotate' ? 'active' : ''}`}
                    disabled={rotatableSlots.length === 0}
                    onClick={() => dispatch({ type: 'SET_TOOL', tool: 'tile-rotate' })}
                    title="Ativar ferramenta Girar Tile Individualmente (W)"
                  >
                    <RotateCw size={11} />
                    <span>Girar (W)</span>
                  </button>
                </div>

                {rotatableSlots.length === 0 ? (
                  <div className="notice-box" style={{ fontSize: 10.5 }}>
                    As bordas deste padrão não possuem simetria rotacional — girar o
                    tile quebraria o encaixe nas junções.
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.35 }}>
                      {rotatableSlots
                        .map(
                          (s) =>
                            `${s.name}: passos de ${Math.round(360 / (s.rotationalSymmetry ?? 1))}°`
                        )
                        .join(' • ')}
                    </div>

                    {rotatableSlots.length >= 2 && (
                      <div className="control-row">
                        <div className="control-header">
                          <span>Aplicar Regra em</span>
                        </div>
                        <select
                          className="select-input"
                          value={config.tileRotation.targetSlotId}
                          onChange={(e) =>
                            dispatch({
                              type: 'UPDATE_TILE_ROTATION',
                              patch: { targetSlotId: e.target.value },
                            })
                          }
                        >
                          <option value="all">Todos os polígonos simétricos</option>
                          {rotatableSlots.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({Math.round(360 / (s.rotationalSymmetry ?? 1))}°)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {ruleOptions.map((opt) => (
                        <button
                          key={opt.id}
                          className={`btn btn-xs ${
                            config.tileRotation.rule === opt.id ? 'active' : ''
                          }`}
                          onClick={() =>
                            dispatch({
                              type: 'UPDATE_TILE_ROTATION',
                              patch: { rule: opt.id },
                            })
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {config.tileRotation.rule === 'checker' && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          Alternar por:
                        </span>
                        <button
                          className={`btn btn-xs ${
                            config.tileRotation.checkerStep === 1 ? 'active' : ''
                          }`}
                          onClick={() =>
                            dispatch({
                              type: 'UPDATE_TILE_ROTATION',
                              patch: { checkerStep: 1 },
                            })
                          }
                        >
                          +{stepDeg}° (1 passo)
                        </button>
                        {primaryOrder >= 4 && primaryOrder % 2 === 0 && (
                          <button
                            className={`btn btn-xs ${
                              config.tileRotation.checkerStep === primaryOrder / 2
                                ? 'active'
                                : ''
                            }`}
                            onClick={() =>
                              dispatch({
                                type: 'UPDATE_TILE_ROTATION',
                                patch: { checkerStep: primaryOrder / 2 },
                              })
                            }
                          >
                            180° (Meia-volta)
                          </button>
                        )}
                      </div>
                    )}

                    {config.tileRotation.rule === 'sequence' && (
                      <div className="preset-grid">
                        <div className="control-row">
                          <div className="control-header">
                            <span>Passo X</span>
                            <span className="mono">{config.tileRotation.stepX}</span>
                          </div>
                          <input
                            type="range"
                            min={-3}
                            max={3}
                            step={1}
                            value={config.tileRotation.stepX}
                            onChange={(e) =>
                              dispatch({
                                type: 'UPDATE_TILE_ROTATION',
                                patch: { stepX: parseInt(e.target.value, 10) },
                              })
                            }
                          />
                        </div>
                        <div className="control-row">
                          <div className="control-header">
                            <span>Passo Y</span>
                            <span className="mono">{config.tileRotation.stepY}</span>
                          </div>
                          <input
                            type="range"
                            min={-3}
                            max={3}
                            step={1}
                            value={config.tileRotation.stepY}
                            onChange={(e) =>
                              dispatch({
                                type: 'UPDATE_TILE_ROTATION',
                                patch: { stepY: parseInt(e.target.value, 10) },
                              })
                            }
                          />
                        </div>
                      </div>
                    )}

                    {config.tileRotation.rule === 'matrix' && (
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
                          {config.tileMatrix.cells.map((cell, idx) => {
                            const effStep =
                              ((cell.rotationSteps % primaryOrder) + primaryOrder) %
                              primaryOrder;
                            const deg = Math.round((effStep * 360) / primaryOrder);
                            return (
                              <div key={idx} className="matrix-cell">
                                <button
                                  className="btn btn-xs"
                                  style={{ width: '100%' }}
                                  onClick={() =>
                                    dispatch({
                                      type: 'CYCLE_MATRIX_CELL_ROTATION',
                                      index: idx,
                                      order: primaryOrder,
                                    })
                                  }
                                  title={`Girar +${stepDeg}°`}
                                >
                                  <RotateCw size={11} />
                                  <span className="mono">{deg}°</span>
                                </button>
                                {anyAxisSym && (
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
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}

                    {config.tileRotation.rule === 'random-seed' && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          Seed:
                        </span>
                        <input
                          type="number"
                          className="text-input mono"
                          style={{ width: 76, padding: '3px 6px' }}
                          value={config.tileRotation.seed}
                          onChange={(e) =>
                            dispatch({
                              type: 'UPDATE_TILE_ROTATION',
                              patch: { seed: parseInt(e.target.value, 10) || 1 },
                            })
                          }
                        />
                        <button
                          className="btn btn-xs"
                          onClick={() =>
                            dispatch({
                              type: 'UPDATE_TILE_ROTATION',
                              patch: { seed: Math.floor(Math.random() * 9999) + 1 },
                            })
                          }
                          title="Sortear nova seed estilo Truchet"
                        >
                          <Dices size={11} />
                          <span>Sortear</span>
                        </button>
                        {anyAxisSym && (
                          <button
                            className={`btn btn-xs ${
                              config.tileRotation.allowRandomFlip ? 'active' : ''
                            }`}
                            onClick={() =>
                              dispatch({
                                type: 'UPDATE_TILE_ROTATION',
                                patch: { allowRandomFlip: !config.tileRotation.allowRandomFlip },
                              })
                            }
                            title="Permitir espelhamento aleatório além de rotações"
                          >
                            Espelhar
                          </button>
                        )}
                      </div>
                    )}

                    {overrideCount > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginTop: 2,
                        }}
                      >
                        <span style={{ fontSize: 10.5, color: '#fbbf24' }}>
                          {overrideCount} clique(s) individuais ativos
                        </span>
                        <button
                          className="btn btn-xs"
                          onClick={() => dispatch({ type: 'CLEAR_ALL_TILE_OVERRIDES' })}
                        >
                          Limpar Cliques
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}

        {/* GEOMETRIC PARAMETERS (when not on Draw tab) */}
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

            <div className="control-row" style={{ marginTop: 4 }}>
              <div className="control-header">
                <span>Alcance da Grade (Desempenho)</span>
                <span className="mono">
                  {config.patternExtent === 0 ? 'Infinito' : `±${config.patternExtent}`}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                {[
                  { label: 'Compacto (±5)', val: 5 },
                  { label: 'Padrão (±10)', val: 10 },
                  { label: 'Amplo (±16)', val: 16 },
                  { label: 'Infinito', val: 0 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    className={`btn btn-xs ${
                      config.patternExtent === opt.val ? 'active' : ''
                    }`}
                    style={{ flex: 1 }}
                    onClick={() =>
                      dispatch({ type: 'SET_PATTERN_EXTENT', extent: opt.val })
                    }
                    title="Limita quantos tiles são desenhados ao redor do centro (evita lentidão no zoom out; a exportação sempre preenche tudo)"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SLOTS & APPEARANCE */}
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
                      {slot.bezierOutline
                        ? `${slot.bezierOutline.length} nós Bezier`
                        : `${slot.polygon.length} vértices`}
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
              {config.alternatingPalette
                .slice(0, config.alternatingColorCount)
                .map((col, idx) => (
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
