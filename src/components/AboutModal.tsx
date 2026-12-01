import React from 'react';
import { ExternalLink, Grid, Mail, Scale, User, X } from 'lucide-react';

interface AboutModalProps {
  onClose: () => void;
}

/**
 * Displays application credits, author contact, current version, and license info.
 */
export const AboutModal: React.FC<AboutModalProps> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog"
        style={{ width: 'min(480px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Grid size={17} color="#38bdf8" />
            <span>Pattern Studio</span>
            <span className="brand-badge">v1.0</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Fechar">
            <X size={17} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '16px 18px' }}>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            Ferramenta web para criação estrutural de patterns, simetrias Wallpaper,
            tesselações multi-polígonos e mosaicos no estilo M.C. Escher.
          </p>

          <div
            className="shortcut-card"
            style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <User size={14} color="#38bdf8" style={{ flexShrink: 0 }} />
              <span style={{ color: 'var(--text-muted)' }}>Criado por:</span>
              <strong style={{ color: 'var(--text-primary)' }}>Eric Schröder Flório</strong>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <Mail size={14} color="#38bdf8" style={{ flexShrink: 0 }} />
              <span style={{ color: 'var(--text-muted)' }}>Contato:</span>
              <a
                href="mailto:ericsflorio@gmail.com"
                style={{ color: 'var(--accent)', textDecoration: 'none' }}
              >
                ericsflorio@gmail.com
              </a>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <Scale size={14} color="#38bdf8" style={{ flexShrink: 0 }} />
              <span style={{ color: 'var(--text-muted)' }}>Licença:</span>
              <a
                href="https://polyformproject.org/licenses/noncommercial/1.0.0"
                target="_blank"
                rel="noreferrer"
                style={{
                  color: 'var(--accent)',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <span>PolyForm Noncommercial 1.0.0</span>
                <ExternalLink size={11} />
              </a>
            </div>
          </div>

          <div
            className="notice-box"
            style={{ fontSize: 11.5, lineHeight: 1.5, margin: 0, padding: '10px 12px' }}
          >
            O código-fonte pode ser usado e modificado gratuitamente para fins não
            comerciais mantendo os créditos ao autor original. Os patterns, imagens PNG e
            arquivos SVG criados por você pertencem 100% a você.
          </div>
        </div>

        <div className="modal-footer">
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Versão v1.0
          </span>
          <button className="btn btn-primary" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
