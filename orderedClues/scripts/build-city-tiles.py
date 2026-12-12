#!/usr/bin/env python3
"""
Downloads the whole of Bengaluru as label-free ink-map tiles into public/city/.

  python3 scripts/build-city-tiles.py                      # the whole city, three zoom levels
  python3 scripts/build-city-tiles.py --bbox 12.97,77.67,13.01,77.72   # only one area (S,W,N,E), repeatable
  python3 scripts/build-city-tiles.py --inspect 14/11726/7488          # see what a tile contains

Source: OpenFreeMap vector tiles (OpenStreetMap data, free, no key). Each tile is decoded here and
rewritten as compact JSON holding geometry only: no names, no tags, so the map can never show a
label. Output:

  public/city/index.json            which tiles exist
  public/city/{z}/{x}/{y}.json      roads (3 classes), buildings, green areas, water

Tile levels (the app picks one by zoom): 10 = whole city, major roads and water; 12 = districts,
all main and minor roads; 14 = streets, paths, buildings, gardens. Level 14 is the big one, around
300 tiles for the whole city (tens of MB in total). The app loads only the tiles on screen, so a
player downloads a few hundred KB at a time. The script resumes where it stopped (existing tiles
are skipped; use --force to redo them), so it is safe to run again after a network hiccup.

The city box matches CITY_BOUNDS in src/lib/mapConfig.ts. Coordinates are stored as 1e-5 degree
integers, delta-encoded: [lat0, lng0, dLat1, dLng1, ...].
Map data (c) OpenStreetMap contributors, via OpenFreeMap.
"""
import argparse
import gzip
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

CITY = (12.80, 77.44, 13.18, 77.80)  # south, west, north, east
ZOOMS = (10, 12, 14)
OUT = "public/city"
TILEJSON = "https://tiles.openfreemap.org/planet"
UA = "horcrux-hunt-map-builder/1.0 (private event app)"

# OpenMapTiles `transportation.class` -> 0 major, 1 minor, 2 paths and service lanes
ROAD_CLASS = {
    "motorway": 0, "trunk": 0, "primary": 0, "secondary": 0,
    "tertiary": 1, "minor": 1,
    "service": 2, "track": 2, "path": 2, "pedestrian": 2, "busway": 2, "raceway": 2,
}
# which road classes each tile level keeps
ROAD_KEEP = {10: {0}, 12: {0, 1}, 14: {0, 1, 2}}
GREEN_LANDUSE = {"park", "garden", "pitch", "playground", "stadium", "recreation_ground", "zoo", "theme_park", "cemetery"}
GREEN_LANDCOVER = {"grass", "wood", "wetland"}


# ---------------------------------------------------------------- protobuf and vector tiles
def varint(buf, i):
    shift = result = 0
    while True:
        b = buf[i]
        i += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, i
        shift += 7


def fields(buf):
    """Yields (field number, wire type, value): an int, or bytes for length-delimited fields."""
    i = 0
    while i < len(buf):
        key, i = varint(buf, i)
        num, wire = key >> 3, key & 7
        if wire == 0:
            v, i = varint(buf, i)
        elif wire == 2:
            n, i = varint(buf, i)
            v, i = buf[i:i + n], i + n
        elif wire == 1:
            v, i = buf[i:i + 8], i + 8
        elif wire == 5:
            v, i = buf[i:i + 4], i + 4
        else:
            raise ValueError(f"unsupported wire type {wire}")
        yield num, wire, v


def packed(buf):
    out, i = [], 0
    while i < len(buf):
        v, i = varint(buf, i)
        out.append(v)
    return out


def unzig(n):
    return (n >> 1) ^ -(n & 1)


def geometry(cmds):
    """Vector tile commands -> a list of point lists (lines, or rings with the first point repeated)."""
    out, cur, x, y, i = [], [], 0, 0, 0
    while i < len(cmds):
        c = cmds[i]
        i += 1
        cmd, n = c & 7, c >> 3
        if cmd in (1, 2):
            for _ in range(n):
                x += unzig(cmds[i])
                y += unzig(cmds[i + 1])
                i += 2
                if cmd == 1:
                    if cur:
                        out.append(cur)
                    cur = [(x, y)]
                else:
                    cur.append((x, y))
        elif cmd == 7 and cur:
            cur.append(cur[0])
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return out


def decode_tile(data):
    """-> {layer name: [(geometry type, {tag: string value}, geometry, extent)]}"""
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    layers = {}
    for num, _, raw in fields(data):
        if num != 3:
            continue
        name, keys, values, feats, extent = "", [], [], [], 4096
        for n, _, v in fields(raw):
            if n == 1:
                name = v.decode()
            elif n == 2:
                feats.append(v)
            elif n == 3:
                keys.append(v.decode())
            elif n == 4:
                s = None
                for vn, _, vv in fields(v):
                    if vn == 1:
                        s = vv.decode()
                values.append(s)
            elif n == 5:
                extent = v
        out = []
        for f in feats:
            gtype, tags, geom = 0, [], []
            for n, _, v in fields(f):
                if n == 2:
                    tags = packed(v)
                elif n == 3:
                    gtype = v
                elif n == 4:
                    geom = packed(v)
            props = {keys[tags[j]]: values[tags[j + 1]] for j in range(0, len(tags) - 1, 2)}
            out.append((gtype, props, geometry(geom), extent))
        layers[name] = out
    return layers


# ---------------------------------------------------------------- conversion
def to_latlng(z, tx, ty, extent, pt):
    n = 2 ** z
    lng = (tx + pt[0] / extent) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + pt[1] / extent) / n))))
    return lat, lng


def encode(z, tx, ty, extent, pts):
    q, last = [], None
    for p in pts:
        lat, lng = to_latlng(z, tx, ty, extent, p)
        c = (round(lat * 1e5), round(lng * 1e5))
        if c != last:
            q.append(c)
            last = c
    if len(q) < 2:
        return None
    out = [q[0][0], q[0][1]]
    for a, b in zip(q, q[1:]):
        out += [b[0] - a[0], b[1] - a[1]]
    return out


def signed_area(ring):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:])) / 2


def outer_rings(rings):
    """Keeps the rings wound like the first one (outer shells), dropping holes."""
    if not rings:
        return []
    sign = signed_area(rings[0]) > 0
    return [r for r in rings if (signed_area(r) > 0) == sign and len(r) >= 4]


def convert(z, tx, ty, layers):
    roads, buildings, green, water = [], [], [], []
    keep = ROAD_KEEP[z]
    for gtype, props, geom, ext in layers.get("transportation", []):
        cls = ROAD_CLASS.get(props.get("class"))
        if gtype != 2 or cls is None or cls not in keep:
            continue
        for line in geom:
            enc = encode(z, tx, ty, ext, line)
            if enc:
                roads.append([cls, enc])
    if z == 14:
        for gtype, _, geom, ext in layers.get("building", []):
            if gtype != 3:
                continue
            for ring in outer_rings(geom):
                enc = encode(z, tx, ty, ext, ring)
                if enc and len(enc) >= 8:
                    buildings.append(enc)

    def areas(layer_names, test, into):
        for name in layer_names:
            for gtype, props, geom, ext in layers.get(name, []):
                if gtype != 3 or not test(name, props):
                    continue
                rings = [e for e in (encode(z, tx, ty, ext, r) for r in geom if len(r) >= 4) if e and len(e) >= 8]
                if rings:
                    into.append(rings)

    areas(["landuse", "landcover", "park"],
          lambda n, p: n == "park" or (n == "landuse" and p.get("class") in GREEN_LANDUSE)
          or (n == "landcover" and p.get("class") in GREEN_LANDCOVER),
          green)
    areas(["water"], lambda n, p: p.get("class") not in ("ocean",), water)
    return {"roads": roads, "buildings": buildings, "green": green, "water": water}


# ---------------------------------------------------------------- download
def tile_xy(z, lat, lng):
    n = 2 ** z
    x = int((lng + 180) / 360 * n)
    s = math.sin(math.radians(lat))
    y = int((0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n)
    return x, y


def tile_url_template():
    req = urllib.request.Request(TILEJSON, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)["tiles"][0]


def fetch(url, tries=5):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            err = e
        except Exception as e:  # network hiccup
            err = e
        time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"{url}: {err}")


def write_index():
    tiles = []
    for z in ZOOMS:
        zdir = os.path.join(OUT, str(z))
        if not os.path.isdir(zdir):
            continue
        for x in os.listdir(zdir):
            for f in os.listdir(os.path.join(zdir, x)):
                if f.endswith(".json"):
                    tiles.append(f"{z}/{x}/{f[:-5]}")
    tiles.sort()
    with open(os.path.join(OUT, "index.json"), "w") as fh:
        json.dump({"tiles": tiles}, fh, separators=(",", ":"))
    return len(tiles)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bbox", action="append", help="S,W,N,E, repeatable (default: the whole city)")
    ap.add_argument("--force", action="store_true", help="download tiles that already exist too")
    ap.add_argument("--inspect", metavar="Z/X/Y", help="print what a source tile contains and exit")
    a = ap.parse_args()

    template = tile_url_template()
    if a.inspect:
        z, x, y = (int(v) for v in a.inspect.split("/"))
        layers = decode_tile(fetch(template.format(z=z, x=x, y=y)))
        for name, feats in layers.items():
            classes = {}
            for _, props, _, _ in feats:
                c = props.get("class") or "-"
                classes[c] = classes.get(c, 0) + 1
            print(f"{name}: {len(feats)} features", dict(sorted(classes.items(), key=lambda kv: -kv[1])[:12]))
        return

    boxes = [tuple(float(v) for v in b.split(",")) for b in a.bbox] if a.bbox else [CITY]
    jobs = set()
    for s, w, n, e in boxes:
        for z in ZOOMS:
            x0, y0 = tile_xy(z, n, w)
            x1, y1 = tile_xy(z, s, e)
            jobs |= {(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}
    jobs = sorted(jobs)
    todo = [j for j in jobs if a.force or not os.path.exists(os.path.join(OUT, *map(str, j[:2]), f"{j[2]}.json"))]
    print(f"{len(jobs)} tiles in the area, {len(todo)} to download", flush=True)

    def work(job):
        z, x, y = job
        data = fetch(template.format(z=z, x=x, y=y))
        if not data:
            return job, 0
        tile = convert(z, x, y, decode_tile(data))
        if not any(tile.values()):
            return job, 0
        os.makedirs(os.path.join(OUT, str(z), str(x)), exist_ok=True)
        path = os.path.join(OUT, str(z), str(x), f"{y}.json")
        with open(path, "w") as fh:
            json.dump(tile, fh, separators=(",", ":"))
        return job, os.path.getsize(path)

    done = total = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        for job, size in pool.map(work, todo):
            done += 1
            total += size
            if done % 10 == 0 or done == len(todo):
                print(f"  {done}/{len(todo)} tiles, {total / 1e6:.1f} MB written", flush=True)
    os.makedirs(OUT, exist_ok=True)
    print(f"index.json lists {write_index()} tiles")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(1)
