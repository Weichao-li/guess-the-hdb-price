# Guess The HDB Price

Five real HDB resale flats. For each one you see the town, flat type, address, storey, floor area, model and lease left, and you guess what it sold for. Then the real price is revealed, with how far off you were and where that flat sits among every similar sale in the same town over the last year.

**Play:** https://weichao-li.github.io/guess-the-hdb-price/

## Where the data comes from

Every flat is a real registered transaction from HDB's [resale flat prices dataset](https://data.gov.sg/datasets/d_8b84c4ee58e3cfc0ece0d773c8ca6abc/view) on data.gov.sg (about 246,000 sales since 2017).

The data.gov.sg API rate-limits anonymous callers after a few quick requests, which is too tight for a game that needs thousands of flats for comparisons. So:

- `tools/fetch_resales.py` pages through the API politely (backing off on HTTP 429) and writes the last 12 months to `data/resales.json` in a compact column format (about 24,000 sales).
- `.github/workflows/pages.yml` runs that script every Monday, commits the new snapshot and redeploys GitHub Pages in the same run (a bot commit alone would not trigger a deploy). It also deploys on every push to `main`.
- `tools/build_places.py` builds `data/places.json`: a Singapore planning-area map and the postal code, position, year built and height of every HDB block. It joins three more data.gov.sg datasets: [HDB Existing Building](https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view) (footprints and postal codes), [HDB Property Information](https://data.gov.sg/datasets/d_17f5382f26140b1fdae0ba2ef6239d2f/view) (street names, year built, floors) and the [Master Plan 2019 Planning Area Boundary](https://data.gov.sg/datasets/d_4765db0e87b9c86336792efe8a1f7a66/view). The building dataset names streets by code, so each street name is matched to the code whose block numbers overlap it most. 8,068 of the 8,069 addresses in the snapshot are placed.
- The same script also fetches MRT and LRT stations, primary schools, malls and hawker centres from [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL) through the Overpass API, since data.gov.sg has no malls dataset. Stations under construction are skipped. For each block it stores the nearest of each and the number of primary schools within 1 km.
- Facility photos come from [Wikimedia Commons](https://commons.wikimedia.org/): the image on the place's Wikidata item, or else a Commons photo whose title starts with the place's name and is geotagged within 1.5 km of it. Each photo keeps its author and licence, shown in the credit line under the list. Coverage is partial: almost every MRT station has one, about a third of malls, and few schools or hawker centres.
- On load, the page also makes **one live API call** for the 100 newest sales and adds any that aren't in the snapshot yet. If that call is rate limited, the game just uses the snapshot.

## Product thinking

From the Project 2 brief: start with why, not with the API.

- **Why does it need to exist?** Everyone in Singapore has an opinion about what HDB flats "should" cost, and most are wrong in interesting ways. Guessing first, then seeing the real price beside its neighbours, teaches how much town, lease, size and storey matter better than a table of medians does.
- **Who is it for?** People who live in, grew up in, or are shopping for an HDB flat, playing for a minute and sending their score to family or friends.
- **What was considered?** A live-weather higher-or-lower game, a "run for the bus?" helper and a Grab/TADA/Gojek fare comparer. The fare comparer was dropped because none of those apps publishes real fares (Grab's partner API only gives a range). The weather game was built and then shelved in favour of this.
- **Existing solutions?** Property portals and HDB's own resale price tools answer "what is it worth?", but you have to already be looking. Nothing turns the open data into a game you'd play for fun.
- **What we still need to find out:** whether five flats is the right length, and whether players want a shared daily set to compare scores.

## How it plays

- Five flats per game, from five different towns and at least three flat types.
- To play one town, type it in the bar at the top ("pasir ris", "toa", "bukit" all work) and press Play. The town is kept in the URL, so `?town=pasir-ris` links straight to a Pasir Ris game. Clear the box to go back to all of Singapore.
- Guess with the slider (logarithmic, $150k to $2M), the ± buttons ($10k steps), or by typing (`520k`, `1.1m` and `520` all work). Enter locks in.
- Score per flat: 1,000 for an exact guess, falling linearly to 0 at 50% off. Maximum 5,000.
- The reveal plots the flat against every sale of the same type in the same town over the last 12 months, with the median and your guess marked.
- A locator map in the header shows the planning area and the block's spot in Singapore.
- Pills under the town name show when it sold, whether the town is a mature or non-mature estate (HDB's town classification from before its 2024 Standard, Plus and Prime model) and the postal district (from the first two digits of the postal code). The spec table adds the block's year built and height.
- Five pips in the top bar fill in with each result: green for 700+ points, navy for the middle, red for 200 or less.
- The floor plan is a typical layout for the flat type (bedrooms in a row, clustered bathrooms, open living and dining, kitchen with service yard, household shelter by the door), drawn by us and scaled to the flat's real floor area on a 1 m grid. It isn't the unit's actual plan: HDB doesn't publish per-unit plans as open data, and its own plan images are copyrighted.
- "Nearby" lists the closest MRT or LRT station, primary school (and how many are within 1 km), mall and hawker centre, with straight-line distances from the block and a photo where one exists. Tap a photo to see it large, with its credit. "Street View of the block" opens Google's Street View player in the page at the nearest panorama (Google's key-free embed, so it can land on a visitor's photo sphere; an Open in Google Maps link is always there).

## Built with

- Plain HTML, CSS and JavaScript (`index.html`, `styles.css`, `app.js`), no build step, hosted on GitHub Pages.
- Design direction, review and the design detector from [impeccable](https://github.com/pbakaus/impeccable). The look is based on an HDB launch brochure: flat-type colour codes, plans drawn to scale and spec tables. See `PRODUCT.md` and `.impeccable/`.
- Platform patterns from Google Chrome's [modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance): a styled native range slider with `aria-valuetext`, `AbortSignal.timeout` on fetch, the Async Clipboard API with visible and announced feedback, themed browser UI, and motion only under `prefers-reduced-motion: no-preference`.
- Fonts: Familjen Grotesk and Figtree (SIL Open Font License), self-hosted.

## Run locally

```sh
python -m http.server 8000
# open http://localhost:8000
```

Refresh the data:

```sh
python tools/fetch_resales.py
python tools/build_places.py
```

A game, not a valuation.
