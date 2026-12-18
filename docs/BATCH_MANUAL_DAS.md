# Batch Manual — Pengisian Data DAS / Sub-DAS (Gap #5)

> **Status kolom `sub_das` saat ini:** ✅ TERISI — diturunkan dari nama sungai
> (`NAMOBJ`) di ETL. Tributari utama (Serayu, Merawu/Mrawu, Tulis, Sapi, Urang,
> Pekacangan, Tengah) diberi sub-DAS sesuai namanya; sisanya "DAS Serayu".
>
> File `Batas_DAS_KLHK se-Indonesia` yang tersedia **tidak mencakup Jawa** (semua
> fitur di Sumatra/timur), sehingga boundary poligon resmi tidak dipakai. Dokumen
> ini dipertahankan sebagai panduan **bila** boundary poligon resmi diperoleh
> nanti (mengambil alih hasil turunan-nama dengan hasil spatial-join).

---

## 1. Latar Belakang

| Konteks | Penjelasan |
|---------|-----------|
| **Field** | `hydrology_features.sub_das` |
| **Makna** | Nama sub-watershed (sub-DAS) tempat ruas sungai berada |
| **Pemakaian** | Filter "hulu / tengah / hilir", agregasi debit, analisis inflow lintas kecamatan |
| **Kenapa NULL** | Source GeoJSON SIMTARU hanya memuat `kecamatan`, bukan `sub_das` |

Karena Kabupaten Banjarnegara berada di **DAS Serayu** (utara) dan **DAS Merawu
+ sub-DAS lain** (selatan/timur), assignment yang benar membutuhkan batas poligon
sub-DAS resmi.

---

## 2. Sumber Data Batas DAS (pilih salah satu)

| Sumber | Akses | Keterangan |
|--------|-------|-----------|
| **BPDAS Serayu-Opak-Progo** (Kementerian LHK) | Permohonan data resmi | Batas DAS/sub-DAS skala 1:50.000, paling otoritatif |
| **KLHK — SIBDA / SIGAP** | `https://sibda.menlhk.go.id` | Layer batas DAS nasional |
| **Direktorat Bina Teknik SDA (PUPR)** | data WSA (`data/raw/bna_sub_das.geojson` pada DATA_REQUIREMENTS.md) | Alternatif, format SHP→GeoJSON |
| **BIG — RBI/Nasional DEM turunan** | Ina-Geoportal | Turunan watershed memakai tauDEM (pelengkap, bukan primadona) |

Format terbaik: **GeoJSON** (tunggal/multi-poligon) dengan satu field nama, mis.
`NAMA_DAS` atau `NAMA`. Bila berupa SHP, konversi dulu:

```bash
ogr2ogr -f GeoJSON -t_srs EPSG:4326 \
  data/raw/bna_sub_das.geojson \
  data/raw/bna_sub_das.shp
```

---

## 3. Menjalankan Assignment

### Prasyarat
- Python 3 (stdlib saja — tanpa dependensi eksternal).
- DB: `data/sqlite/flood_banjarnegara.db` (sudah berisi hydrology_features).

### Langkah

```bash
# 1) Cek dulu (dry-run) — tidak menulis apa pun
python3 notebooks/04_assign_sub_das.py \
  --das data/raw/bna_sub_das.geojson \
  --name-field NAMA_DAS \
  --dry-run

# 2) Terapkan bila hasil sesuai
python3 notebooks/04_assign_sub_das.py \
  --das data/raw/bna_sub_das.geojson \
  --name-field NAMA_DAS
```

Script bersifat **idempotent** dan dapat dijalankan **bertahap (batch per
batch)**: ruas yang tidak cocok dengan poligon mana pun akan dibiarkan pada
nilai sebelumnya (tetap), sehingga sub-DAS bisa diisi inkremental.

### Verifikasi hasil

```bash
sqlite3 data/sqlite/flood_banjarnegara.db \
  "SELECT COALESCE(sub_das,'(null)') s, COUNT(*) c
   FROM hydrology_features GROUP BY s ORDER BY c DESC;"
```

---

## 4. Fallback Manual (bila data batas tidak tersedia)

Bila batas poligon resmi tidak dapat diperoleh dalam waktu dekat, gunakan
**tabel pemetaan manual** berdasarkan kecamatan → sub-DAS (perkiraan hidrologis,
bukan spatial join presisi):

| Kecamatan (wilayah) | Perkiraan sub-DAS |
|---------------------|------------------|
| Wanayasa, Kalibening, Pandanarum, Wanadadi (utara) | DAS Serayu — Hilir |
| Banjarnegara, Bawang, Pagedongan (tengah, sepanjang Serayu) | DAS Serayu — Tengah |
| Karangkobar, Purwanegara, Punggelan, Rakit (timur laut) | DAS Merawu |
| Sigaluh, Madukara, Susukan, Mandiraja, Purwareja Klampok (barat daya) | DAS Serayu — Hilir |
| Pejawaran, Batur (selatan, pegunungan) | Sub-DAS hulu regional |

> **Catatan:** pemetaan manual ini **kurang akurat** untuk analisis debit.
> Prioritaskan memperoleh poligon resmi (Bab 2) sebelum digunakan di produksi.

Cara menerapkan fallback manual (SQL):

```sql
UPDATE hydrology_features SET sub_das = 'DAS Serayu - Hilir'
WHERE kecamatan IN ('Wanayasa','Kalibening','Pandanarum','Wanadadi');
-- ... lanjutkan baris sesuai tabel di atas ...
```

---

## 5. Checklist Selesai

- [ ] Poligon batas sub-DAS diperoleh & dikonversi ke GeoJSON (EPSG:4326)
- [ ] `04_assign_sub_das.py --dry-run` menampilkan distribusi yang masuk akal
- [ ] Assignment diterapkan (bukan dry-run)
- [ ] Verifikasi distribusi `sub_das` tidak lagi semua NULL
- [ ] (Opsional) Kolom ini dipakai sebagai filter di panel layer
