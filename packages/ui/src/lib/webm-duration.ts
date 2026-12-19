/**
 * MediaRecorder writes WebM files without a duration (the recorder does not
 * know it when it writes the header), so browsers report `Infinity` and seek
 * badly. These helpers insert the EBML `Duration` element into the segment
 * `Info` once the recording is over.
 *
 * Only the head of the file is parsed and rewritten; the clusters are reused
 * as they are. Anything unexpected (no `Info` before the first cluster, a
 * `SeekHead` whose offsets would shift, an unknown-size `Info`) leaves the
 * file untouched.
 */

const EBML_HEADER_ID = 0x1a45dfa3;
const SEGMENT_ID = 0x18538067;
const SEEK_HEAD_ID = 0x114d9b74;
const INFO_ID = 0x1549a966;
const CLUSTER_ID = 0x1f43b675;
const TIMECODE_SCALE_ID = 0x2ad7b1;
const DURATION_ID = 0x4489;

const DEFAULT_TIMECODE_SCALE = 1_000_000;

/** Bytes read from the head of a recording to find `Info`. */
export const WEBM_HEAD_BYTES = 64 * 1024;

type Vint = { value: number; length: number; unknown: boolean };

function readVint(bytes: Uint8Array, offset: number, keepMarker: boolean): Vint | null {
  const first = bytes[offset];
  if (first === undefined || first === 0) {
    return null;
  }
  let length = 1;
  while (length <= 8 && (first & (0x80 >> (length - 1))) === 0) {
    length += 1;
  }
  if (length > 8 || offset + length > bytes.length) {
    return null;
  }
  const marker = 0x80 >> (length - 1);
  let value = keepMarker ? first : first & (marker - 1);
  let allOnes = (first & (marker - 1)) === marker - 1;
  for (let i = 1; i < length; i += 1) {
    const byte = bytes[offset + i]!;
    value = value * 256 + byte;
    if (byte !== 0xff) {
      allOnes = false;
    }
  }
  return { value, length, unknown: !keepMarker && allOnes };
}

type ElementHeader = {
  id: number;
  start: number;
  sizeOffset: number;
  sizeLength: number;
  dataStart: number;
  size: number;
  unknownSize: boolean;
};

function readElementHeader(bytes: Uint8Array, offset: number): ElementHeader | null {
  const id = readVint(bytes, offset, true);
  if (!id) {
    return null;
  }
  const size = readVint(bytes, offset + id.length, false);
  if (!size) {
    return null;
  }
  return {
    id: id.value,
    start: offset,
    sizeOffset: offset + id.length,
    sizeLength: size.length,
    dataStart: offset + id.length + size.length,
    size: size.value,
    unknownSize: size.unknown,
  };
}

function readUint(bytes: Uint8Array, start: number, size: number): number {
  let value = 0;
  for (let i = 0; i < size; i += 1) {
    value = value * 256 + bytes[start + i]!;
  }
  return value;
}

/** Size field of `length` bytes; null when the value does not fit. */
function encodeSize(value: number, length: number): Uint8Array | null {
  // All ones is reserved for "unknown size".
  if (length < 1 || length > 8 || value >= 2 ** (7 * length) - 1) {
    return null;
  }
  const out = new Uint8Array(length);
  let rest = value;
  for (let i = length - 1; i >= 0; i -= 1) {
    out[i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  out[0]! |= 0x80 >> (length - 1);
  return out;
}

function float64(value: number): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, value);
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export type WebmHeadPatch = {
  /** Rewritten head of the file. */
  head: Uint8Array;
  /** Offset in the original file where the untouched rest starts. */
  restOffset: number;
};

/**
 * Plans the rewrite of a WebM head so that it carries `durationMs`.
 * `bytes` holds at least the start of the file up to the end of `Info`.
 * Returns null when the file is not a WebM this function can patch safely.
 */
export function planWebmDurationPatch(
  bytes: Uint8Array,
  durationMs: number,
): WebmHeadPatch | null {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return null;
  }
  const ebml = readElementHeader(bytes, 0);
  if (!ebml || ebml.id !== EBML_HEADER_ID || ebml.unknownSize) {
    return null;
  }
  const segment = readElementHeader(bytes, ebml.dataStart + ebml.size);
  if (!segment || segment.id !== SEGMENT_ID) {
    return null;
  }

  let offset = segment.dataStart;
  let info: ElementHeader | null = null;
  while (offset < bytes.length) {
    const child = readElementHeader(bytes, offset);
    if (!child || child.unknownSize) {
      return null;
    }
    if (child.id === SEEK_HEAD_ID || child.id === CLUSTER_ID) {
      // A SeekHead holds offsets that the insertion would break.
      return null;
    }
    if (child.id === INFO_ID) {
      info = child;
      break;
    }
    offset = child.dataStart + child.size;
  }
  if (!info) {
    return null;
  }
  const infoEnd = info.dataStart + info.size;
  if (infoEnd > bytes.length) {
    return null;
  }

  let timecodeScale = DEFAULT_TIMECODE_SCALE;
  let existingDuration: ElementHeader | null = null;
  for (let at = info.dataStart; at < infoEnd; ) {
    const child = readElementHeader(bytes, at);
    if (!child || child.unknownSize || child.dataStart + child.size > infoEnd) {
      return null;
    }
    if (child.id === TIMECODE_SCALE_ID && child.size > 0 && child.size <= 8) {
      timecodeScale = readUint(bytes, child.dataStart, child.size) || DEFAULT_TIMECODE_SCALE;
    } else if (child.id === DURATION_ID) {
      existingDuration = child;
    }
    at = child.dataStart + child.size;
  }

  const ticks = (durationMs * 1_000_000) / timecodeScale;

  if (existingDuration) {
    const head = bytes.slice(0, infoEnd);
    if (existingDuration.size === 8) {
      head.set(float64(ticks), existingDuration.dataStart);
    } else if (existingDuration.size === 4) {
      const four = new Uint8Array(4);
      new DataView(four.buffer).setFloat32(0, ticks);
      head.set(four, existingDuration.dataStart);
    } else {
      return null;
    }
    return { head, restOffset: infoEnd };
  }

  // Duration: ID 0x4489, size 8 (0x88), float64 big endian.
  const durationElement = concat([new Uint8Array([0x44, 0x89, 0x88]), float64(ticks)]);
  const added = durationElement.length;

  const infoSize = encodeSize(info.size + added, info.sizeLength);
  if (!infoSize) {
    return null;
  }

  const parts: Uint8Array[] = [];
  if (segment.unknownSize) {
    parts.push(bytes.slice(0, info.sizeOffset));
  } else {
    const segmentSize = encodeSize(segment.size + added, segment.sizeLength);
    if (!segmentSize) {
      return null;
    }
    parts.push(
      bytes.slice(0, segment.sizeOffset),
      segmentSize,
      bytes.slice(segment.dataStart, info.sizeOffset),
    );
  }
  parts.push(infoSize, bytes.slice(info.dataStart, infoEnd), durationElement);
  return { head: concat(parts), restOffset: infoEnd };
}

/** Reads the `Duration` of a WebM head in milliseconds, or null. Used by tests. */
export function readWebmDurationMs(bytes: Uint8Array): number | null {
  const ebml = readElementHeader(bytes, 0);
  if (!ebml || ebml.id !== EBML_HEADER_ID) return null;
  const segment = readElementHeader(bytes, ebml.dataStart + ebml.size);
  if (!segment || segment.id !== SEGMENT_ID) return null;
  for (let offset = segment.dataStart; offset < bytes.length; ) {
    const child = readElementHeader(bytes, offset);
    if (!child || child.unknownSize) return null;
    if (child.id === INFO_ID) {
      let scale = DEFAULT_TIMECODE_SCALE;
      let ticks: number | null = null;
      for (let at = child.dataStart; at < child.dataStart + child.size; ) {
        const field = readElementHeader(bytes, at);
        if (!field) return null;
        const view = new DataView(bytes.buffer, bytes.byteOffset + field.dataStart, field.size);
        if (field.id === TIMECODE_SCALE_ID) scale = readUint(bytes, field.dataStart, field.size);
        if (field.id === DURATION_ID) {
          ticks = field.size === 8 ? view.getFloat64(0) : view.getFloat32(0);
        }
        at = field.dataStart + field.size;
      }
      return ticks === null ? null : (ticks * scale) / 1_000_000;
    }
    offset = child.dataStart + child.size;
  }
  return null;
}

type BlobLike = Blob;

/** Bytes of a blob; falls back to FileReader where `arrayBuffer` is missing (jsdom). */
export async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

/**
 * Returns a copy of a WebM recording that declares `durationMs`, or the
 * recording itself when it is not WebM or cannot be patched safely.
 */
export async function withWebmDuration(
  blob: BlobLike,
  durationMs: number,
): Promise<BlobLike> {
  if (!blob.type.startsWith("audio/webm") && !blob.type.startsWith("video/webm")) {
    return blob;
  }
  try {
    const headBytes = await readBlobBytes(
      blob.slice(0, Math.min(blob.size, WEBM_HEAD_BYTES)),
    );
    const patch = planWebmDurationPatch(headBytes, durationMs);
    if (!patch) {
      return blob;
    }
    return new Blob([patch.head as BlobPart, blob.slice(patch.restOffset)], {
      type: blob.type,
    });
  } catch {
    return blob;
  }
}
