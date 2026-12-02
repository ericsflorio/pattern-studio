import React from 'react';
import { createPortal } from 'react-dom';

export interface PresetTooltipData {
  code?: string;
  label: string;
  sub?: string;
  description?: string;
}

interface CursorTooltipProps {
  data: PresetTooltipData | null;
  position: { x: number; y: number };
}

/**
 * Floating cursor-following tooltip used on mesh preset cards.
 * Automatically flips to the left of the cursor when near the right viewport edge.
 */
export const CursorTooltip: React.FC<CursorTooltipProps> = ({ data, position }) => {
  if (!data) return null;

  const tooltipWidth = 236;
  const margin = 12;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

  const fitsRight = position.x + 16 + tooltipWidth + margin <= vw;
  const left = fitsRight
    ? position.x + 16
    : Math.max(margin, position.x - tooltipWidth - 14);
  const top = Math.max(margin, Math.min(position.y + 14, vh - 120));

  return createPortal(
    <div
      className="cursor-tooltip"
      style={{ left, top, width: tooltipWidth }}
      role="tooltip"
    >
      <div className="cursor-tooltip-header">
        {data.code && <span className="preset-code mono">{data.code}</span>}
        {data.sub && <span className="cursor-tooltip-sub">{data.sub}</span>}
      </div>
      <div className="cursor-tooltip-title">{data.label}</div>
      {data.description && (
        <div className="cursor-tooltip-desc">{data.description}</div>
      )}
    </div>,
    document.body
  );
};
