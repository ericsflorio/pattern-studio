import React from 'react';
import { HelpCircle, X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const GROUPS = [
  {
    title: 'Navigation & Visual Diagnostics',
    items: [
      ['Space + Drag', 'Pan camera'],
      ['Mouse Wheel', 'Zoom at cursor'],
      ['0', 'Reset camera (100%)'],
      ['G', 'Toggle guides & outlines'],
      ['\\', 'Toggle Split View'],
      ['K', 'Cycle Value Check (Grayscale / Silhouette)'],
      ['C', 'Toggle alternating figure-ground coloring'],
      ['M', 'Cycle test motif'],
    ],
  },
  {
    title: 'Drawing & Vector Editing',
    items: [
      ['V', 'Select / Move / Scale / Rotate'],
      ['A', 'Edit Bezier nodes & handles'],
      ['W', 'Rotate individual tile artwork'],
      ['P', 'Pen (Bezier Curves)'],
      ['B', 'Freehand → Bezier'],
      ['R / O / T', 'Rectangle / Ellipse / Triangle'],
      ['Y / S / L', 'Polygon / Star / Line'],
      ['N', 'Toggle Snap'],
    ],
  },
  {
    title: 'M.C. Escher Mode',
    items: [
      ['E', 'Sculpt paired Escher edges'],
      ['Click edge', 'Insert new control node'],
      ['Shift + Drag', 'Snap node / vertex to grid'],
      ['Alt + Drag handle', 'Break handle symmetry'],
      ['Double-click node', 'Toggle corner ↔ smooth'],
    ],
  },
  {
    title: 'Project & History',
    items: [
      ['Ctrl + S', 'Quick save to Library'],
      ['Ctrl + Z', 'Undo'],
      ['Ctrl + Y', 'Redo'],
      ['Ctrl + D', 'Duplicate selected layer'],
      ['Ctrl + C / Ctrl + V', 'Copy / Paste layer'],
      ['Delete / Backspace', 'Delete node or layer'],
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog"
        style={{ width: 'min(760px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <HelpCircle size={16} color="#38bdf8" />
            <span>Keyboard Shortcuts — Pattern Studio</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={17} />
          </button>
        </div>

        <div className="shortcuts-grid">
          {GROUPS.map((grp) => (
            <div key={grp.title} className="shortcut-card">
              <div className="section-title" style={{ marginBottom: 8 }}>
                {grp.title}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {grp.items.map(([key, desc]) => (
                  <div
                    key={key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      fontSize: 11.5,
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{desc}</span>
                    <span className="kbd-chip mono">{key}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Tip: hold Shift while drawing primitives to lock 1:1 ratio; while rotating,
            snaps to 15° steps.
          </span>
          <button className="btn btn-primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
