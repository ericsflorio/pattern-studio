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
      setErrorMsg('Unable to access local library (IndexedDB).');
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
    const cleanName = projectNameInput.trim() || 'Untitled Pattern';
    const now = Date.now();
    const existing =
      !asNewCopy && currentProjectId
        ? projects.find((p) => p.id === currentProjectId)
        : undefined;

    const id = existing ? existing.id : createProjectId();
    const finalName = asNewCopy && existing ? `${cleanName} (copy)` : cleanName;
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
    onNotify(`Project "${finalName}" saved to library!`);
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
    onNotify(`Project "${record.name}" opened.`);
    onClose();
  };

  const handleDuplicate = async (id: string) => {
    const copy = await duplicateProject(id);
    if (copy) {
      await refreshList();
      onNotify(`Copy "${copy.name}" created.`);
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
      onNotify(`Project "${name}" imported and saved to library!`);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to import .pattern.json file.'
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
            <span>Pattern Library (Local Storage + .pattern.json Backup)</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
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
              placeholder="Current pattern name..."
            />
            <button
              className="btn btn-primary btn-xs"
              style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}
              onClick={() => void handleSaveCurrent(false)}
              title="Save changes to local app library"
            >
              <Save size={13} />
              <span>{currentProjectId ? 'Update Saved' : 'Save to Library'}</span>
            </button>
            {currentProjectId && (
              <button
                className="btn btn-xs"
                style={{ padding: '6px 9px', whiteSpace: 'nowrap' }}
                onClick={() => void handleSaveCurrent(true)}
                title="Save as a separate new project in library"
              >
                <Copy size={12} />
                <span>Save Copy</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              className="btn btn-xs"
              style={{ padding: '6px 9px' }}
              onClick={() => {
                dispatch({ type: 'NEW_PROJECT' });
                onNotify('New project started.');
                onClose();
              }}
              title="Start a new blank pattern"
            >
              <FilePlus2 size={13} />
              <span>New</span>
            </button>
            <button
              className="btn btn-xs"
              style={{ padding: '6px 9px' }}
              onClick={() =>
                downloadProjectJson(projectNameInput || currentProjectName, config)
              }
              title="Download full project (.pattern.json) for portable backup"
            >
              <Download size={13} />
              <span>Backup .json</span>
            </button>
            <button
              className="btn btn-xs"
              style={{ padding: '6px 9px' }}
              onClick={() => importJsonRef.current?.click()}
              title="Import a previously saved .pattern.json file"
            >
              <Upload size={13} />
              <span>Import .json</span>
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
            placeholder="Search saved patterns by name or type (Escher, Multi, p4m...)"
          />
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {filteredProjects.length} {filteredProjects.length === 1 ? 'project' : 'projects'}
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
              Loading local library...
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
                ? 'Your library is empty. Click "Save to Library" above to store your first pattern with an editable thumbnail!'
                : 'No patterns match your search.'}
            </div>
          ) : (
            <div className="library-grid">
              {filteredProjects.map((item) => {
                const isActive = item.id === currentProjectId;
                const dateStr = new Date(item.updatedAt).toLocaleString('en-US', {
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
                      title="Click to open this pattern"
                    >
                      <img
                        src={item.thumbnailDataUrl}
                        alt={item.name}
                        className="project-thumb"
                      />
                      {isActive && (
                        <span className="brand-badge project-active-pill">
                          Open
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
                        <span>{item.layerCount} layers</span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        Updated {dateStr}
                      </div>

                      <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                        <button
                          className="btn btn-xs active"
                          style={{ flex: 1 }}
                          onClick={() => handleOpenProject(item)}
                        >
                          Open
                        </button>
                        <button
                          className="btn btn-xs"
                          onClick={() => {
                            setRenamingId(item.id);
                            setRenamingValue(item.name);
                          }}
                          title="Rename"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          className="btn btn-xs"
                          onClick={() => void handleDuplicate(item.id)}
                          title="Duplicate in library"
                        >
                          <Copy size={11} />
                        </button>
                        <button
                          className="btn btn-xs"
                          onClick={() =>
                            downloadProjectJson(item.name, item.config)
                          }
                          title="Download .pattern.json backup"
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
                              ? 'Click again to confirm deletion'
                              : 'Delete project'
                          }
                        >
                          {confirmDeleteId === item.id ? 'Confirm?' : <Trash2 size={11} />}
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
            Current draft is autosaved in the browser, and `.pattern.json` files
            include bitmaps and Escher curves for portable backup.
          </span>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
