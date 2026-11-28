import type { PatternLayer } from '../types/pattern.ts';

/**
 * In-memory HTMLImageElement cache keyed by dataUrl.
 * Allows HTML5 Canvas 2D to draw bitmaps synchronously at 60 FPS once decoded.
 */
const imageCache = new Map<string, HTMLImageElement>();
const pendingCallbacks = new Map<string, Set<() => void>>();

/**
 * Returns the decoded HTMLImageElement for a dataUrl if ready,
 * or kicks off decoding and invokes `onLoad` once ready.
 */
export function getCachedImage(
  dataUrl: string,
  onLoad?: () => void
): HTMLImageElement | null {
  const existing = imageCache.get(dataUrl);
  if (existing) {
    if (existing.complete && existing.naturalWidth > 0) {
      return existing;
    }
    if (onLoad) {
      let set = pendingCallbacks.get(dataUrl);
      if (!set) {
        set = new Set();
        pendingCallbacks.set(dataUrl, set);
      }
      set.add(onLoad);
    }
    return null;
  }

  const img = new Image();
  imageCache.set(dataUrl, img);

  if (onLoad) {
    const set = new Set<() => void>([onLoad]);
    pendingCallbacks.set(dataUrl, set);
  }

  img.onload = () => {
    const callbacks = pendingCallbacks.get(dataUrl);
    pendingCallbacks.delete(dataUrl);
    if (callbacks) {
      for (const cb of callbacks) cb();
    }
  };
  img.onerror = () => {
    pendingCallbacks.delete(dataUrl);
  };
  img.src = dataUrl;
  return null;
}

/** Ensures every BitmapLayer in a project is decoded before offscreen export rendering. */
export async function ensureBitmapsLoaded(
  layers: readonly PatternLayer[]
): Promise<void> {
  const promises: Promise<void>[] = [];
  for (const layer of layers) {
    if (layer.kind !== 'bitmap') continue;
    const cached = getCachedImage(layer.dataUrl);
    if (cached) continue;
    promises.push(
      new Promise<void>((resolve) => {
        const img = imageCache.get(layer.dataUrl);
        if (!img) {
          resolve();
          return;
        }
        if (img.complete) {
          resolve();
          return;
        }
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      })
    );
  }
  await Promise.all(promises);
}

export interface LoadedImageFile {
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  bytes: Uint8Array;
  fileName: string;
}

/** Reads an uploaded/dropped image File into raw bytes, a Data URL, and natural dimensions. */
export async function readImageFile(file: File): Promise<LoadedImageFile> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error('Invalid or unsupported image format'));
    img.src = dataUrl;
  });

  // Prime cache immediately so first Canvas paint is instant
  const cached = new Image();
  cached.src = dataUrl;
  imageCache.set(dataUrl, cached);

  return {
    dataUrl,
    naturalWidth: dims.w,
    naturalHeight: dims.h,
    bytes,
    fileName: file.name,
  };
}
