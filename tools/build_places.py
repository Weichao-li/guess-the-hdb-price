"""Build data/places.json: a Singapore planning-area map, where every HDB block is, and what's near it.

Block and map data are open data from data.gov.sg (Singapore Open Data Licence):
  - Master Plan 2019 Planning Area Boundary (No Sea)  d_4765db0e87b9c86336792efe8a1f7a66
  - HDB Existing Building (footprint + postal code)   d_16b157c52ed637edd6ba1232e026258d
  - HDB Property Information (street names, year built) d_17f5382f26140b1fdae0ba2ef6239d2f

HDB Existing Building names streets by an internal code, not by name, so each street name in
Property Information is matched to the street code whose block numbers overlap it most.

Nearby facilities (MRT and LRT stations, primary schools, malls, hawker centres) come from
OpenStreetMap (ODbL, (c) OpenStreetMap contributors) through the Overpass API, because data.gov.sg
has no malls dataset. Stations still under construction or only proposed are left out. Distances
are straight-line distances from the block's footprint centre, not walking routes.

For each block "BLK|STREET" the output holds: postal code, map x, map y, planning area index,
year completed, highest floor, then for MRT/LRT, mall, hawker centre and primary school the index
of the nearest one (into "facilities") and its distance in metres, then the number of primary
schools within 1 km. The game derives the postal district from the postal code.

Run: python tools/build_places.py   (re-run by .github/workflows/pages.yml every week)
"""
import csv
import io
import json
import math
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date
from pathlib import Path

AREAS = "d_4765db0e87b9c86336792efe8a1f7a66"
BUILDINGS = "d_16b157c52ed637edd6ba1232e026258d"
PROPERTY = "d_17f5382f26140b1fdae0ba2ef6239d2f"
OUT = Path(__file__).resolve().parent.parent / "data" / "places.json"
OVERPASS = "https://overpass-api.de/api/interpreter"
OSM_QUERY = """[out:json][timeout:120][bbox:1.15,103.59,1.48,104.1];
(
  nwr["railway"="station"]["station"~"subway|light_rail"];
  nwr["amenity"="school"]["name"~"Primary School",i];
  nwr["shop"="mall"]["name"];
  nwr["amenity"~"food_court|marketplace"]["name"~"Food Centre|Hawker",i];
);
out center tags;"""

W = 400                      # map width in SVG units
LON0, LON1 = 103.60, 104.09  # crop: mainland plus Pulau Ubin and Tekong
LAT0, LAT1 = 1.20, 1.475
K = W / ((LON1 - LON0) * math.cos(math.radians(1.35)))
H = round((LAT1 - LAT0) * K)


def download(dataset, tries=6):
    meta = f"https://api-open.data.gov.sg/v1/public/api/datasets/{dataset}/poll-download"
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(meta, headers={"User-Agent": "guess-the-hdb-price-data/1.0"}), timeout=60) as r:
                url = json.load(r)["data"]["url"]
            with urllib.request.urlopen(url, timeout=180) as r:
                return r.read()
        except Exception as e:  # rate limits and transient S3 errors
            print(f"{dataset}: {e}, retrying")
            time.sleep(10 * (i + 1))
    raise RuntimeError(f"could not download {dataset}")


def overpass(tries=5):
    data = urllib.parse.urlencode({"data": OSM_QUERY}).encode()
    for i in range(tries):
        try:
            req = urllib.request.Request(OVERPASS, data=data, headers={"User-Agent": "guess-the-hdb-price-data/1.0"})
            with urllib.request.urlopen(req, timeout=180) as r:
                out = json.load(r)
            if out.get("elements"):
                return out["elements"]
            print("overpass:", out.get("remark"), "retrying")
        except Exception as e:
            print(f"overpass: {e}, retrying")
        time.sleep(30 * (i + 1))
    raise RuntimeError("could not reach the Overpass API")


def facility_kind(t):
    if t.get("railway") == "station":
        # Open stations carry an operator or network; skip ones under construction or only planned.
        if any(k == "construction" or k.startswith(("proposed", "planned", "construction")) for k in t):
            return None
        if not (t.get("operator") or t.get("network")):
            return None
        return "mrt"
    if t.get("amenity") == "school":
        return "school"
    if t.get("shop") == "mall":
        return "mall"
    return "hawker"


def proj(lon, lat):
    return ((lon - LON0) * math.cos(math.radians(1.35)) * K, (LAT1 - lat) * K)


def rings(geom):
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    return [[proj(*pt[:2]) for pt in ring] for poly in polys for ring in poly]


def simplify(pts, tol):
    """Douglas-Peucker on a closed ring."""
    if len(pts) < 4:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = pts[a], pts[b]
        dx, dy = bx - ax, by - ay
        n = math.hypot(dx, dy) or 1e-9
        best, at = 0, None
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / n if (dx or dy) else math.hypot(px - ax, py - ay)
            if d > best:
                best, at = d, i
        if at is not None and best > tol:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(pts, keep) if k]


def ring_area(pts):
    return abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]))) / 2


def inside(x, y, ring):
    hit = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            hit = not hit
    return hit


def main():
    areas_geo = json.loads(download(AREAS))
    buildings = json.loads(download(BUILDINGS))
    prop = list(csv.DictReader(io.StringIO(download(PROPERTY).decode("utf-8-sig"))))
    osm = overpass()

    # --- map ---------------------------------------------------------------
    areas, full = [], []
    for f in sorted(areas_geo["features"], key=lambda f: f["properties"]["PLN_AREA_N"]):
        p = f["properties"]
        rs = rings(f["geometry"])
        full.append(rs)
        paths = []
        for r in rs:
            s = simplify(r, 0.45)
            if len(s) >= 4 and ring_area(s) >= 1.5:
                paths.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in s[:-1]) + "Z")
        areas.append({"n": p["PLN_AREA_N"].title(), "r": p["REGION_N"].title().replace(" Region", ""), "d": "".join(paths)})

    def area_of(x, y):
        for i, rs in enumerate(full):
            if sum(inside(x, y, r) for r in rs) % 2:
                return i
        return -1

    # --- facilities: OSM points inside Singapore (the bounding box also takes in Johor and Batam) ---
    names = {k: [] for k in ("mrt", "mall", "hawker", "school")}
    points = {k: [] for k in names}
    seen = set()
    for e in osm:
        t = e.get("tags", {})
        kind = facility_kind(t)
        lat, lon = (e["lat"], e["lon"]) if "lat" in e else (e.get("center", {}).get("lat"), e.get("center", {}).get("lon"))
        name = (t.get("name:en") or t.get("name") or "").strip()
        if not kind or lat is None or not name:
            continue
        x, y = proj(lon, lat)
        if area_of(x, y) < 0:
            continue
        if kind == "mrt":
            name += " LRT" if t.get("station") == "light_rail" else " MRT"
        if (kind, name, round(x), round(y)) in seen:     # a station is often both a node and a building
            continue
        seen.add((kind, name, round(x), round(y)))
        if name not in names[kind]:
            names[kind].append(name)
        points[kind].append((names[kind].index(name), x, y))
    counts = {k: len(v) for k, v in names.items()}
    if counts["mrt"] < 120 or counts["school"] < 100 or counts["mall"] < 80 or counts["hawker"] < 50:
        raise SystemExit(f"refusing to write: too few facilities from OpenStreetMap {counts}")
    m_per_unit = 111_320 / K

    def nearby(x, y):
        out = []
        for kind in ("mrt", "mall", "hawker", "school"):
            best = min(points[kind], key=lambda p: (p[1] - x) ** 2 + (p[2] - y) ** 2)
            out += [best[0], round(math.hypot(best[1] - x, best[2] - y) * m_per_unit / 10) * 10]
        within = {i for i, px, py in points["school"] if math.hypot(px - x, py - y) * m_per_unit <= 1000}
        return out + [len(within)]

    # --- blocks: street code -> {block: (postal, x, y)} -------------------------
    by_code = defaultdict(dict)
    for f in buildings["features"]:
        p = f["properties"]
        if not p.get("POSTAL_COD") or not p.get("ST_COD") or not (f.get("geometry") or {}).get("coordinates"):
            continue
        ring = rings(f["geometry"])[0]
        cx = sum(x for x, _ in ring) / len(ring)
        cy = sum(y for _, y in ring) / len(ring)
        by_code[p["ST_COD"]][p["BLK_NO"].strip().upper()] = (p["POSTAL_COD"], cx, cy)

    by_street = defaultdict(dict)
    for r in prop:
        by_street[r["street"].strip().upper()][r["blk_no"].strip().upper()] = r

    # Match each street name to the street code whose set of block numbers is most alike
    # (Jaccard overlap). Street codes start with the street's first two letters (SImei St ->
    # SIS07L), which breaks ties between codes with identical block sets. A tie that survives
    # stays unmatched rather than guessing; the game then falls back to the town.
    codes_by_block = defaultdict(set)
    for code, blks in by_code.items():
        for b in blks:
            codes_by_block[b].add(code)
    street_code, unmatched = {}, []
    for street, blks in by_street.items():
        cands = {c for b in blks for c in codes_by_block[b]}
        first = street.replace("'", "")[:2]

        def score(c):
            shared = len(blks.keys() & by_code[c].keys())
            return (round(shared / len(blks.keys() | by_code[c].keys()), 6), c[:2] == first)

        ranked = sorted(((score(c), c) for c in cands), reverse=True)
        if ranked and (len(ranked) == 1 or ranked[0][0] > ranked[1][0]):
            street_code[street] = ranked[0][1]
        else:
            unmatched.append(street)

    addr = {}
    for street, blks in by_street.items():
        code = street_code.get(street)
        for b, r in blks.items():
            hit = by_code[code].get(b) if code else None
            if not hit or r["residential"] != "Y":   # every block helps the matching; only homes are kept
                continue
            postal, x, y = hit
            addr[f"{b}|{street}"] = [postal, round(x, 1), round(y, 1), area_of(x, y),
                                     int(r["year_completed"] or 0), int(r["max_floor_lvl"] or 0)] + nearby(x, y)

    if len(addr) < 8000:
        raise SystemExit(f"refusing to write a suspicious places file: {len(addr)} blocks located")

    payload = {
        "source": f"data.gov.sg datasets {AREAS}, {BUILDINGS}, {PROPERTY}",
        "fetched": date.today().isoformat(),
        "map": {"w": W, "h": H, "areas": areas},
        "columns": ["postal", "x", "y", "area", "year_completed", "max_floor", "mrt", "mrt_m", "mall", "mall_m",
                    "hawker", "hawker_m", "school", "school_m", "schools_1km"],
        "facilities": names,
        "facilities_source": "OpenStreetMap contributors (ODbL), via the Overpass API",
        "addr": addr,
    }
    OUT.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT}: {len(areas)} areas, {len(addr)} blocks located, "
          f"{len(unmatched)} ambiguous street names skipped, facilities {counts}, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
