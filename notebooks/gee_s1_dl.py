"""Unduh s1freq_raw dari EE asset per petak, lalu simpan .npy."""
import numpy as np
import ee
import gee_fetch as g

ASSET = "projects/baranews/assets/hidromap/s1freq_raw"


def main():
    g.init()
    img = ee.Image(ASSET)
    print("band", img.bandNames().getInfo())
    a = g.grab(img, "s1freq")
    np.save(f"{g.OUT}/s1freq_raw.npy", a)
    v = a[np.isfinite(a)]
    print("shape", a.shape, "min", float(v.min()), "max", float(v.max()),
          "mean", round(float(v.mean()), 3), "nan", int(np.isnan(a).sum()))


if __name__ == "__main__":
    main()
