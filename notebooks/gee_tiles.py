"""Ubah array hasil GEE (.npy, 0-100 %) menjadi tile PNG {z}/{x}/{y}.png.

Aturan (sama seperti perbaikan terrain-RGB):
- PNG selalu ditulis walau kosong -> tidak ada 404 saat peta dimiringkan
- padding 3 petak di tiap sisi
- RGB di-pad replikasi tepi (mode="edge") supaya tidak ada tepi hitam
- alpha dibuat terpisah lalu di-threshold, tegas

Pakai:
    python3 /tmp/gee_tiles.py hist_flood
    python3 /tmp/gee_tiles.py s1_freq
"""

import math
import os
import sys

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
LON0, LAT0, D = 109.36147, -7.16231, 0.0001
SRC = "/tmp/gee_raw"
# esmap/apps/web/public/tiles
BASE = "/media/diskonekted/NVME1/esmap/apps/web/public/tiles"

# palet: (batas_atas_persen, (r,g,b)) -- 0 % transparan total
RAMPS = {
    "hist_flood": [(0, (34, 211, 238)), (5, (14, 165, 233)),
                   (15, (37, 99, 235)), (40, (79, 70, 229)), (70, (124, 58, 237))],
    "s1_freq": [(0, (253, 224, 71)), (5, (251, 191, 36)),
                (15, (249, 115, 22)), (40, (239, 68, 68)), (70, (190, 24, 93))],
}


def merc(lon, lat, z):
    n = 256.0 * (2 ** z)
    x = (lon + 180.0) / 360.0 * n
    s = math.sin(math.radians(lat))
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
    return x, y


def colorize(a, ramp):
    """a: array 0-100. Kembalikan RGB uint8 + alpha uint8 (0 untuk 0 %)."""
    rgb = np.zeros(a.shape + (3,), np.uint8)
    for i in range(len(ramp)):
        lo = 1 if i == 0 else ramp[i][0]
        hi = ramp[i + 1][0] if i + 1 < len(ramp) else 1e9
        m = (a >= lo) & (a < hi)
        rgb[m] = ramp[i][1]
    alpha = np.where(a >= 1, 255, 0).astype(np.uint8)
    return rgb, alpha


def main(name):
    arr = np.load(f"{SRC}/{name}.npy")
    arr = np.nan_to_num(arr, nan=0.0)
    H, W = arr.shape
    rgb, alpha = colorize(arr, RAMPS[name])
    LON1, LAT1 = LON0 + W * D, LAT0 - H * D

    for z in range(8, 15):
        px0, py0 = merc(LON0, LAT0, z)
        px1, py1 = merc(LON1, LAT1, z)
        tw, th = max(1, round(px1 - px0)), max(1, round(py1 - py0))
        tx0, ty0 = int(px0 // 256) - 3, int(py0 // 256) - 3
        tx1, ty1 = int(px1 // 256) + 3, int(py1 // 256) + 3
        cw, ch = (tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256
        pl, pt = round(px0) - tx0 * 256, round(py0) - ty0 * 256
        pr, pb = cw - pl - tw, ch - pt - th
        assert min(pl, pt, pr, pb) >= 0

        pad = ((pt, pb), (pl, pr), (0, 0))
        # nearest untuk warna (jangan campur warna antar kelas), LANCZOS untuk alpha
        can = Image.fromarray(np.pad(rgb, pad, mode="edge"), "RGB").resize((cw, ch), Image.NEAREST)
        al = (Image.fromarray(np.pad(alpha, pad[:2], mode="edge"), "L")
              .resize((cw, ch), Image.NEAREST))
        can.putalpha(al)

        d = os.path.join(BASE, name, str(z))
        for tx in range(tx0, tx1 + 1):
            os.makedirs(os.path.join(d, str(tx)), exist_ok=True)
            for ty in range(ty0, ty1 + 1):
                can.crop(((tx - tx0) * 256, (ty - ty0) * 256,
                          (tx - tx0) * 256 + 256, (ty - ty0) * 256 + 256)
                         ).save(os.path.join(d, str(tx), f"{ty}.png"), "PNG", optimize=True)
        print("z", z, flush=True)
    print("DONE", name)


if __name__ == "__main__":
    main(sys.argv[1])
