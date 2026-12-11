// Small images that browsers decode, in any size: a grey PNG and a grey
// baseline JPEG, for tests that need real screenshot files.

import { crc32, deflateSync } from 'node:zlib';

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const frame = Buffer.alloc(body.length + 8);
  frame.writeUInt32BE(data.length, 0);
  body.copy(frame, 4);
  frame.writeUInt32BE(crc32(body), body.length + 4);
  return frame;
};

/** A grey 8-bit greyscale PNG. */
export function png(width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth; colour type 0, greyscale
  // Each row: filter 0, then one grey byte per pixel.
  const row = Buffer.alloc(width + 1, 0x80);
  row[0] = 0;
  const rows = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const segment = (marker, data) => {
  const frame = Buffer.alloc(data.length + 4);
  frame.writeUInt16BE(0xff00 | marker, 0);
  frame.writeUInt16BE(data.length + 2, 2);
  Buffer.from(data).copy(frame, 4);
  return frame;
};

/**
 * A grey baseline greyscale JPEG. Each Huffman table has one code, 0: a DC
 * difference of 0 and the end of each block, so every 8x8 block is the bits
 * 00 and the image data is zero bytes.
 */
export function jpeg(width, height) {
  const size = Buffer.alloc(4);
  size.writeUInt16BE(height, 0);
  size.writeUInt16BE(width, 2);
  const oneCode = (tableClass) => [tableClass << 4, 1, ...Array(15).fill(0), 0];
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  const bits = blocks * 2;
  const data = Buffer.alloc(Math.ceil(bits / 8));
  // Pad the last byte with ones.
  if (bits % 8) data[data.length - 1] = 0xff >> (bits % 8);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xdb, [0, ...Array(64).fill(1)]),
    segment(0xc0, [8, ...size, 1, 1, 0x11, 0]),
    segment(0xc4, oneCode(0)),
    segment(0xc4, oneCode(1)),
    segment(0xda, [1, 1, 0x00, 0, 63, 0]),
    data,
    Buffer.from([0xff, 0xd9]),
  ]);
}
