import { renderPatternSheetToCanvas } from '../export/pngExporter.ts';
import type {
  AutosaveDraft,
  PatternConfig,
  SavedProjectRecord,
} from '../types/pattern.ts';

/**
 * Local IndexedDB persistence for Pattern Studio.
 * Stores complete editable projects (including embedded bitmap Data URLs and thumbnails)
 * plus a continuous autosave draft so work is never lost on accidental tab close.
 */

const DB_NAME = 'PatternStudioDB';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_AUTOSAVE = 'autosave';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUTOSAVE)) {
        db.createObjectStore(STORE_AUTOSAVE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export function createProjectId(): string {
  return `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Returns a concise Portuguese category badge for a PatternConfig. */
export function getProjectCategoryLabel(config: PatternConfig): string {
  if (config.category === 'escher') {
    return `Escher • ${config.escherPreset.replace('escher-', '').toUpperCase()}`;
  }
  if (config.category === 'multi-polygon') {
    return `Multi • ${config.multiPolygonPreset.replace('arch-', '')}`;
  }
  if (config.useWallpaperPreset) {
    return `Simetria • ${config.wallpaperGroup}`;
  }
  return `Grid • ${config.gridType}`;
}

/** Generates a 280x196 PNG Data URL thumbnail of the current pattern. */
export async function generateProjectThumbnail(
  config: PatternConfig
): Promise<string> {
  const canvas = await renderPatternSheetToCanvas(config, 280, 196, 0.45, false, false);
  return canvas.toDataURL('image/png');
}

/** Lists all saved projects sorted from most recently updated to oldest. */
export async function listProjects(): Promise<SavedProjectRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as SavedProjectRecord[]) ?? [];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to list projects'));
  });
}

export async function getProject(id: string): Promise<SavedProjectRecord | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => resolve((req.result as SavedProjectRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read project'));
  });
}

export async function saveProject(record: SavedProjectRecord): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save project'));
  });
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete project'));
  });
}

export async function duplicateProject(
  id: string
): Promise<SavedProjectRecord | null> {
  const source = await getProject(id);
  if (!source) return null;
  const now = Date.now();
  const copy: SavedProjectRecord = {
    ...JSON.parse(JSON.stringify(source)),
    id: createProjectId(),
    name: `${source.name} (cópia)`,
    createdAt: now,
    updatedAt: now,
  };
  await saveProject(copy);
  return copy;
}

export async function renameProject(
  id: string,
  newName: string
): Promise<SavedProjectRecord | null> {
  const existing = await getProject(id);
  if (!existing) return null;
  const updated: SavedProjectRecord = {
    ...existing,
    name: newName.trim() || existing.name,
    updatedAt: Date.now(),
  };
  await saveProject(updated);
  return updated;
}

export async function saveAutosaveDraft(draft: AutosaveDraft): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUTOSAVE, 'readwrite');
    tx.objectStore(STORE_AUTOSAVE).put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save autosave draft'));
  });
}

export async function loadAutosaveDraft(): Promise<AutosaveDraft | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUTOSAVE, 'readonly');
    const req = tx.objectStore(STORE_AUTOSAVE).get('current-draft');
    req.onsuccess = () => resolve((req.result as AutosaveDraft | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to load autosave draft'));
  });
}
