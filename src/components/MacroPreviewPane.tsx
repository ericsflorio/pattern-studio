import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, RotateCcw } from 'lucide-react';
import { renderPatternCanvas } from '../engine/canvasRenderer.ts';
import { resolveTiling } from '../engine/tilingResolver.ts';
import { usePatternStore } from '../store/usePatternStore.ts';
import type { Bounds2D, CameraState } from '../types/pattern.ts';

/**
 * Panoramic Split-View preview pane.
 * Lets the user inspect 10x10+ macro repetitions in real time while sculpting
 * or drawing up close in the main CanvasViewport on the left.
 */
export const MacroPreviewPane: React.FC = () => {
  const { state } = usePatternStore();
  const { config, view } = state;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 400, height: 600 });
  const [macroCam, setMacroCam] = useState<CameraState>({ x: 0, y: 0, zoom: 0.38 });
  const [imageLoadVersion, setImageLoadVersion] = useState(0);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    camX: number;
    camY: number;
  }>({ active: false, startX: 0, startY: 0, camX: 0, camY: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(120, Math.floor(entry.contentRect.width));
        const h = Math.max(120, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const macroBounds = useMemo<Bounds2D>(() => {
    const halfW = size.width / (2 * macroCam.zoom);
    const halfH = size.height / (2 * macroCam.zoom);
    const cx = -macroCam.x / macroCam.zoom;
    const cy = -macroCam.y / macroCam.zoom;
    return {
      minX: cx - halfW,
      maxX: cx + halfW,
      minY: cy - halfH,
      maxY: cy + halfH,
    };
  }, [size.width, size.height, macroCam]);

  const macroTiling = useMemo(
    () => resolveTiling(config, macroBounds),
    [config, macroBounds]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderPatternCanvas(ctx, {
      width: size.width,
      height: size.height,
      dpr,
      config,
      tiling: macroTiling,
      camera: macroCam,
      view: {
        showGuides: false,
        ghostOpacity: 1,
        showSlotOutlines: false,
        snapEnabled: false,
        splitView: true,
        valueCheckMode: view.valueCheckMode,
      },
      selectedSlotId: macroTiling.slots[0]?.id ?? 'slot-a',
      onImageLoaded: () => setImageLoadVersion((v) => v + 1),
    });
  }, [size, config, macroTiling, macroCam, view.valueCheckMode, imageLoadVersion]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(0.08, Math.min(2.5, macroCam.zoom * factor));
    setMacroCam((prev) => ({ ...prev, zoom: nextZoom }));
  };

  return (
    <div className="macro-pane">
      <div className="macro-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          <Maximize2 size={13} color="#38bdf8" />
          <span>Preview Panorâmico</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {[0.25, 0.4, 0.75].map((z) => (
            <button
              key={z}
              className={`btn btn-xs ${Math.abs(macroCam.zoom - z) < 0.04 ? 'active' : ''}`}
              onClick={() => setMacroCam((prev) => ({ ...prev, zoom: z }))}
            >
              {Math.round(z * 100)}%
            </button>
          ))}
          <button
            className="btn btn-xs"
            onClick={() => setMacroCam({ x: 0, y: 0, zoom: 0.38 })}
            title="Resetar enquadramento panorâmico"
          >
            <RotateCcw size={11} />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="macro-canvas-wrap">
        <canvas
          ref={canvasRef}
          style={{ cursor: dragRef.current.active ? 'grabbing' : 'grab' }}
          onWheel={handleWheel}
          onMouseDown={(e) => {
            dragRef.current = {
              active: true,
              startX: e.clientX,
              startY: e.clientY,
              camX: macroCam.x,
              camY: macroCam.y,
            };
          }}
          onMouseMove={(e) => {
            if (!dragRef.current.active) return;
            setMacroCam((prev) => ({
              ...prev,
              x: dragRef.current.camX + (e.clientX - dragRef.current.startX),
              y: dragRef.current.camY + (e.clientY - dragRef.current.startY),
            }));
          }}
          onMouseUp={() => {
            dragRef.current.active = false;
          }}
          onMouseLeave={() => {
            dragRef.current.active = false;
          }}
        />
        <div className="macro-footer-pill mono">
          {Math.round(macroCam.zoom * 100)}% • {macroTiling.instances.length} tiles
        </div>
      </div>
    </div>
  );
};
