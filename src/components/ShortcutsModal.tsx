import React from 'react';
import { HelpCircle, X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const GROUPS = [
  {
    title: 'Navegação & Diagnóstico Visual',
    items: [
      ['Espaço + Arrastar', 'Mover câmera (Pan)'],
      ['Scroll do Mouse', 'Zoom no cursor'],
      ['0', 'Centralizar câmera (100%)'],
      ['G', 'Mostrar / ocultar guias e bordas'],
      ['\\', 'Alternar Split View (Tela Dividida)'],
      ['K', 'Alternar Teste de Valor (P&B / Silhueta)'],
      ['C', 'Alternar coloração figura-fundo'],
      ['M', 'Trocar motivo de teste'],
    ],
  },
  {
    title: 'Desenho & Edição Vetorial',
    items: [
      ['V', 'Selecionar / Mover / Escalar / Girar'],
      ['A', 'Editar nós e alças Bezier'],
      ['W', 'Girar arte interna de um tile individual'],
      ['P', 'Caneta (Curvas Bezier)'],
      ['B', 'Mão Livre → Bezier'],
      ['R / O / T', 'Retângulo / Elipse / Triângulo'],
      ['Y / S / L', 'Polígono / Estrela / Linha'],
      ['N', 'Ligar / desligar Imã (Snap)'],
    ],
  },
  {
    title: 'Modo M.C. Escher',
    items: [
      ['E', 'Esculpir bordas pareadas Escher'],
      ['Clique na aresta', 'Adicionar novo nó de controle'],
      ['Alt + Arrastar alça', 'Quebrar simetria da alça'],
      ['2x Clique no nó', 'Alternar quina ↔ curva suave'],
    ],
  },
  {
    title: 'Projeto & Histórico',
    items: [
      ['Ctrl + S', 'Salvar rápido na Biblioteca'],
      ['Ctrl + Z', 'Desfazer'],
      ['Ctrl + Y', 'Refazer'],
      ['Ctrl + D', 'Duplicar camada selecionada'],
      ['Ctrl + C / Ctrl + V', 'Copiar / Colar camada'],
      ['Delete / Backspace', 'Excluir nó ou camada'],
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
            <span>Atalhos de Teclado — Pattern Studio</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Fechar">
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
            Dica: segurar Shift ao desenhar primitivas trava proporção 1:1; ao girar,
            trava passos de 15°.
          </span>
          <button className="btn btn-primary" onClick={onClose}>
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
};
