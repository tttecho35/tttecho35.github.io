// Add a GPS directory to JPEG without changing any pixel data. For a camera
// JPEG with EXIF, keep the original TIFF offsets (including orientation,
// maker notes and thumbnail) by appending a replacement IFD0 at the end.
export function coordinates(point) {
  return (
    Array.isArray(point) &&
    point.length === 2 &&
    point.every((n, i) => Number.isFinite(n) && Math.abs(n) <= (i ? 180 : 90))
  );
}
function directory(old, point) {
  const le = !old || old[0] === 73;
  const source =
    old && new DataView(old.buffer, old.byteOffset, old.byteLength);
  const entries = [];
  let next = 0;
  if (source) {
    if (source.getUint16(2, le) !== 42) throw Error("无法识别原片位置格式");
    const offset = source.getUint32(4, le),
      count = source.getUint16(offset, le);
    next = source.getUint32(offset + 2 + count * 12, le);
    for (let i = 0; i < count; i++) {
      const start = offset + 2 + i * 12,
        tag = source.getUint16(start, le);
      if (tag !== 0x8825) entries.push([tag, old.slice(start, start + 12)]);
    }
  }
  const root = old ? old.length + (old.length % 2) : 8;
  const gps = root + 6 + 12 * (entries.length + 1),
    rationals = gps + 6 + 12 * 5;
  const data = new Uint8Array(rationals + 48),
    view = new DataView(data.buffer);
  const u16 = (at, n) => view.setUint16(at, n, le),
    u32 = (at, n) => view.setUint32(at, n, le);
  if (old) data.set(old);
  else data.set([73, 73, 42, 0]);
  u32(4, root);
  function field(at, tag, type, count, value) {
    u16(at, tag);
    u16(at + 2, type);
    u32(at + 4, count);
    if (typeof value === "number") u32(at + 8, value);
    else data.set(value, at + 8);
  }
  entries.push([0x8825]);
  u16(root, entries.length);
  entries
    .sort(([a], [b]) => a - b)
    .forEach(([tag, bytes], i) => {
      const at = root + 2 + 12 * i;
      if (bytes) data.set(bytes, at);
      else field(at, tag, 4, 1, gps);
    });
  u32(gps - 4, next);
  u16(gps, 5);
  field(gps + 2, 0, 1, 4, [2, 3, 0, 0]);
  point.forEach((value, i) => {
    const ref = (
      i ? (value < 0 ? "W" : "E") : value < 0 ? "S" : "N"
    ).charCodeAt(0);
    const addr = rationals + 24 * i;
    field(gps + 14 + i * 24, 1 + 2 * i, 2, 2, [ref, 0]);
    field(gps + 26 + i * 24, 2 + 2 * i, 5, 3, addr);
    const units = Math.round(Math.abs(value) * 36000000);
    [
      Math.floor(units / 36000000),
      Math.floor(units / 600000) % 60,
      units % 600000,
    ].forEach((num, j) => {
      u32(addr + j * 8, num);
      u32(addr + j * 8 + 4, j === 2 ? 10000 : 1);
    });
  });
  return data;
}
export async function withGPS(jpeg, point) {
  if (!coordinates(point)) return jpeg;
  const buf = new Uint8Array(await jpeg.slice(0, 262144).arrayBuffer());
  if (buf[0] !== 255 || buf[1] !== 216) throw Error("请用标准或原画导出位置");
  let start = 2,
    end = 2,
    old;
  for (let i = 2; buf[i] === 255; ) {
    const marker = buf[i + 1],
      size = buf[i + 2] * 256 + buf[i + 3],
      after = i + size + 2;
    if (marker === 218 || marker === 217 || !(size >= 2)) break;
    if (
      marker === 225 &&
      buf[i + 4] === 69 &&
      buf[i + 5] === 120 &&
      buf[i + 6] === 105 &&
      buf[i + 7] === 102
    ) {
      if (after > buf.length) throw Error("请用标准或原画导出位置");
      old = buf.slice(i + 10, after);
      start = i;
      end = after;
      break;
    }
    if (i === 2 && marker === 224) start = end = after;
    i = after;
  }
  const tiff = directory(old, point),
    length = 8 + tiff.length;
  if (length > 65535) throw Error("原片元数据过大，请用标准或原画导出位置");
  const header = Uint8Array.of(
    255,
    225,
    length >> 8,
    length & 255,
    69,
    120,
    105,
    102,
    0,
    0,
  );
  return new Blob([jpeg.slice(0, start), header, tiff, jpeg.slice(end)], {
    type: "image/jpeg",
  });
}
