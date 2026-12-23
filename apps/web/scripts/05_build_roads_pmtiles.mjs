// ================================================================
// 05_build_roads_pmtiles.mjs
// Konversi GeoJSON jalan (SIMTARU) → PMTiles v3 TANPA tippecanoe.
// Pipeline: geojson-vt (tiling) → vt-pbf (encoding) → writer PMTiles sendiri.
// Jalankan dari apps/web (agar resolve node_modules):
//   node scripts/05_build_roads_pmtiles.mjs
// ================================================================
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import geojsonvt from "geojson-vt";
import vtpbf from "vt-pbf";

const SRC =
  "/media/diskonekted/NVME1/tataruang2/geojson/index/kab_transportasi.geojson";
const OUT =
  "/media/diskonekted/NVME1/esmap/apps/web/public/tiles/roads.pmtiles";
const LAYER_NAME = "roads";
const MIN_Z = 8;
const MAX_Z = 14;

// ---------- util varint (unsigned LEB128) ----------
function writeVarint(v) {
  const out = [];
  v = Math.floor(v);
  while (v >= 0x80) {
    out.push((v % 128) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v & 0x7f);
  return Buffer.from(out);
}

// ---------- Hilbert tileId (sama persis dgn pmtiles JS) ----------
const tzValues = [];
for (let z = 0; z < 27; z++) {
  tzValues.push(z === 0 ? 0 : (Math.pow(4, z) - 1) / 3);
}
function rotate(n, xy, rx, ry) {
  if (ry === 0) {
    if (rx === 1) {
      xy[0] = n - 1 - xy[0];
      xy[1] = n - 1 - xy[1];
    }
    const t = xy[0];
    xy[0] = xy[1];
    xy[1] = t;
  }
}
function zxyToTileId(z, x, y) {
  const acc = tzValues[z];
  const n = Math.pow(2, z);
  const xy = [x, y];
  let d = 0;
  let s = n / 2;
  while (s > 0) {
    const rx = (xy[0] & s) > 0 ? 1 : 0;
    const ry = (xy[1] & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    rotate(s, xy, rx, ry);
    s = s / 2;
  }
  return acc + d;
}

// ---------- baca data ----------
console.log("Baca", SRC);
const gj = JSON.parse(fs.readFileSync(SRC, "utf8"));
console.log("  features:", gj.features.length);

// bbox
let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
for (const f of gj.features) {
  const g = f.geometry;
  if (!g) continue;
  const walk = (c) => {
    if (typeof c[0] === "number") {
      if (c[0] < minLon) minLon = c[0];
      if (c[0] > maxLon) maxLon = c[0];
      if (c[1] < minLat) minLat = c[1];
      if (c[1] > maxLat) maxLat = c[1];
    } else for (const cc of c) walk(cc);
  };
  walk(g.coordinates);
}
console.log("  bbox:", [minLon, minLat, maxLon, maxLat].map((v) => v.toFixed(4)));

// ---------- geojson-vt ----------
const t0 = Date.now();
const index = geojsonvt(gj, {
  maxZoom: MAX_Z,
  buffer: 64,
  tolerance: 3,
});
console.log("  geojson-vt:", Date.now() - t0, "ms");

// ---------- enumerasi tile hanya yang berisi ----------
const tiles = [];
function walk(z, x, y) {
  const tile = index.getTile(z, x, y);
  if (!tile || !tile.features || tile.features.length === 0) return;
  if (z >= MIN_Z) tiles.push({ z, x, y, tile });
  if (z < MAX_Z) {
    walk(z + 1, x * 2, y * 2);
    walk(z + 1, x * 2 + 1, y * 2);
    walk(z + 1, x * 2, y * 2 + 1);
    walk(z + 1, x * 2 + 1, y * 2 + 1);
  }
}
walk(0, 0, 0);
console.log("  tile berisi:", tiles.length);

// sort by Hilbert tileId
for (const t of tiles) t.id = zxyToTileId(t.z, t.x, t.y);
tiles.sort((a, b) => a.id - b.id);

// ---------- encode tiap tile ke MVT + gzip ----------
const entries = [];
let tileDataParts = [];
let offset = 0;
let feats = 0;
for (const t of tiles) {
  const pbf = vtpbf.fromGeojsonVt({ [LAYER_NAME]: t.tile });
  const gz = zlib.gzipSync(Buffer.from(pbf));
  feats += t.tile.features.length;
  entries.push({
    id: t.id,
    runLength: 1,
    length: gz.length,
    offset: offset, // absolute
  });
  tileDataParts.push(gz);
  offset += gz.length;
}
console.log("  total fitur dalam tile:", feats, ", ukuran tile data:", Math.round(offset / 1024), "KiB");

// ---------- serialisasi root directory + gzip ----------
function serializeDir(ents) {
  const chunks = [];
  chunks.push(writeVarint(ents.length));
  let prevId = 0;
  for (const e of ents) {
    chunks.push(writeVarint(e.id - prevId));
    prevId = e.id;
  }
  for (const e of ents) chunks.push(writeVarint(e.runLength));
  for (const e of ents) chunks.push(writeVarint(e.length));
  for (const e of ents) chunks.push(writeVarint(e.offset + 1)); // explicit offset
  chunks.push(writeVarint(0)); // no leaf dirs
  return Buffer.concat(chunks);
}
const dirRaw = serializeDir(entries);
const rootDir = zlib.gzipSync(dirRaw);
console.log("  root dir:", dirRaw.length, "→ gz", rootDir.length, "bytes");

// ---------- metadata ----------
const metadata = {
  name: "Jaringan Jalan Kabupaten Banjarnegara",
  description:
    "Ruas jalan Kabupaten Banjarnegara dari SIMTARU (tataruang2) — 262 ruas.",
  attribution: "SIMTARU / esmap",
  type: "overlay",
  version: "1",
  vector_layers: [
    {
      id: LAYER_NAME,
      description: "Ruas jalan (NAMOBJ, REMARK, STSJRN, panjang_km_geo)",
      minzoom: MIN_Z,
      maxzoom: MAX_Z,
      fields: {},
    },
  ],
};
const metaGz = zlib.gzipSync(Buffer.from(JSON.stringify(metadata)));

// ---------- header v3 (127 byte) ----------
const header = Buffer.alloc(127);
header.write("PMTiles", 0, "ascii");
header.writeUInt8(3, 7);
const rootOff = 127;
const metaOff = rootOff + rootDir.length;
const tileOff = metaOff + metaGz.length;
const tileLen = offset;
let o = 8;
header.writeBigUInt64LE(BigInt(rootOff), o); o += 8;
header.writeBigUInt64LE(BigInt(rootDir.length), o); o += 8;
header.writeBigUInt64LE(BigInt(metaOff), o); o += 8;
header.writeBigUInt64LE(BigInt(metaGz.length), o); o += 8;
header.writeBigUInt64LE(0n, o); o += 8; // leaf_off
header.writeBigUInt64LE(0n, o); o += 8; // leaf_len
header.writeBigUInt64LE(BigInt(tileOff), o); o += 8;
header.writeBigUInt64LE(BigInt(tileLen), o); o += 8;
header.writeBigUInt64LE(BigInt(entries.length), o); o += 8; // n_addr
header.writeBigUInt64LE(BigInt(entries.length), o); o += 8; // n_ent
header.writeBigUInt64LE(BigInt(entries.length), o); o += 8; // n_content
header.writeUInt8(1, 96); // clustered
header.writeUInt8(2, 97); // internal compression gzip
header.writeUInt8(2, 98); // tile compression gzip
header.writeUInt8(1, 99); // tile type mvt
header.writeUInt8(MIN_Z, 100);
header.writeUInt8(MAX_Z, 101);
const e7 = (v) => Math.round(v * 1e7);
header.writeInt32LE(e7(minLon), 102);
header.writeInt32LE(e7(minLat), 106);
header.writeInt32LE(e7(maxLon), 110);
header.writeInt32LE(e7(maxLat), 114);
header.writeUInt8(11, 118); // center zoom
header.writeInt32LE(e7((minLon + maxLon) / 2), 119);
header.writeInt32LE(e7((minLat + maxLat) / 2), 123);

// ---------- tulis file ----------
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const fd = fs.openSync(OUT, "w");
fs.writeSync(fd, header);
fs.writeSync(fd, rootDir);
fs.writeSync(fd, metaGz);
for (const gz of tileDataParts) fs.writeSync(fd, gz);
fs.closeSync(fd);

const size = fs.statSync(OUT).size;
console.log(`Selesai: ${OUT} (${Math.round(size / 1024)} KiB, ${entries.length} tile z${MIN_Z}-z${MAX_Z})`);
