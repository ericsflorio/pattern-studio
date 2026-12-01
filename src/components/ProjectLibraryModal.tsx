import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  Pencil,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadProjectJson,
  normalizeImportedConfig,
  parseProjectFromJson,
} from '../storage/jsonIO.ts';
import {
  createProjectId,
  deleteProject,
  duplicateProject,
  generateProjectThumbnail,
  getProjectCategoryLabel,
  listProjects,
  renameProject,
  saveProject,
} from '../storage/projectDb.ts';
import {
  INITIAL_PATTERN_CONFIG,
  usePatternStore,
} from '../store/usePatternStore.ts';
import type { SavedProjectRecord } from '../types/pattern.ts';

interface ProjectLibraryModalProps {
  onClose: () => void;
  onNotify: (message: string) => void;
}

export const ProjectLibraryModal: React.FC<ProjectLibraryModalProps> = ({
  onClose,
  onNotify,
}) => {
  const { state, dispatch } = usePatternStore();
  const { config, currentProjectId, currentProjectName } = state;

  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [projectNameInput, setProjectNameInput] = useState(currentProjectName);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingValue, setRenamingValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const importJsonRef = useRef<HTMLInputElement | null>(null);

  const refreshList = useCallback(async () => {
    setLoading(true);
    try {
      const items = await listProjects();
      setProjects(items);
    } catch {
      setErrorMsg('Não foi possível acessar a biblioteca local (IndexedDB).');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  useEffect(() => {
    setProjectNameInput(currentProjectName);
  }, [currentProjectName]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q)
    );
  }, [projects, search]);

  const handleSaveCurrent = async (asNewCopy: boolean) => {
    const cleanName = projectNameInput.trim() || 'Pattern sem nome';
    const now = Date.now();
    const existing =
      !asNewCopy && currentProjectId
        ? projects.find((p) => p.id === currentProjectId)
        : undefined;

    const id = existing ? existing.id : createProjectId();
    const finalName = asNewCopy && existing ? `${cleanName} (cópia)` : cleanName;
    const thumbnailDataUrl = await generateProjectThumbnail(config);

    const record: SavedProjectRecord = {
      id,
      name: finalName,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      thumbnailDataUrl,
      categoryLabel: getProjectCategoryLabel(config),
      layerCount: config.layers.length,
      config: JSON.parse(JSON.stringify(config)),
    };

    await saveProject(record);
    dispatch({
      type: 'SET_PROJECT_META',
      projectId: id,
      name: finalName,
      isDirty: false,
    });
    setProjectNameInput(finalName);
    await refreshList();
    onNotify(`Projeto "${finalName}" salvo na biblioteca!`);
  };

  const handleOpenProject = (record: SavedProjectRecord) => {
    const normalized = normalizeImportedConfig(
      record.config,
      INITIAL_PATTERN_CONFIG
    );
    dispatch({
      type: 'LOAD_PROJECT',
      projectId: record.id,
      name: record.name,
      config: normalized,
      markClean: true,
    });
    onNotify(`Projeto "${record.name}" aberto.`);
    onClose();
  };

  const handleDuplicate = async (id: string) => {
    const copy = await duplicateProject(id);
    if (copy) {
      await refreshList();
      onNotify(`Cópia "${copy.name}" criada.`);
    }
  };

  const handleConfirmRename = async (id: string) => {
    const trimmed = renamingValue.trim();
    if (trimmed) {
      await renameProject(id, trimmed);
      if (id === currentProjectId) {
        dispatch({ type: 'SET_PROJECT_META', name: trimmed });
      }
      await refreshList();
    }
    setRenamingId(null);
  };

  const handleDelete = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    await deleteProject(id);
    if (id === currentProjectId) {
      dispatch({ type: 'SET_PROJECT_META', projectId: null, isDirty: true });
    }
    setConfirmDeleteId(null);
    await refreshList();
  };

  const handleImportJsonFile = async (file: File) => {
    setErrorMsg(null);
    try {
      const text = await file.text();
      const { name, config: importedCfg } = parseProjectFromJson(
        text,
        INITIAL_PATTERN_CONFIG
      );
      const id = createProjectId();
      const now = Date.now();
      const thumbnailDataUrl = await generateProjectThumbnail(importedCfg);

      await saveProject({
        id,
        name,
        createdAt: now,
        updatedAt: now,
        thumbnailDataUrl,
        categoryLabel: getProjectCategoryLabel(importedCfg),
        layerCount: importedCfg.layers.length,
        config: importedCfg,
      });

      dispatch({
        type: 'LOAD_PROJECT',
        projectId: id,
        name,
        config: importedCfg,
        markClean: true,
      });
      await refreshList();
      onNotify(`Projeto "${name}" importado e salvo na biblioteca!`);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao importar arquivo .pattern.json.'
      );
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog"
        style={{ width: 'min(980px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={importJsonRef}
          type="file"
          accept=".json,.pattern.json,application/json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleImportJsonFile(f);
            e.target.value = '';
          }}
        />

        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <FolderOpen size={16} color="#38bdf8" />
            <span>Biblioteca de Patterns (Salvamento Local + Backup .pattern.json)</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Fechar">
            <X size={17} />
          </button>
        </div>

        {/* Save Current & Portable Backup Toolbar */}
        <div className="library-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 240 }}>
            <input
              type="text"
              className="text-input"
              value={projectNameInput}
              onChange={(e) => setProjectNameInput(e.target.value)}
              placeholder="Nome do pattern atual..."
            />
            <button
              className="btn btn-primary btn-xs"
              style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}
              onClick={() => void handleSaveCurrent(false)}
              title="Salva alterações na biblioteca interna do aplicativo"
            >
              <Save size={13} />
              <span>{currentProjectId ? 'Atualizar Salvo' : 'Salvar na Biblioteca'}</span>
            </button>
            {currentProjectId && (
              <button
                className="btn btn-xs"
                style={{ padding: '6px 9px', whiteSpace: 'nowrap' }}
                onClick={() => void handleSaveCurrent(true)}
                title="Salva como um novo projeto separado na biblioteca"
              >
                <Copy size={12} />
                <span>Salvar Cópia</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              className="btn btn-xs"
              style={{ padding: '6px 9px' }}
              onClick={() => {
                dispatch({ type: 'NEW_PROJECT' });
                onNotify('Novo projeto iniciado.');
                onClose();
              }}
              title="Começar um novo pattern em branco"
            >
              <FilePlus2 size={13} />
              <span>Novo</span>
            </button>
            <button
              className="btn btn-xs"
              style={{ padding: '6px 9px' }}
              onClick={() =>
                downloadProjectJson(projectNameInput || currentProjectName, config)
              }
              title="Baixa o projeto completo (.pattern.json) para backup no Google Drive"
            >
              <Download size={13} />
              <span>Backup .json</span>
            </button>
            <button
              className="btn btn-xs"
              style={{ padding: '6px 9px' }}
              onClick={() => importJsonRef.current?.click()}
              title="Importar um arquivo .pattern.json salvo anteriormente"
            >
              <Upload size={13} />
              <span>Importar .json</span>
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div
          style={{
            padding: '8px 16px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'var(--bg-canvas)',
          }}
        >
          <Search size={14} color="var(--text-muted)" />
          <input
            type="text"
            className="text-input"
            style={{ background: 'transparent', border: 'none', padding: '2px 4px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar patterns salvos por nome ou tipo (Escher, Multi, p4m...)"
          />
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {filteredProjects.length} {filteredProjects.length === 1 ? 'projeto' : 'projetos'}
          </span>
        </div>

        {errorMsg && (
          <div className="notice-box" style={{ margin: '10px 16px 0' }}>
            {errorMsg}
          </div>
        )}

        {/* Projects Grid */}
        <div className="library-body">
          {loading ? (
            <div style={{ color: 'var(--text-muted)', padding: 24, textAlign: 'center' }}>
              Carregando biblioteca local...
            </div>
          ) : filteredProjects.length === 0 ? (
            <div
              style={{
                color: 'var(--text-muted)',
                padding: 36,
                textAlign: 'center',
                lineHeight: 1.6,
              }}
            >
              {projects.length === 0
                ? 'Sua biblioteca ainda está vazia. Clique em "Salvar na Biblioteca" acima para guardar seu primeiro pattern com miniatura editável!'
                : 'Nenhum pattern encontrado para esta busca.'}
            </div>
          ) : (
            <div className="library-grid">
              {filteredProjects.map((item) => {
                const isActive = item.id === currentProjectId;
                const dateStr = new Date(item.updatedAt).toLocaleString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div
                    key={item.id}
                    className={`project-card ${isActive ? 'active' : ''}`}
                  >
                    <div
                      className="project-thumb-wrap"
                      onClick={() => handleOpenProject(item)}
                      title="Clique para abrir este pattern"
                    >
                      <img
                        src={item.thumbnailDataUrl}
                        alt={item.name}
                        className="project-thumb"
                      />
                      {isActive && (
                        <span className="brand-badge project-active-pill">
                          Aberto
                        </span>
                      )}
                    </div>

                    <div className="project-meta">
                      {renamingId === item.id ? (
                        <div style={{ display: 'flex', gap: 4 }}>
                          <input
                            type="text"
                            className="text-input"
                            autoFocus
                            value={renamingValue}
                            onChange={(e) => setRenamingValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleConfirmRename(item.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                          />
                          <button
                            className="btn btn-xs active"
                            onClick={() => void handleConfirmRename(item.id)}
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: 12.5,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                          title={item.name}
                        >
                          {item.name}
                        </div>
                      )}

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 10.5,
                          color: 'var(--text-muted)',
                        }}
                      >
                        <span>{item.categoryLabel}</span>
                        <span>{item.layerCount} cam.</span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        Atualizado em {dateStr}
                      </div>

                      <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                        <button
                          className="btn btn-xs active"
                          style={{ flex: 1 }}
                          onClick={() => handleOpenProject(item)}
                        >
                          Abrir
                        </button>
                        <button
                          className="btn btn-xs"
                          onClick={() => {
                            setRenamingId(item.id);
                            setRenamingValue(item.name);
                          }}
                          title="Renomear"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          className="btn btn-xs"
                          onClick={() => void handleDuplicate(item.id)}
                          title="Duplicar na biblioteca"
                        >
                          <Copy size={11} />
                        </button>
                        <button
                          className="btn btn-xs"
                          onClick={() =>
                            downloadProjectJson(item.name, item.config)
                          }
                          title="Baixar backup .pattern.json"
                        >
                          <Download size={11} />
                        </button>
                        <button
                          className={`btn btn-xs btn-danger ${
                            confirmDeleteId === item.id ? 'active' : ''
                          }`}
                          onClick={() => void handleDelete(item.id)}
                          title={
                            confirmDeleteId === item.id
                              ? 'Clique novamente para confirmar exclusão'
                              : 'Excluir projeto'
                          }
                        >
                          {confirmDeleteId === item.id ? 'Confirmar?' : <Trash2 size={11} />}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Rascunho atual é salvo automaticamente no navegador (Autosave) e arquivos
            `.pattern.json` incluem imagens e curvas Escher para guardar no Google Drive.
          </span>
          <button className="btn" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
