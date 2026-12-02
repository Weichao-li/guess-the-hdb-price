"""Snapshot the last 12 months of HDB resale sales into data/resales.json.

Source: data.gov.sg "Resale flat prices based on registration date from Jan-2017 onwards"
(resource d_8b84c4ee58e3cfc0ece0d773c8ca6abc). The public API is rate limited, so this
pages slowly and backs off on HTTP 429. Run weekly by .github/workflows/refresh-data.yml.

Output is columnar to keep the file small: repeated strings become dictionary indexes.
"""
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

RESOURCE = "d_8b84c4ee58e3cfc0ece0d773c8ca6abc"
API = "https://data.gov.sg/api/action/datastore_search"
PAGE = 5000
MONTHS = 12
MIN_ROWS = 10_000   # a normal year has about 25,000 sales; far fewer means the API misbehaved
OUT = Path(__file__).resolve().parent.parent / "data" / "resales.json"


def get(params, tries=8):
    url = API + "?" + urllib.parse.urlencode(params)
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "guess-the-hdb-price-data/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)["result"]
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(10 * (i + 1))
    raise RuntimeError("rate limited too many times")


def month_cutoff(latest):
    y, m = map(int, latest.split("-"))
    m -= MONTHS - 1
    while m <= 0:
        m += 12
        y -= 1
    return f"{y:04d}-{m:02d}"


def main():
    rows, offset, cutoff = [], 0, None
    while True:
        # _id breaks ties within a month so offset paging is stable (no duplicated or skipped rows).
        res = get({"resource_id": RESOURCE, "limit": PAGE, "offset": offset, "sort": "month desc, _id asc"})
        recs = res["records"]
        if not recs:
            break
        if cutoff is None:
            cutoff = month_cutoff(recs[0]["month"])
        keep = [r for r in recs if r["month"] >= cutoff]
        rows += keep
        print(f"offset {offset}: {len(keep)} kept, oldest {recs[-1]['month']}")
        if len(keep) < len(recs):
            break
        offset += PAGE
        time.sleep(4)

    months = {r["month"] for r in rows}
    if len(rows) < MIN_ROWS or len(months) < MONTHS - 2:
        raise SystemExit(f"refusing to write a suspicious snapshot: {len(rows)} rows over {len(months)} months")

    dicts = {k: [] for k in ("month", "town", "flat_type", "street", "storey", "model")}
    index = {k: {} for k in dicts}

    def idx(kind, value):
        if value not in index[kind]:
            index[kind][value] = len(dicts[kind])
            dicts[kind].append(value)
        return index[kind][value]

    out = []
    for r in rows:
        out.append([
            idx("month", r["month"]),
            idx("town", r["town"]),
            idx("flat_type", r["flat_type"]),
            r["block"],
            idx("street", r["street_name"]),
            idx("storey", r["storey_range"]),
            float(r["floor_area_sqm"]),
            idx("model", r["flat_model"]),
            int(r["lease_commence_date"]),
            r["remaining_lease"],
            int(float(r["resale_price"])),
        ])
    OUT.parent.mkdir(exist_ok=True)
    payload = {
        "source": f"data.gov.sg resource {RESOURCE}",
        "fetched": date.today().isoformat(),
        "columns": ["month", "town", "flat_type", "block", "street", "storey", "area", "model", "lease_start", "remaining_lease", "price"],
        "dicts": dicts,
        "rows": out,
    }
    OUT.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT} with {len(out)} sales, {dicts['month'][-1]} to {dicts['month'][0]}, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
