import React, { useEffect, useMemo, useRef, useState } from 'react';
import { renderPatternCanvas } from '../engine/canvasRenderer.ts';
import { applyMat, matInvert, pointInPolygon } from '../engine/math2d.ts';
import { usePatternStore } from '../store/usePatternStore.ts';
import type { Bounds2D, TilingResult, Vec2 } from '../types/pattern.ts';

interface CanvasViewportProps {
  tiling: TilingResult;
  onViewportBoundsChange: (bounds: Bounds2D) => void;
}

export const CanvasViewport: React.FC<CanvasViewportProps> = ({
  tiling,
  onViewportBoundsChange,
}) => {
  const { state, dispatch } = usePatternStore();
  const { config, camera, view, selectedSlotId, activeTool } = state;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 900, height: 650 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [cursorWorld, setCursorWorld] = useState<Vec2>({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    camX: number;
    camY: number;
  }>({ active: false, startX: 0, startY: 0, camX: 0, camY: 0 });

  // Observe container resize so the canvas fills available space crisply
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, Math.floor(entry.contentRect.width));
        const h = Math.max(100, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Recompute world-space viewport bounds whenever size or camera changes
  const viewportBounds = useMemo<Bounds2D>(() => {
    const halfW = size.width / (2 * camera.zoom);
    const halfH = size.height / (2 * camera.zoom);
    const centerX = -camera.x / camera.zoom;
    const centerY = -camera.y / camera.zoom;
    return {
      minX: centerX - halfW,
      maxX: centerX + halfW,
      minY: centerY - halfH,
      maxY: centerY + halfH,
    };
  }, [size.width, size.height, camera]);

  useEffect(() => {
    onViewportBoundsChange(viewportBounds);
  }, [viewportBounds, onViewportBoundsChange]);

  // Global keyboard shortcuts (G, M, C, V, H, 0, Space)
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'g') {
        dispatch({ type: 'UPDATE_VIEW', patch: { showGuides: !view.showGuides } });
      } else if (key === 'm') {
        dispatch({ type: 'CYCLE_DEMO_MOTIF' });
      } else if (key === 'c') {
        dispatch({
          type: 'UPDATE_CONFIG',
          patch: { alternatingColoring: !config.alternatingColoring },
        });
      } else if (key === 'v') {
        dispatch({ type: 'SET_TOOL', tool: 'select' });
      } else if (key === 'h') {
        dispatch({ type: 'SET_TOOL', tool: 'pan' });
      } else if (key === '0') {
        dispatch({ type: 'RESET_CAMERA' });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [dispatch, view.showGuides, config.alternatingColoring]);

  // Render Canvas 2D whenever state or tiling changes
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
      tiling,
      camera,
      view,
      selectedSlotId,
    });
  }, [size, config, tiling, camera, view, selectedSlotId]);

  const screenToWorld = (clientX: number, clientY: number): Vec2 => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - size.width / 2 - camera.x) / camera.zoom,
      y: (sy - size.height / 2 - camera.y) / camera.zoom,
    };
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(0.12, Math.min(10, camera.zoom * factor));

    // Keep the point under the cursor stationary during zoom
    const worldX = (sx - size.width / 2 - camera.x) / camera.zoom;
    const worldY = (sy - size.height / 2 - camera.y) / camera.zoom;
    const nextX = sx - size.width / 2 - worldX * nextZoom;
    const nextY = sy - size.height / 2 - worldY * nextZoom;

    dispatch({
      type: 'SET_CAMERA',
      camera: { x: nextX, y: nextY, zoom: nextZoom },
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const shouldPan = activeTool === 'pan' || spacePressed || e.button === 1 || e.button === 2;
    if (shouldPan) {
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        camX: camera.x,
        camY: camera.y,
      };
      return;
    }

    if (e.button === 0) {
      const worldPt = screenToWorld(e.clientX, e.clientY);
      const slotMap = new Map(tiling.slots.map((s) => [s.id, s]));

      // Hit-test tile instances (test primary tiles first, then others)
      for (const inst of tiling.instances) {
        const slot = slotMap.get(inst.slotId);
        if (!slot) continue;
        const inv = matInvert(inst.transform);
        if (!inv) continue;
        const localPt = applyMat(inv, worldPt);
        if (pointInPolygon(localPt, slot.polygon)) {
          dispatch({ type: 'SELECT_SLOT', slotId: slot.id });
          return;
        }
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setCursorWorld(screenToWorld(e.clientX, e.clientY));
    if (!dragRef.current.active) return;

    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    dispatch({
      type: 'SET_CAMERA',
      camera: {
        ...camera,
        x: dragRef.current.camX + dx,
        y: dragRef.current.camY + dy,
      },
    });
  };

  const endDrag = () => {
    dragRef.current.active = false;
  };

  const activeSlot = tiling.slots.find((s) => s.id === selectedSlotId) ?? tiling.slots[0];
  const cursorStyle =
    activeTool === 'pan' || spacePressed
      ? dragRef.current.active
        ? 'grabbing'
        : 'grab'
      : 'crosshair';

  return (
    <div ref={containerRef} className="canvas-stage">
      <canvas
        ref={canvasRef}
        style={{ cursor: cursorStyle }}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        onContextMenu={(e) => e.preventDefault()}
      />

      <div className="canvas-hud">
        <span className="hud-dot" />
        <span>
          Slot ativo: <strong>{activeSlot?.name ?? '—'}</strong>
        </span>
        <span style={{ color: 'var(--border-strong)' }}>|</span>
        <span className="mono">
          {Math.round(cursorWorld.x)}, {Math.round(cursorWorld.y)}
        </span>
        <span style={{ color: 'var(--border-strong)' }}>|</span>
        <span>{tiling.instances.length} polígonos visíveis</span>
        <span style={{ color: 'var(--border-strong)' }}>|</span>
        <span>Espaço+Arrastar: Pan • Scroll: Zoom</span>
      </div>
    </div>
  );
};
