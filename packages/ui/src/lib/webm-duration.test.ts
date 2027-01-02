import { describe, expect, it } from "vitest";

import {
  planWebmDurationPatch,
  readBlobBytes,
  readWebmDurationMs,
  withWebmDuration,
} from "./webm-duration";

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Element with a 1-byte size field (payload under 127 bytes). */
function element(id: number[], payload: Uint8Array): Uint8Array {
  return concat(bytes(...id), bytes(0x80 | payload.length), payload);
}

const UNKNOWN_SIZE = bytes(0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff);

const ebmlHeader = element([0x1a, 0x45, 0xdf, 0xa3], element([0x42, 0x82], bytes(0x77, 0x65, 0x62, 0x6d)));
const timecodeScale = element([0x2a, 0xd7, 0xb1], bytes(0x0f, 0x42, 0x40)); // 1 000 000
const muxingApp = element([0x4d, 0x80], bytes(0x43, 0x68, 0x72, 0x6f, 0x6d, 0x65));
const info = element([0x15, 0x49, 0xa9, 0x66], concat(timecodeScale, muxingApp));
const tracks = element([0x16, 0x54, 0xae, 0x6b], bytes(0xae, 0x80));
const cluster = concat(bytes(0x1f, 0x43, 0xb6, 0x75), UNKNOWN_SIZE, element([0xe7], bytes(0x00)), bytes(1, 2, 3, 4, 5));

/** What Chrome's MediaRecorder writes: unknown-size segment, Info without Duration. */
function chromeLikeWebm(): Uint8Array {
  return concat(ebmlHeader, bytes(0x18, 0x53, 0x80, 0x67), UNKNOWN_SIZE, info, tracks, cluster);
}

describe("planWebmDurationPatch", () => {
  it("inserts a Duration in Info and keeps the clusters", () => {
    const file = chromeLikeWebm();
    const patch = planWebmDurationPatch(file, 4_052);
    expect(patch).not.toBeNull();
    const patched = concat(patch!.head, file.slice(patch!.restOffset));

    expect(patched.length).toBe(file.length + 11);
    expect(readWebmDurationMs(patched)).toBeCloseTo(4_052, 6);
    // Tracks and clusters are byte for byte the same, after the head.
    expect(Array.from(patched.slice(patched.length - tracks.length - cluster.length))).toEqual(
      Array.from(concat(tracks, cluster)),
    );
  });

  it("honours the TimecodeScale of the file", () => {
    const scale = element([0x2a, 0xd7, 0xb1], bytes(0x03, 0xe8)); // 1 000 ns
    const file = concat(
      ebmlHeader,
      bytes(0x18, 0x53, 0x80, 0x67),
      UNKNOWN_SIZE,
      element([0x15, 0x49, 0xa9, 0x66], scale),
      cluster,
    );
    const patch = planWebmDurationPatch(file, 1_500)!;
    const patched = concat(patch.head, file.slice(patch.restOffset));
    expect(readWebmDurationMs(patched)).toBeCloseTo(1_500, 6);
  });

  it("updates a known segment size", () => {
    const body = concat(info, tracks, element([0x1f, 0x43, 0xb6, 0x75], bytes(1, 2, 3)));
    const sizeField = bytes(0x40 | (body.length >> 8), body.length & 0xff);
    const file = concat(ebmlHeader, bytes(0x18, 0x53, 0x80, 0x67), sizeField, body);
    const patch = planWebmDurationPatch(file, 2_000)!;
    const patched = concat(patch.head, file.slice(patch.restOffset));
    const segmentSizeAt = ebmlHeader.length + 4;
    const newSize = ((patched[segmentSizeAt]! & 0x3f) << 8) | patched[segmentSizeAt + 1]!;
    expect(newSize).toBe(body.length + 11);
    expect(readWebmDurationMs(patched)).toBeCloseTo(2_000, 6);
  });

  it("overwrites an existing Duration in place", () => {
    const zero = element([0x44, 0x89], new Uint8Array(8));
    const file = concat(
      ebmlHeader,
      bytes(0x18, 0x53, 0x80, 0x67),
      UNKNOWN_SIZE,
      element([0x15, 0x49, 0xa9, 0x66], concat(timecodeScale, zero)),
      cluster,
    );
    const patch = planWebmDurationPatch(file, 3_000)!;
    const patched = concat(patch.head, file.slice(patch.restOffset));
    expect(patched.length).toBe(file.length);
    expect(readWebmDurationMs(patched)).toBeCloseTo(3_000, 6);
  });

  it("leaves files it cannot patch safely", () => {
    const seekHead = element([0x11, 0x4d, 0x9b, 0x74], bytes(0x00));
    const withSeekHead = concat(ebmlHeader, bytes(0x18, 0x53, 0x80, 0x67), UNKNOWN_SIZE, seekHead, info, cluster);
    expect(planWebmDurationPatch(withSeekHead, 1_000)).toBeNull();

    const noInfo = concat(ebmlHeader, bytes(0x18, 0x53, 0x80, 0x67), UNKNOWN_SIZE, cluster);
    expect(planWebmDurationPatch(noInfo, 1_000)).toBeNull();

    expect(planWebmDurationPatch(bytes(0x00, 0x00, 0x01, 0x20), 1_000)).toBeNull();
    expect(planWebmDurationPatch(chromeLikeWebm(), 0)).toBeNull();
    expect(planWebmDurationPatch(chromeLikeWebm(), Number.NaN)).toBeNull();
  });
});

describe("withWebmDuration", () => {
  it("returns a WebM blob that declares the duration", async () => {
    const blob = new Blob([chromeLikeWebm() as BlobPart], { type: "video/webm" });
    const patched = await withWebmDuration(blob, 4_200);
    expect(patched.type).toBe("video/webm");
    expect(patched.size).toBe(blob.size + 11);
    const head = await readBlobBytes(patched);
    expect(readWebmDurationMs(head)).toBeCloseTo(4_200, 6);
  });

  it("keeps other formats and broken files as they are", async () => {
    const mp4 = new Blob([bytes(1, 2, 3) as BlobPart], { type: "video/mp4" });
    expect(await withWebmDuration(mp4, 1_000)).toBe(mp4);
    const broken = new Blob([bytes(0, 0, 0) as BlobPart], { type: "audio/webm" });
    expect(await withWebmDuration(broken, 1_000)).toBe(broken);
  });
});
