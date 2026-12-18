"""Ambil layer genangan NYATA dari Google Earth Engine untuk Kab. Banjarnegara.

Menggantikan dua layer proksi (hist_flood, s1_freq) yang sebelumnya diturunkan
dari DEM+HAND, dengan observasi satelit sesungguhnya:

  hist_flood -> JRC/GSW1_4/GlobalSurfaceWater band `occurrence`
                (frekuensi sebuah pixel tergenang 1984-2021, satelit Landsat)
  s1_freq    -> frekuensi genangan dari Sentinel-1 GRD VV (2019-sekarang),
                diamplifikasi HAND < 15 m agar hanya dataran rendah yang dihitung

Unduhan memakai getDownloadURL bertahap pada grid petak, jadi tidak butuh
Google Drive maupun Export task.

Pakai:
    export EE_PROJECT=ee-namaproject
    python3 /tmp/gee_fetch.py
"""

import json
import math
import os
import sys
import time
import urllib.request

import numpy as np
import ee

OUT = "/tmp/gee_raw"
LON0, LAT0, D = 109.36147, -7.16231, 0.0001
H0, W0 = 4424, 5656           # grid identik dengan elevation.tif -> tile sejajar
LON1, LAT1 = LON0 + W0 * D, LAT0 - H0 * D
CHUNK = 1024                  # piksel per sisi tiap unduhan


def init():
    proj = os.environ.get("EE_PROJECT") or (sys.argv[1] if len(sys.argv) > 1 else None)
    if not proj:
        sys.exit("EE_PROJECT belum diset (contoh: export EE_PROJECT=ee-namaproject)")
    ee.Initialize(project=proj)
    print("project:", proj, "->", ee.Number(1).getInfo())


def region():
    return ee.Geometry.Rectangle([LON0, LAT1, LON1, LAT0], proj="EPSG:4326", geodesic=False)


def hist_flood():
    """JRC Global Surface Water occurrence 0-100 (persen waktu tergenang)."""
    return (
        ee.Image("JRC/GSW1_4/GlobalSurfaceWater")
        .select("occurrence")
        .unmask(0)
        .rename("occurrence")
    )


def hand():
    # GLO-30 kini berupa ImageCollection -> mosaik dulu, batasi ke wilayah
    dem = (
        ee.ImageCollection("COPERNICUS/DEM/GLO30")
        .filterBounds(region())
        .select("DEM")
        .mosaic()
    )
    # HAND kasar di GEE: elevasi dikurangi minimum lokal (proxy dataran rendah)
    # radius 255 px (~7,6 km) karena kernel focalMin dibatasi 512 px
    relief = dem.subtract(dem.focal_min(255, "square"))
    return relief.rename("relief")


def s1_freq():
    """Frekuensi genangan Sentinel-1: proporsi observasi yang lebih gelap dari
    median temporal pixel itu sendiri (change detection, k=3 dB).

    Ambang absolut kurang andal di sini: persentil-1 dari VV median hanya
    -11,3 dB, jauh di atas -16 dB yang lazim dipakai, sehingga hampir tidak ada
    pixel yang pernah terdeteksi tergenang.
    """
    col = (
        ee.ImageCollection("COPERNICUS/S1_GRD")
        .filterBounds(region())
        .filterDate("2019-01-01", "2025-12-01")
        .filter(ee.Filter.eq("instrumentMode", "IW"))
        .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VV"))
        .select("VV")
    )
    med = col.median()
    threshold = med.subtract(3)
    freq = col.map(lambda im: im.lt(threshold)).sum().divide(col.size())
    freq = freq.multiply(100).rename("s1freq")
    # batasi ke dataran rendah saja
    low = hand().lt(15)
    return freq.updateMask(low).unmask(0).rename("s1freq")


def grab(img, band):
    """Unduh satu band pada grid penuh lewat petak, kembalikan array float."""
    out = np.full((H0, W0), np.nan, np.float32)
    ntx, nty = math.ceil(W0 / CHUNK), math.ceil(H0 / CHUNK)
    for j in range(nty):
        for i in range(ntx):
            x0, y0 = i * CHUNK, j * CHUNK
            w, h = min(CHUNK, W0 - x0), min(CHUNK, H0 - y0)
            lon_a, lat_a = LON0 + x0 * D, LAT0 - y0 * D
            sub = img.clip(ee.Geometry.Rectangle(
                [lon_a, lat_a - h * D, lon_a + w * D, lat_a], proj="EPSG:4326", geodesic=False))
            for attempt in range(4):
                try:
                    url = sub.getDownloadURL({
                        "name": band, "crs": "EPSG:4326",
                        "crsTransform": [D, 0, lon_a, 0, -D, lat_a],
                        "format": "NPY",
                        # dimensions WAJIB: tanpa ini crsTransform menghasilkan 1x1
                        "dimensions": f"{w}x{h}",
                    })
                    p = "/tmp/_chunk.npy"
                    urllib.request.urlretrieve(url, p)
                    a = np.load(p).astype(np.float32)
                    if a.ndim == 3:
                        a = a[..., 0]
                    hh, ww = min(h, a.shape[0]), min(w, a.shape[1])
                    out[y0:y0 + hh, x0:x0 + ww] = a[:hh, :ww]
                    print(f"  {band} {j}/{nty} {i}/{ntx}", flush=True)
                    break
                except Exception as e:
                    if attempt == 3:
                        raise
                    print(f"  retry {band} {j},{i}: {str(e)[:90]}", flush=True)
                    time.sleep(3 * (attempt + 1))
    return out


def main():
    init()
    os.makedirs(OUT, exist_ok=True)
    jobs = {"hist_flood": hist_flood, "s1_freq": s1_freq}
    want = sys.argv[1] if len(sys.argv) > 1 else None
    for key, fn in jobs.items():
        if want and want != key:
            continue
        p = f"{OUT}/{key}.npy"
        if os.path.exists(p):
            print("skip", key)
            continue
        np.save(p, grab(fn(), key))
    for key in (jobs if not want else [want]):
        a = np.load(f"{OUT}/{key}.npy")
        v = a[np.isfinite(a)]
        print(key, "shape", a.shape, "min", float(v.min()), "max", float(v.max()),
              "mean", round(float(v.mean()), 3), "nan", int(np.isnan(a).sum()))
    print("DONE ->", OUT)


if __name__ == "__main__":
    main()
