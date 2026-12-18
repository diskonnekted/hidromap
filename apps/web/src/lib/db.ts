/**
 * lib/db.ts
 * Koneksi SQLite (better-sqlite3) + opsional mod_spatialite.
 *
 * Pola akses:
 *  - GET (search/inspect)  → koneksi read-only
 *  - POST (ews/ingest)     → koneksi tulis tunggal (serialized)
 *
 * Database: data/sqlite/flood_banjarnegara.db (di luar webroot public/).
 */
import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const DB_PATH =
  process.env.FLOOD_DB_PATH ??
  path.join(process.cwd(), "..", "..", "data", "sqlite", "flood_banjarnegara.db");

// Singleton koneksi (reuse lintas request pada runtime Node)
let _db: Database.Database | null = null;
let _spatialiteLoaded = false;

function resolveDbPath(): string {
  const candidates = [
    DB_PATH,
    path.join(process.cwd(), "data", "sqlite", "flood_banjarnegara.db"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return DB_PATH; // fallback (akan error jelas saat dibuka)
}

export function getDb(): Database.Database {
  if (_db) return _db;

  const dbPath = resolveDbPath();
  _db = new Database(dbPath);
  _db.pragma("journal_mode = WAL");
  _db.pragma("synchronous = NORMAL");
  _db.pragma("foreign_keys = ON");
  _db.pragma("cache_size = -32000");

  // Coba muat SpatiaLite (opsional — aplikasi tetap jalan tanpa ini)
  try {
    _db.loadExtension("mod_spatialite");
    _db.exec("SELECT InitSpatialMetaData(1);");
    _spatialiteLoaded = true;
    console.log("[db] SpatiaLite loaded");
  } catch {
    _spatialiteLoaded = false;
    console.log("[db] SpatiaLite not available — using plain SQLite (geom_geojson fallback)");
  }

  return _db;
}

export function isSpatialiteAvailable(): boolean {
  getDb();
  return _spatialiteLoaded;
}

export function dbPath(): string {
  return resolveDbPath();
}

/**
 * Cek tabel & versi spatialite (untuk health-check /api).
 */
export function health(): { spatialite: boolean; spatialiteVersion: string | null } {
  const db = getDb();
  let version: string | null = null;
  if (_spatialiteLoaded) {
    try {
      version = (db.prepare("SELECT spatialite_version() AS v").get() as { v: string }).v;
    } catch {
      version = null;
    }
  }
  return { spatialite: _spatialiteLoaded, spatialiteVersion: version };
}
