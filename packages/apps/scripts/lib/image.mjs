// The format and pixel size of a PNG or JPEG image, read from its header, so
// check can compare an image with what app.json says about it without an
// image library. A file cut short or damaged counts as no image: its chunks
// or segments must reach the end of the image.

import { crc32 } from 'node:zlib';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// JPEG markers that start a frame and carry its size: SOF0–SOF15 without
// DHT (C4), JPG (C8) and DAC (CC).
const FRAME_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);
const EOI = Buffer.from([0xff, 0xd9]);

// A PNG whose chunks are all whole with matching checksums, from the
// header to IEND, with image data between.
function pngInfo(bytes) {
  let at = 8;
  let header;
  let data = false;
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const end = at + 12 + length;
    if (end > bytes.length) return undefined;
    const type = bytes.toString('latin1', at + 4, at + 8);
    if (crc32(bytes.subarray(at + 4, end - 4)) !== bytes.readUInt32BE(end - 4))
      return undefined;
    if (header === undefined) {
      if (type !== 'IHDR' || length !== 13) return undefined;
      header = {
        type: 'image/png',
        width: bytes.readUInt32BE(at + 8),
        height: bytes.readUInt32BE(at + 12),
      };
    } else if (type === 'IDAT') data = true;
    else if (type === 'IEND') return data ? header : undefined;
    at = end;
  }
  return undefined;
}

// A JPEG whose segments are whole up to its image data, which ends with EOI.
function jpegInfo(bytes) {
  let at = 2;
  let frame;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return undefined;
    const marker = bytes[at + 1];
    // Fill bytes before a marker.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Markers without a length: TEM and the restart markers.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xd9) return undefined;
    const length = bytes.readUInt16BE(at + 2);
    if (length < 2 || at + 2 + length > bytes.length) return undefined;
    // The image data follows its scan header and runs to EOI; markers in it
    // are restart markers or escaped bytes, never another EOI.
    if (marker === 0xda) {
      const end = bytes.lastIndexOf(EOI);
      return frame !== undefined && end >= at + 2 + length ? frame : undefined;
    }
    if (FRAME_MARKERS.has(marker) && frame === undefined) {
      if (length < 7) return undefined;
      frame = {
        type: 'image/jpeg',
        height: bytes.readUInt16BE(at + 5),
        width: bytes.readUInt16BE(at + 7),
      };
    }
    at += 2 + length;
  }
  return undefined;
}

/**
 * `{ type, width, height }` of a PNG or JPEG image in `bytes`, with `type` as
 * a media type; undefined for anything else, or an image cut short or
 * damaged.
 */
export function imageInfo(bytes) {
  if (PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) return pngInfo(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpegInfo(bytes);
  return undefined;
}
