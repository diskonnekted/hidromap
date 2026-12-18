"""Ekspor frekuensi genangan S1 TANPA mask HAND (lebih ringan).

Mask HAND<15 diterapkan belakangan di sisi lokal dari DEM, karena focal_min
radius 255 px di GEE membuat task berjalan berjam-jam.
"""
import time

import ee
import gee_fetch as g

FOLDER = "projects/baranews/assets/hidromap"
ASSET = FOLDER + "/s1freq_raw"


def main():
    g.init()
    try:
        ee.data.createAsset({"type": "IMAGE_COLLECTION"}, FOLDER)
    except Exception as e:
        print("folder:", str(e)[:100])

    reg = g.region()
    col = (
        ee.ImageCollection("COPERNICUS/S1_GRD")
        .filterBounds(reg)
        .filterDate("2019-01-01", "2025-12-01")
        .filter(ee.Filter.eq("instrumentMode", "IW"))
        .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VV"))
        .select("VV")
    )
    threshold = col.median().subtract(3)
    freq = col.map(lambda im: im.lt(threshold)).sum().divide(col.size()).multiply(100)
    img = freq.unmask(0).toFloat().rename("s1freq")

    task = ee.batch.Export.image.toAsset(
        image=img, description="s1freq_raw_banjarnegara", assetId=ASSET,
        region=reg, crs="EPSG:4326",
        crsTransform=[g.D, 0, g.LON0, 0, -g.D, g.LAT0],
        dimensions=f"{g.W0}x{g.H0}", maxPixels=1e9,
    )
    task.start()
    print("task:", task.id)
    while True:
        st = task.status()
        print(time.strftime("%H:%M:%S"), st["state"], flush=True)
        if st["state"] in ("COMPLETED", "FAILED", "CANCELLED"):
            if st["state"] != "COMPLETED":
                print(st.get("error_message", str(st))[:500])
            break
        time.sleep(20)
    print("ASSET:", ASSET)


if __name__ == "__main__":
    main()
