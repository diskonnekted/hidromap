# Sumber data genangan satelit (Google Earth Engine)

Dua layer genangan di aplikasi ini **bukan lagi proksi** turunan DEM + HAND, melainkan hasil observasi satelit yang ditarik dari Google Earth Engine. Dokumen ini mencatat aset, parameter, dan jebakan teknisnya supaya bisa diulang.

## Prasyarat

1. Akun Google yang **terdaftar** di Earth Engine: <https://code.earthengine.google.com/register> (gratis, non-komersial). Pendaftaran membuat Cloud project `ee-<username>`.
2. `pip install earthengine-api` lalu `earthengine authenticate`.
3. `export EE_PROJECT=<project-terdaftar>`.

## Aset yang dipakai

| Layer target | Aset GEE | Band | Periode | Arti |
|---|---|---|---|---|
| `hist_flood` | `JRC/GSW1_4/GlobalSurfaceWater` | `occurrence` | 1984–2021 | persen waktu pixel terganggen (Landsat) |
| `s1_freq` | `COPERNICUS/S1_GRD` | `VV` | 2019-01-01 – 2025-12-01 | persen observasi yang ≥3 dB lebih gelap dari median temporal pixel itu |

Filter S1: `instrumentMode = IW`, polarisasi memuat `VV`, dibatasi `filterBounds` wilayah kabupaten. Total ±523 scene.

## Langkah

```bash
python3 notebooks/gee_fetch.py hist_flood      # JRC -> /tmp/gee_raw/occurrence.npy
python3 notebooks/gee_s1_raw.py                # ekspor frekuensi S1 ke EE asset
python3 notebooks/gee_s1_dl.py                 # unduh asset per petak -> .npy
# mask relief < 15 m dihitung lokal dari DEM, lalu:
python3 notebooks/gee_tiles.py hist_flood
python3 notebooks/gee_tiles.py s1_freq
```

Padding 3 petak, PNG selalu ditulis walau kosong, dan replikasi tepi mengikuti aturan yang sama seperti terrain-RGB.

Catatan grid: `gee_fetch.py` memakai kanvas GEE yang sedikit lebih luas daripada `elevation.tif` (origin dan ukuran piksel identik, jadi tetap sejajar 1:1). Saat menerapkan mask relief, DEM harus dipotong ke area tumpang tindih (`min(shape)`) lebih dulu — kalau tidak, `assert` bentuk akan gagal.

## Jebakan yang sudah ditemui

| Masalah | Sebab | Penyelesaian |
|---|---|---|
| Hasil unduhan 1×1 piksel | `crsTransform` tanpa `region`/`dimensions` | Kirim `dimensions` (dan `region`); cek `shape` hasil sebelum dipakai |
| Nilai tak wajar (−1,8e34) | `GEO_TIFF` untuk band float salah tafsir | Pakai `format: "NPY"` |
| Hampir tak ada genangan terdeteksi | Persentil-1 VV median hanya −11,3 dB, ambang −16 dB terlalu ketat | Deteksi perubahan: `VV < median − 3 dB` |
| Task ekspor >3 jam lalu dibatalkan | `focal_min` radius 255 px dijalankan di GEE | Mask relief dihitung lokal dari DEM setelah unduhan |
| `getDownloadURL` timeout | Komputasi 523 citra terlalu berat untuk unduhan sinkron | Materialkan ke EE asset dulu, unduh dari asset |

## Batasan metodologis

- `s1_freq` adalah indikator kecenderungan, bukan peta genangan terkalibrasi: tanpa koreksi sudut datang, tanpa filter speckle, dan mask dataran rendah memakai relief kasar — bukan HAND hidrologis hasil BFS.
- `hist_flood` mencatat semua air permukaan, jadi waduk dan sungai permanen ikut terhitung; ini bukan khusus banjir.
- Keduanya 30 m (JRC) dan ±11 m (grid S1), belum divalidasi lapangan.
