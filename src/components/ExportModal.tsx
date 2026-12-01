import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileCode, Image, Layers, Scan, X } from 'lucide-react';
import { resolveTiling } from '../engine/tilingResolver.ts';
import {
  canvasToPngBytes,
  computeMinimalRectangularRepeat,
  downloadExportFile,
  getActivePresetId,
  renderPatternSheetToCanvas,
  renderSeamlessRepeatToCanvas,
  renderSlotTemplateToCanvas,
} from '../export/pngExporter.ts';
import { exportPatternToSvg } from '../export/svgExporter.ts';
import { usePatternStore } from '../store/usePatternStore.ts';
import type { TileSlot } from '../types/pattern.ts';

interface ExportModalProps {
  slots: TileSlot[];
  isPeriodic: boolean;
  onClose: () => void;
}

type ExportTab = 'sheet' | 'seamless' | 'template' | 'svg';

const SHEET_PRESETS = [
  { label: '512 × 512', w: 512, h: 512 },
  { label: '1024 × 1024', w: 1024, h: 1024 },
  { label: '2048 × 2048', w: 2048, h: 2048 },
  { label: '4096 × 4096', w: 4096, h: 4096 },
  { label: 'Full HD (1920×1080)', w: 1920, h: 1080 },
  { label: '4K (3840×2160)', w: 3840, h: 2160 },
  { label: 'A4 300 DPI (2480×3508)', w: 2480, h: 3508 },
];

export const ExportModal: React.FC<ExportModalProps> = ({
  slots,
  isPeriodic,
  onClose,
}) => {
  const { state, dispatch } = usePatternStore();
  const { config, selectedSlotId } = state;

  const [tab, setTab] = useState<ExportTab>('sheet');
  const [widthPx, setWidthPx] = useState(1024);
  const [heightPx, setHeightPx] = useState(1024);
  const [sheetScale, setSheetScale] = useState(1);
  const [transparentBg, setTransparentBg] = useState(false);
  const [showGuides, setShowGuides] = useState(false);

  const [seamlessWidth, setSeamlessWidth] = useState(1024);

  const [templateSlotId, setTemplateSlotId] = useState(
    slots.find((s) => s.id === selectedSlotId)?.id ?? slots[0]?.id ?? 'slot-a'
  );
  const [templateSize, setTemplateSize] = useState(2048);
  const [templateBleed, setTemplateBleed] = useState(config.exportBleedRatio);
  const [includeTileFill, setIncludeTileFill] = useState(false);
  const [includeArtwork, setIncludeArtwork] = useState(true);
  const [includeGuideOutline, setIncludeGuideOutline] = useState(true);
  const [includeNeighborGuides, setIncludeNeighborGuides] = useState(true);

  const [svgMode, setSvgMode] = useState<'pattern-sheet' | 'seamless-repeat' | 'slot-template'>(
    'pattern-sheet'
  );
  const [isExporting, setIsExporting] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  const repeatInfo = useMemo(() => {
    const probe = resolveTiling(
      config,
      { minX: -200, minY: -200, maxX: 200, maxY: 200 },
      { ignoreExtent: true }
    );
    const basisU = probe.repeatBasisU ?? probe.basisU ?? { x: config.tileSize, y: 0 };
    const basisV = probe.repeatBasisV ?? probe.basisV ?? { x: 0, y: config.tileSize };
    const r = computeMinimalRectangularRepeat(basisU, basisV);
    const ratio = r.height / Math.max(1, r.width);
    return {
      ...r,
      computedHeight: Math.max(16, Math.round(seamlessWidth * ratio)),
    };
  }, [config, seamlessWidth]);

  // Render live downscaled preview inside the modal whenever settings change
  useEffect(() => {
    let cancelled = false;

    const buildPreview = async () => {
      const container = previewContainerRef.current;
      if (!container) return;

      let previewCanvas: HTMLCanvasElement;
      const previewScaleCap = 520;

      if (tab === 'sheet' || (tab === 'svg' && svgMode === 'pattern-sheet')) {
        const aspect = heightPx / Math.max(1, widthPx);
        const pw = widthPx >= heightPx ? previewScaleCap : Math.round(previewScaleCap / aspect);
        const ph = widthPx >= heightPx ? Math.round(previewScaleCap * aspect) : previewScaleCap;
        const scaleFactor = pw / Math.max(1, widthPx);
        previewCanvas = await renderPatternSheetToCanvas(
          config,
          pw,
          ph,
          sheetScale * scaleFactor,
          transparentBg,
          showGuides
        );
      } else if (tab === 'seamless' || (tab === 'svg' && svgMode === 'seamless-repeat')) {
        const res = await renderSeamlessRepeatToCanvas(
          config,
          Math.min(520, seamlessWidth),
          transparentBg
        );
        previewCanvas = res.canvas;
      } else {
        const res = await renderSlotTemplateToCanvas(
          config,
          templateSlotId,
          520,
          templateBleed,
          {
            includeTileFill,
            includeArtwork,
            includeGuideOutline,
            includeNeighborGuides,
            transparentBg: tab === 'template' ? true : transparentBg,
          }
        );
        previewCanvas = res.canvas;
      }

      if (cancelled || !previewContainerRef.current) return;
      previewContainerRef.current.innerHTML = '';
      previewContainerRef.current.appendChild(previewCanvas);
    };

    void buildPreview();
    return () => {
      cancelled = true;
    };
  }, [
    tab,
    config,
    widthPx,
    heightPx,
    sheetScale,
    transparentBg,
    showGuides,
    seamlessWidth,
    templateSlotId,
    templateBleed,
    includeTileFill,
    includeArtwork,
    includeGuideOutline,
    includeNeighborGuides,
    svgMode,
  ]);

  const handleDownload = async () => {
    setIsExporting(true);
    try {
      const preset = getActivePresetId(config);
      if (tab === 'sheet') {
        const canvas = await renderPatternSheetToCanvas(
          config,
          widthPx,
          heightPx,
          sheetScale,
          transparentBg,
          showGuides
        );
        const bytes = await canvasToPngBytes(canvas);
        downloadExportFile(
          bytes,
          `pattern-${preset}-${widthPx}x${heightPx}.png`,
          'image/png'
        );
      } else if (tab === 'seamless') {
        const res = await renderSeamlessRepeatToCanvas(
          config,
          seamlessWidth,
          transparentBg
        );
        const bytes = await canvasToPngBytes(res.canvas);
        downloadExportFile(
          bytes,
          `pattern-${preset}-seamless-${res.widthPx}x${res.heightPx}.png`,
          'image/png'
        );
      } else if (tab === 'template') {
        // Persist user's preferred bleed ratio for fallback Photoshop reimports
        if (Math.abs(templateBleed - config.exportBleedRatio) > 1e-4) {
          dispatch({
            type: 'UPDATE_CONFIG',
            patch: { exportBleedRatio: templateBleed },
          });
        }
        const { canvas, meta } = await renderSlotTemplateToCanvas(
          config,
          templateSlotId,
          templateSize,
          templateBleed,
          {
            includeTileFill,
            includeArtwork,
            includeGuideOutline,
            includeNeighborGuides,
            transparentBg: true,
          }
        );
        const bytes = await canvasToPngBytes(canvas, meta);
        downloadExportFile(
          bytes,
          `template-${preset}-${templateSlotId}-bleed${Math.round(templateBleed * 100)}.png`,
          'image/png'
        );
      } else {
        const svgString = exportPatternToSvg(config, {
          mode: svgMode,
          width:
            svgMode === 'seamless-repeat'
              ? seamlessWidth
              : svgMode === 'slot-template'
              ? templateSize
              : widthPx,
          height: heightPx,
          scale: sheetScale,
          slotId: templateSlotId,
          bleedRatio: templateBleed,
          transparentBg,
          includeGuides: showGuides,
        });
        downloadExportFile(svgString, `pattern-${preset}-${svgMode}.svg`, 'image/svg+xml');
      }
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Download size={16} color="#38bdf8" />
            <span>Exportar Pattern (PNG / Photoshop / Illustrator SVG)</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Fechar">
            <X size={17} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="tab-bar">
          <button
            className={`tab-btn ${tab === 'sheet' ? 'active' : ''}`}
            onClick={() => setTab('sheet')}
          >
            <Image size={13} />
            <span>Composição PNG</span>
          </button>
          <button
            className={`tab-btn ${tab === 'seamless' ? 'active' : ''}`}
            onClick={() => setTab('seamless')}
          >
            <Layers size={13} />
            <span>Módulo Seamless</span>
          </button>
          <button
            className={`tab-btn ${tab === 'template' ? 'active' : ''}`}
            onClick={() => setTab('template')}
          >
            <Scan size={13} />
            <span>Template Photoshop</span>
          </button>
          <button
            className={`tab-btn ${tab === 'svg' ? 'active' : ''}`}
            onClick={() => setTab('svg')}
          >
            <FileCode size={13} />
            <span>Vetorial SVG</span>
          </button>
        </div>

        <div className="modal-body">
          {/* Left Settings Column */}
          <div className="modal-controls">
            {tab === 'sheet' && (
              <>
                <div className="section-title">Resolução Predefinida</div>
                <div className="preset-grid">
                  {SHEET_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      className={`btn btn-xs ${
                        widthPx === p.w && heightPx === p.h ? 'active' : ''
                      }`}
                      onClick={() => {
                        setWidthPx(p.w);
                        setHeightPx(p.h);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div className="control-row">
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      Largura (px)
                    </span>
                    <input
                      type="number"
                      className="text-input mono"
                      min={64}
                      max={8192}
                      value={widthPx}
                      onChange={(e) =>
                        setWidthPx(Math.max(64, Math.min(8192, Number(e.target.value) || 512)))
                      }
                    />
                  </div>
                  <div className="control-row">
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      Altura (px)
                    </span>
                    <input
                      type="number"
                      className="text-input mono"
                      min={64}
                      max={8192}
                      value={heightPx}
                      onChange={(e) =>
                        setHeightPx(Math.max(64, Math.min(8192, Number(e.target.value) || 512)))
                      }
                    />
                  </div>
                </div>

                <div className="control-row">
                  <div className="control-header">
                    <span>Escala do Pattern (Repetições)</span>
                    <span className="mono">{sheetScale.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={3}
                    step={0.05}
                    value={sheetScale}
                    onChange={(e) => setSheetScale(parseFloat(e.target.value))}
                  />
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    className={`btn btn-xs ${transparentBg ? 'active' : ''}`}
                    onClick={() => setTransparentBg(!transparentBg)}
                  >
                    Fundo Transparente: {transparentBg ? 'Sim' : 'Não'}
                  </button>
                  <button
                    className={`btn btn-xs ${showGuides ? 'active' : ''}`}
                    onClick={() => setShowGuides(!showGuides)}
                  >
                    Incluir Guias: {showGuides ? 'Sim' : 'Não'}
                  </button>
                </div>
              </>
            )}

            {tab === 'seamless' && (
              <>
                {!isPeriodic ? (
                  <div className="notice-box">
                    <strong>Padrão Quasi-Periódico (Penrose):</strong> Este padrão nunca
                    se repete igualmente em retângulos. Use <strong>Composição PNG</strong>{' '}
                    ou <strong>Vetorial SVG</strong> para exportar em alta resolução.
                  </div>
                ) : (
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    Calcula automaticamente o <strong>menor retângulo perfeito</strong> para
                    ladrilhar em jogos ou usar <em>Editar &gt; Definir Padrão</em> no Photoshop
                    (mesmo em grades hexagonais, triangulares, tijolo ou Escher!).
                  </div>
                )}

                <div className="section-title">Largura Alvo do Módulo</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[512, 1024, 2048, 4096].map((w) => (
                    <button
                      key={w}
                      className={`btn btn-xs ${seamlessWidth === w ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setSeamlessWidth(w)}
                    >
                      {w}px
                    </button>
                  ))}
                </div>

                <div className="status-pill" style={{ maxWidth: '100%' }}>
                  Saída calculada:{' '}
                  <strong className="mono">
                    {seamlessWidth} × {repeatInfo.computedHeight} px
                  </strong>{' '}
                  {!isPeriodic
                    ? '• Quasi-periódico (sem repetição exata)'
                    : repeatInfo.exact
                    ? '• Encaixe Exato'
                    : '• Aproximado'}
                </div>

                <button
                  className={`btn btn-xs ${transparentBg ? 'active' : ''}`}
                  onClick={() => setTransparentBg(!transparentBg)}
                >
                  Fundo Transparente: {transparentBg ? 'Sim' : 'Não'}
                </button>
              </>
            )}

            {tab === 'template' && (
              <>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  Exporta o molde exato do tile para você pintar/refinar no{' '}
                  <strong>Photoshop</strong>. Ao arrastar o PNG de volta para o Pattern
                  Studio, ele <strong>encaixa 1:1 automaticamente</strong> sem ajuste manual!
                </div>

                <div className="control-row">
                  <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    Slot de Polígono
                  </span>
                  <select
                    className="select-input"
                    value={templateSlotId}
                    onChange={(e) => setTemplateSlotId(e.target.value)}
                  >
                    {slots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="section-title">Resolução (Maior Lado)</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[1024, 2048, 4096].map((sz) => (
                    <button
                      key={sz}
                      className={`btn btn-xs ${templateSize === sz ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setTemplateSize(sz)}
                    >
                      {sz}px
                    </button>
                  ))}
                </div>

                <div className="section-title">Sangria / Margem Extra (Bleed)</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[0, 0.1, 0.15, 0.25].map((b) => (
                    <button
                      key={b}
                      className={`btn btn-xs ${Math.abs(templateBleed - b) < 0.01 ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setTemplateBleed(b)}
                    >
                      {Math.round(b * 100)}%
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    className={`btn btn-xs ${includeGuideOutline ? 'active' : ''}`}
                    onClick={() => setIncludeGuideOutline(!includeGuideOutline)}
                  >
                    Contorno Guia + Mira Central: {includeGuideOutline ? 'Sim' : 'Não'}
                  </button>
                  <button
                    className={`btn btn-xs ${includeNeighborGuides ? 'active' : ''}`}
                    onClick={() => setIncludeNeighborGuides(!includeNeighborGuides)}
                  >
                    Borda da Sangria: {includeNeighborGuides ? 'Sim' : 'Não'}
                  </button>
                  <button
                    className={`btn btn-xs ${includeArtwork ? 'active' : ''}`}
                    onClick={() => setIncludeArtwork(!includeArtwork)}
                  >
                    Incluir Formas Desenhadas: {includeArtwork ? 'Sim' : 'Não'}
                  </button>
                  <button
                    className={`btn btn-xs ${includeTileFill ? 'active' : ''}`}
                    onClick={() => setIncludeTileFill(!includeTileFill)}
                  >
                    Incluir Preenchimento do Tile: {includeTileFill ? 'Sim' : 'Não'}
                  </button>
                </div>
              </>
            )}

            {tab === 'svg' && (
              <>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  Exporta primitivas, curvas Bezier e silhuetas Escher como{' '}
                  <strong>vetores reais</strong> para abrir diretamente no{' '}
                  <strong>Adobe Illustrator</strong>.
                </div>

                <div className="section-title">Modo do SVG</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <button
                    className={`btn btn-xs ${svgMode === 'pattern-sheet' ? 'active' : ''}`}
                    onClick={() => setSvgMode('pattern-sheet')}
                  >
                    Composição Completa ({widthPx}×{heightPx})
                  </button>
                  <button
                    className={`btn btn-xs ${svgMode === 'seamless-repeat' ? 'active' : ''}`}
                    onClick={() => setSvgMode('seamless-repeat')}
                  >
                    Módulo Retangular Seamless
                  </button>
                  <button
                    className={`btn btn-xs ${svgMode === 'slot-template' ? 'active' : ''}`}
                    onClick={() => setSvgMode('slot-template')}
                  >
                    Template do Slot ({slots.find((s) => s.id === templateSlotId)?.name})
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    className={`btn btn-xs ${transparentBg ? 'active' : ''}`}
                    onClick={() => setTransparentBg(!transparentBg)}
                  >
                    Fundo Transparente: {transparentBg ? 'Sim' : 'Não'}
                  </button>
                  <button
                    className={`btn btn-xs ${showGuides ? 'active' : ''}`}
                    onClick={() => setShowGuides(!showGuides)}
                  >
                    Incluir Contornos: {showGuides ? 'Sim' : 'Não'}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Right Live Preview */}
          <div className="modal-preview-pane">
            <div ref={previewContainerRef} className="preview-checkerboard" />
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Pré-visualização do recorte (fundo xadrez indica transparência)
            </span>
          </div>
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {tab === 'template'
              ? 'Dica: no Photoshop, pinte em uma nova camada e exporte mantendo a mesma proporção/sangria (PNG).'
              : 'Tudo processado localmente no seu computador.'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button
              className="btn btn-primary"
              disabled={isExporting}
              onClick={handleDownload}
            >
              <Download size={14} />
              <span>
                {isExporting
                  ? 'Gerando...'
                  : tab === 'svg'
                  ? 'Baixar SVG'
                  : 'Baixar PNG'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
