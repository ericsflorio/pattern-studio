import React from 'react';
import { Layers, Plus, X } from 'lucide-react';
import { DEFAULT_ALTERNATING_PALETTE, usePatternStore } from '../store/usePatternStore.ts';
import type { DemoMotifStyle, PatternLayer, TileSlot } from '../types/pattern.ts';

interface ColorsPanelProps {
  slots: TileSlot[];
}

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

/**
 * Unified appearance and color inspector panel: canvas background, polygon slots,
 * Escher alternating coloring palettes, global linked swatches, and test motifs.
 */
export const ColorsPanel: React.FC<ColorsPanelProps> = ({ slots }) => {
  const { state, dispatch } = usePatternStore();
  const { config, selectedSlotId, selectedLayerId } = state;

  const selectedLayer =
    config.layers.find((l) => l.id === selectedLayerId) ?? null;

  const updateSelectedLayer = (patch: Partial<PatternLayer>) => {
    if (!selectedLayer) return;
    dispatch({ type: 'UPDATE_LAYER', layerId: selectedLayer.id, patch });
  };

  return (
    <>
      {/* 1. CANVAS BACKGROUND & BASE POLYGON SLOTS */}
      <div className="section-block">
        <div className="section-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Layers size={13} /> Fundo &amp; Polígonos Base
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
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

        <div className="section-title" style={{ marginTop: 4 }}>
          <span>Slots de Polígonos ({slots.length})</span>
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
      </div>

      {/* 2. ALTERNATING COLORING (ESCHER STYLE) */}
      <div className="section-block">
        <div className="section-title">
          <span>Coloração Alternada (Estilo Escher)</span>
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

        <div style={{ display: 'flex', gap: 5 }}>
          {([2, 3, 4, 5, 6] as const).map((cnt) => (
            <button
              key={cnt}
              className={`btn btn-xs ${
                config.alternatingColoring && config.alternatingColorCount === cnt
                  ? 'active'
                  : ''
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
              title={`Usar ${cnt} cores alternadas`}
            >
              {cnt}
            </button>
          ))}
        </div>

        {config.alternatingColoring && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {Array.from({ length: config.alternatingColorCount }, (_, idx) => {
              const col =
                config.alternatingPalette[idx] ??
                DEFAULT_ALTERNATING_PALETTE[idx % DEFAULT_ALTERNATING_PALETTE.length];
              return (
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
              );
            })}
          </div>
        )}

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

        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
          {selectedLayer && selectedLayer.kind !== 'bitmap'
            ? 'Clique numa cor para aplicar no preenchimento (Shift+Clique para contorno). Alterar o quadradinho atualiza todas as formas vinculadas juntas.'
            : 'Editar qualquer cor abaixo atualiza todas as formas vinculadas juntas. Selecione uma forma vetorial na aba Desenho para vincular.'}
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
                  if (!selectedLayer || selectedLayer.kind === 'bitmap') return;
                  if (e.shiftKey) {
                    updateSelectedLayer({
                      strokeEnabled: true,
                      strokeColor: sw.hex,
                      strokeSwatchId: sw.id,
                    });
                  } else {
                    updateSelectedLayer({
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

      {/* 4. DEMO TEST MOTIF */}
      <div className="section-block">
        <div className="section-title">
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
    </>
  );
};
