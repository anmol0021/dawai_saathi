// Draws the app icon (teal square, white capsule, small heart-red dot) into PNGs with no dependencies.
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const teal = [15, 118, 110], white = [255, 255, 255], red = [239, 68, 68];
  // capsule: rotated rounded rectangle centred, approximated by distance to a segment
  const cx = size / 2, cy = size / 2, half = size * 0.22, r = size * 0.13;
  const ang = -Math.PI / 4, ux = Math.cos(ang), uy = Math.sin(ang);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - cx, dy = y - cy;
      const t = Math.max(-half, Math.min(half, dx * ux + dy * uy));
      const d = Math.hypot(dx - t * ux, dy - t * uy);
      let col = teal;
      if (d < r) col = (dx * ux + dy * uy) > 0 ? white : [204, 251, 241];
      if (Math.hypot(x - size * 0.74, y - size * 0.26) < size * 0.08) col = red;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = col[0]; raw[o + 1] = col[1]; raw[o + 2] = col[2]; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
for (const s of [192, 512]) writeFileSync(`public/icons/icon-${s}.png`, png(s));
writeFileSync("app/apple-icon.png", png(180));
writeFileSync("app/icon.png", png(64));
console.log("icons written");
