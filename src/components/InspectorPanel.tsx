import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Dices,
  FlipHorizontal,
  FlipVertical,
  Grid,
  Palette,
  PenTool,
  Puzzle,
  RotateCcw,
  RotateCw,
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
  PatternConfig,
  TileRotationRuleMode,
  TileSlot,
} from '../types/pattern.ts';
import { ColorsPanel } from './ColorsPanel.tsx';
import { CursorTooltip, type PresetTooltipData } from './CursorTooltip.tsx';
import { LayersAndColorsPanel } from './LayersAndColorsPanel.tsx';
import { PresetThumbnail } from './PresetThumbnail.tsx';

interface InspectorPanelProps {
  slots: TileSlot[];
  isPeriodic: boolean;
  tilingDescription: string;
}

type InspectorTab = 'mesh' | 'draw' | 'colors';
type BrowseCategory = 'grids' | 'multi' | 'escher';
type BrowseGridSubmode = 'wallpaper' | 'base-grid';

const MULTI_GROUP_TITLES: Record<MultiPolygonGroup, string> = {
  archimedean: '8 Tesselações Arquimedianas',
  'classical-dual': 'Pentagonais, Duais & Islâmicos',
  'quasi-periodic': 'Quasi-Periódicos (Penrose)',
};

const ESCHER_GROUP_TITLES: Record<EscherPresetGroup, string> = {
  square: 'Quadrados Escher',
  'hex-tri': 'Hexágonos & Triângulos Escher',
  multi: 'Multi-Polígono Escher',
};

function getBrowseCategory(category: PatternConfig['category']): BrowseCategory {
  if (category === 'multi-polygon') return 'multi';
  if (category === 'escher') return 'escher';
  return 'grids';
}

function getActiveCategoryBadge(config: PatternConfig): string {
  if (config.category === 'escher') return 'Escher';
  if (config.category === 'multi-polygon') return 'Multi';
  return config.useWallpaperPreset ? 'Wallpaper' : 'Grid Base';
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  slots,
  isPeriodic,
  tilingDescription,
}) => {
  const { state, dispatch } = usePatternStore();
  const { config } = state;

  const [activeTab, setActiveTab] = useState<InspectorTab>('mesh');
  const [browseCategory, setBrowseCategory] = useState<BrowseCategory>(() =>
    getBrowseCategory(config.category)
  );
  const [browseGridSubmode, setBrowseGridSubmode] = useState<BrowseGridSubmode>(() =>
    config.useWallpaperPreset ? 'wallpaper' : 'base-grid'
  );
  const [isCatalogOpen, setIsCatalogOpen] = useState(true);
  const [tooltipData, setTooltipData] = useState<PresetTooltipData | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Keep browser aligned when active pattern category/submode changes (e.g. project load or preset click)
  useEffect(() => {
    setBrowseCategory(getBrowseCategory(config.category));
    setBrowseGridSubmode(config.useWallpaperPreset ? 'wallpaper' : 'base-grid');
  }, [config.category, config.useWallpaperPreset]);

  // Clear floating card tooltip whenever the visible catalog changes
  useEffect(() => {
    setTooltipData(null);
  }, [activeTab, browseCategory, browseGridSubmode, isCatalogOpen]);

  const cardHoverProps = (data: PresetTooltipData) => ({
    onMouseEnter: (e: React.MouseEvent) => {
      setTooltipData(data);
      setTooltipPos({ x: e.clientX, y: e.clientY });
    },
    onMouseMove: (e: React.MouseEvent) => {
      setTooltipPos({ x: e.clientX, y: e.clientY });
    },
    onMouseLeave: () => setTooltipData(null),
  });

  const activeBrowseCategory = getBrowseCategory(config.category);
  const activeGridSubmode: BrowseGridSubmode = config.useWallpaperPreset
    ? 'wallpaper'
    : 'base-grid';
  const isViewingOtherCategory =
    browseCategory !== activeBrowseCategory ||
    (browseCategory === 'grids' &&
      activeBrowseCategory === 'grids' &&
      browseGridSubmode !== activeGridSubmode);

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
      {/* Top 3 Role-Based Tabs */}
      <div className="tab-bar">
        <button
          className={`tab-btn ${activeTab === 'mesh' ? 'active' : ''}`}
          onClick={() => setActiveTab('mesh')}
        >
          <Grid size={13} />
          <span>Malha</span>
        </button>
        <button
          className={`tab-btn ${activeTab === 'draw' ? 'active' : ''}`}
          onClick={() => setActiveTab('draw')}
        >
          <PenTool size={13} />
          <span>Desenho</span>
        </button>
        <button
          className={`tab-btn ${activeTab === 'colors' ? 'active' : ''}`}
          onClick={() => setActiveTab('colors')}
        >
          <Palette size={13} />
          <span>Cores</span>
        </button>
      </div>

      <div className="inspector-scroll">
        {/* TAB 1: MESH STRUCTURE, NON-MUTATING CATALOG & GEOMETRIC CONTROLS */}
        {activeTab === 'mesh' && (
          <>
            {/* Active Pattern Status Card */}
            <div className="active-pattern-card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-muted)',
                  }}
                >
                  Padrão Ativo
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {isViewingOtherCategory && (
                    <button
                      type="button"
                      className="btn btn-xs"
                      style={{ padding: '2px 6px', fontSize: 10 }}
                      onClick={() => {
                        setBrowseCategory(activeBrowseCategory);
                        setBrowseGridSubmode(activeGridSubmode);
                        setIsCatalogOpen(true);
                      }}
                      title="Voltar a lista para a categoria do padrão ativo"
                    >
                      Ver atual
                    </button>
                  )}
                  <span className="brand-badge" style={{ fontSize: 10, padding: '1px 7px' }}>
                    {getActiveCategoryBadge(config)}
                  </span>
                </div>
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  lineHeight: 1.35,
                }}
              >
                {tilingDescription}
              </div>
            </div>

            {/* Inline Non-Mutating Pattern Catalog */}
            <div className="section-block">
              <div
                className="section-title"
                style={{ cursor: 'pointer', userSelect: 'none' }}
                onClick={() => setIsCatalogOpen((prev) => !prev)}
              >
                <span>Escolher Padrão</span>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ padding: 2 }}
                  aria-label={isCatalogOpen ? 'Recolher catálogo' : 'Expandir catálogo'}
                >
                  {isCatalogOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
              </div>

              {isCatalogOpen && (
                <>
                  {/* Category browse filter (pure UI state; does NOT alter canvas) */}
                  <div className="segmented-control" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    <button
                      type="button"
                      className={`segmented-btn ${browseCategory === 'grids' ? 'active' : ''}`}
                      onClick={() => setBrowseCategory('grids')}
                    >
                      Grids
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${browseCategory === 'multi' ? 'active' : ''}`}
                      onClick={() => setBrowseCategory('multi')}
                    >
                      Multi
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${browseCategory === 'escher' ? 'active' : ''}`}
                      onClick={() => setBrowseCategory('escher')}
                    >
                      Escher
                    </button>
                  </div>

                  {browseCategory === 'grids' && (
                    <div className="segmented-control">
                      <button
                        type="button"
                        className={`segmented-btn ${
                          browseGridSubmode === 'wallpaper' ? 'active' : ''
                        }`}
                        onClick={() => setBrowseGridSubmode('wallpaper')}
                      >
                        17 Wallpapers
                      </button>
                      <button
                        type="button"
                        className={`segmented-btn ${
                          browseGridSubmode === 'base-grid' ? 'active' : ''
                        }`}
                        onClick={() => setBrowseGridSubmode('base-grid')}
                      >
                        Grid Base (9)
                      </button>
                    </div>
                  )}

                  <div
                    className="catalog-scroll-area"
                    onScroll={() => setTooltipData(null)}
                  >
                    {browseCategory === 'grids' && browseGridSubmode === 'wallpaper' && (
                      <div className="preset-thumb-grid">
                        {WALLPAPER_GROUPS_META.map((grp) => {
                          const isCurrent =
                            config.category === 'grid-symmetry' &&
                            config.useWallpaperPreset &&
                            config.wallpaperGroup === grp.id;
                          return (
                            <button
                              key={grp.id}
                              type="button"
                              aria-label={`${grp.code} — ${grp.label}`}
                              className={`preset-thumb-card ${isCurrent ? 'active' : ''}`}
                              {...cardHoverProps({
                                code: grp.code,
                                label: grp.label,
                                sub: grp.family,
                                description: grp.description,
                              })}
                              onClick={() => {
                                dispatch({
                                  type: 'UPDATE_CONFIG',
                                  patch: {
                                    category: 'grid-symmetry',
                                    useWallpaperPreset: true,
                                    wallpaperGroup: grp.id,
                                  },
                                  recordHistory: true,
                                });
                                dispatch({ type: 'SELECT_SLOT', slotId: 'slot-a' });
                                if (
                                  state.activeTool === 'escher' ||
                                  state.activeTool === 'tile-rotate'
                                ) {
                                  dispatch({ type: 'SET_TOOL', tool: 'select' });
                                }
                              }}
                            >
                              <PresetThumbnail spec={{ kind: 'wallpaper', id: grp.id }} />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {browseCategory === 'grids' && browseGridSubmode === 'base-grid' && (
                      <div className="preset-thumb-grid">
                        {(Object.keys(BASE_GRID_META) as BaseGridType[]).map((key) => {
                          const isCurrent =
                            config.category === 'grid-symmetry' &&
                            !config.useWallpaperPreset &&
                            config.gridType === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              aria-label={BASE_GRID_META[key].label}
                              className={`preset-thumb-card ${isCurrent ? 'active' : ''}`}
                              {...cardHoverProps({
                                label: BASE_GRID_META[key].label,
                                description: BASE_GRID_META[key].description,
                              })}
                              onClick={() => {
                                dispatch({
                                  type: 'UPDATE_CONFIG',
                                  patch: {
                                    category: 'grid-symmetry',
                                    useWallpaperPreset: false,
                                    gridType: key,
                                  },
                                  recordHistory: true,
                                });
                                dispatch({ type: 'SELECT_SLOT', slotId: 'slot-a' });
                                if (state.activeTool === 'escher') {
                                  dispatch({ type: 'SET_TOOL', tool: 'select' });
                                }
                              }}
                            >
                              <PresetThumbnail spec={{ kind: 'base-grid', id: key }} />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {browseCategory === 'multi' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {(['archimedean', 'classical-dual', 'quasi-periodic'] as MultiPolygonGroup[]).map(
                          (groupKey) => {
                            const items = MULTI_POLYGON_META.filter((m) => m.group === groupKey);
                            return (
                              <div key={groupKey} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                <div className="section-title" style={{ fontSize: 10 }}>
                                  {MULTI_GROUP_TITLES[groupKey]}
                                </div>
                                <div className="preset-thumb-grid">
                                  {items.map((item) => {
                                    const isCurrent =
                                      config.category === 'multi-polygon' &&
                                      config.multiPolygonPreset === item.id;
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        aria-label={`${item.code} — ${item.label}`}
                                        className={`preset-thumb-card ${isCurrent ? 'active' : ''}`}
                                        {...cardHoverProps({
                                          code: item.code,
                                          label: item.label,
                                          sub: item.slotCountLabel,
                                          description: item.description,
                                        })}
                                        onClick={() => {
                                          dispatch({
                                            type: 'UPDATE_CONFIG',
                                            patch: {
                                              category: 'multi-polygon',
                                              multiPolygonPreset: item.id,
                                            },
                                            recordHistory: true,
                                          });
                                          dispatch({ type: 'SELECT_SLOT', slotId: 'slot-a' });
                                          if (state.activeTool === 'escher') {
                                            dispatch({ type: 'SET_TOOL', tool: 'select' });
                                          }
                                        }}
                                      >
                                        <PresetThumbnail spec={{ kind: 'multi', id: item.id }} />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          }
                        )}
                      </div>
                    )}

                    {browseCategory === 'escher' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {(['square', 'hex-tri', 'multi'] as EscherPresetGroup[]).map(
                          (groupKey) => {
                            const items = ESCHER_PRESETS_META.filter((m) => m.group === groupKey);
                            return (
                              <div key={groupKey} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                <div className="section-title" style={{ fontSize: 10 }}>
                                  {ESCHER_GROUP_TITLES[groupKey]}
                                </div>
                                <div className="preset-thumb-grid">
                                  {items.map((item) => {
                                    const isCurrent =
                                      config.category === 'escher' &&
                                      config.escherPreset === item.id;
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        aria-label={`${item.code} — ${item.label}`}
                                        className={`preset-thumb-card ${isCurrent ? 'active' : ''}`}
                                        {...cardHoverProps({
                                          code: item.code,
                                          label: item.label,
                                          description: item.description,
                                        })}
                                        onClick={() => {
                                          const wasEscher = config.category === 'escher';
                                          dispatch({
                                            type: 'UPDATE_CONFIG',
                                            patch: {
                                              category: 'escher',
                                              escherPreset: item.id,
                                              alternatingColorCount: item.defaultColors,
                                              ...(!wasEscher
                                                ? {
                                                    alternatingColoring: true,
                                                    demoMotif: 'none',
                                                  }
                                                : {}),
                                            },
                                            recordHistory: true,
                                          });
                                          dispatch({ type: 'SELECT_SLOT', slotId: 'slot-a' });
                                          dispatch({ type: 'SELECT_ESCHER_NODE', node: null });
                                          if (!wasEscher || state.activeTool === 'tile-rotate') {
                                            dispatch({ type: 'SET_TOOL', tool: 'escher' });
                                          }
                                        }}
                                      >
                                        <PresetThumbnail spec={{ kind: 'escher', id: item.id }} />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          }
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* CONTEXTUAL ESCHER SCULPTING CONTROLS (driven by active config) */}
            {config.category === 'escher' && (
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
            )}

            {/* QUASI-PERIODIC NOTICE (driven by active config) */}
            {!isPeriodic && (
              <div className="notice-box">
                <strong>Modo Quasi-Periódico (Penrose):</strong> Este padrão nunca se
                repete igualmente no plano. Ele exportará em PNG/SVG em qualquer tamanho,
                mas não gera um módulo retangular repetível infinito.
              </div>
            )}

            {/* INTERNAL TILE ROTATION (Base Grids & Multi-Polygons on active config) */}
            {((config.category === 'grid-symmetry' && !config.useWallpaperPreset) ||
              config.category === 'multi-polygon') &&
              (() => {
                const rotatableSlots = slots.filter((s) => (s.rotationalSymmetry ?? 1) > 1);
                const activeRotSlot =
                  config.tileRotation.targetSlotId !== 'all'
                    ? rotatableSlots.find((s) => s.id === config.tileRotation.targetSlotId)
                    : rotatableSlots[0];
                const primaryOrder =
                  activeRotSlot?.rotationalSymmetry ??
                  rotatableSlots[0]?.rotationalSymmetry ??
                  4;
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
                        className={`btn btn-xs ${
                          state.activeTool === 'tile-rotate' ? 'active' : ''
                        }`}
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
                                `${s.name}: passos de ${Math.round(
                                  360 / (s.rotationalSymmetry ?? 1)
                                )}°`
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
                                className={`btn btn-xs ${
                                  config.tileMatrix.size === 2 ? 'active' : ''
                                }`}
                                onClick={() => dispatch({ type: 'SET_MATRIX_SIZE', size: 2 })}
                              >
                                Bloco 2x2
                              </button>
                              <button
                                className={`btn btn-xs ${
                                  config.tileMatrix.size === 3 ? 'active' : ''
                                }`}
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
                                          className={`btn btn-xs ${
                                            cell.flipX ? 'active' : ''
                                          }`}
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
                                          className={`btn btn-xs ${
                                            cell.flipY ? 'active' : ''
                                          }`}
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
                          <div
                            style={{
                              display: 'flex',
                              gap: 6,
                              alignItems: 'center',
                              flexWrap: 'wrap',
                            }}
                          >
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
                                    patch: {
                                      allowRandomFlip: !config.tileRotation.allowRandomFlip,
                                    },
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

            {/* GEOMETRIC PARAMETERS */}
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
          </>
        )}

        {/* TAB 2: DRAWING LAYERS & OBJECT PROPERTIES */}
        {activeTab === 'draw' && <LayersAndColorsPanel slots={slots} />}

        {/* TAB 3: UNIFIED COLORS & APPEARANCE */}
        {activeTab === 'colors' && <ColorsPanel slots={slots} />}
      </div>

      <CursorTooltip data={tooltipData} position={tooltipPos} />
    </aside>
  );
};
