import type { PatternStudioPngMeta } from '../types/pattern.ts';

/**
 * Pure TypeScript PNG chunk reader/writer for embedding and extracting
 * `PatternStudioMeta` inside PNG `tEXt` chunks.
 * Works identically in browsers and Node.js without any external dependencies.
 */

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const META_KEYWORD = 'PatternStudioMeta';

// Precomputed IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

/** Computes unsigned 32-bit CRC over a byte slice. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Checks if bytes begin with the standard 8-byte PNG file signature. */
export function isPngBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function writeUint32BE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

/**
 * Injects a `tEXt` chunk right after the `IHDR` chunk of a valid PNG.
 * Format: [4-byte length][4-byte 'tEXt'][keyword + 0x00 + text][4-byte CRC32].
 */
export function injectPngTextChunk(
  pngBytes: Uint8Array,
  keyword: string,
  value: string
): Uint8Array {
  if (!isPngBytes(pngBytes) || pngBytes.length < 33) {
    return pngBytes;
  }

  const encoder = new TextEncoder();
  const keyBytes = encoder.encode(keyword);
  const valBytes = encoder.encode(value);
  const dataLen = keyBytes.length + 1 + valBytes.length;

  const chunkBytes = new Uint8Array(12 + dataLen);
  writeUint32BE(chunkBytes, 0, dataLen);
  chunkBytes[4] = 0x74; // 't'
  chunkBytes[5] = 0x45; // 'E'
  chunkBytes[6] = 0x58; // 'X'
  chunkBytes[7] = 0x74; // 't'
  chunkBytes.set(keyBytes, 8);
  chunkBytes[8 + keyBytes.length] = 0;
  chunkBytes.set(valBytes, 8 + keyBytes.length + 1);

  const crc = crc32(chunkBytes.subarray(4, 8 + dataLen));
  writeUint32BE(chunkBytes, 8 + dataLen, crc);

  // Insert immediately after IHDR chunk (which sits at offset 8: 4 len + 4 type + 13 data + 4 crc = 25 bytes -> end at 33)
  const ihdrLen = readUint32BE(pngBytes, 8);
  const insertAt = 8 + 12 + ihdrLen;

  const out = new Uint8Array(pngBytes.length + chunkBytes.length);
  out.set(pngBytes.subarray(0, insertAt), 0);
  out.set(chunkBytes, insertAt);
  out.set(pngBytes.subarray(insertAt), insertAt + chunkBytes.length);
  return out;
}

/** Extracts the text payload for a matching `tEXt` or uncompressed `iTXt` chunk keyword. */
export function extractPngTextChunk(
  pngBytes: Uint8Array,
  keyword: string
): string | null {
  if (!isPngBytes(pngBytes)) return null;
  const decoder = new TextDecoder();
  let offset = 8;

  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const type = decoder.decode(pngBytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBytes.length) break;

    if (type === 'tEXt') {
      const data = pngBytes.subarray(dataStart, dataEnd);
      const nul = data.indexOf(0);
      if (nul > 0) {
        const key = decoder.decode(data.subarray(0, nul));
        if (key === keyword) {
          return decoder.decode(data.subarray(nul + 1));
        }
      }
    } else if (type === 'iTXt') {
      const data = pngBytes.subarray(dataStart, dataEnd);
      const nul1 = data.indexOf(0);
      if (nul1 > 0) {
        const key = decoder.decode(data.subarray(0, nul1));
        if (key === keyword && nul1 + 3 < data.length) {
          const compressionFlag = data[nul1 + 1];
          if (compressionFlag === 0) {
            // Skip languageTag\0 and translatedKeyword\0
            const nul2 = data.indexOf(0, nul1 + 3);
            if (nul2 >= 0) {
              const nul3 = data.indexOf(0, nul2 + 1);
              if (nul3 >= 0) {
                return decoder.decode(data.subarray(nul3 + 1));
              }
            }
          }
        }
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  return null;
}

/** Embeds Pattern Studio alignment metadata into a PNG byte buffer. */
export function injectPatternStudioMeta(
  pngBytes: Uint8Array,
  meta: PatternStudioPngMeta
): Uint8Array {
  return injectPngTextChunk(pngBytes, META_KEYWORD, JSON.stringify(meta));
}

/** Extracts and validates Pattern Studio alignment metadata from PNG bytes (returns null if stripped/absent). */
export function extractPatternStudioMeta(
  pngBytes: Uint8Array
): PatternStudioPngMeta | null {
  const raw = extractPngTextChunk(pngBytes, META_KEYWORD);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PatternStudioPngMeta>;
    if (parsed && parsed.version === 1 && typeof parsed.exportKind === 'string') {
      return parsed as PatternStudioPngMeta;
    }
    return null;
  } catch {
    return null;
  }
}
