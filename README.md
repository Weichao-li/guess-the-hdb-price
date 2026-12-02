# Guess The HDB Price

Five real HDB resale flats. For each one you see the town, flat type, address, storey, floor area, model and lease left, and you guess what it sold for. Then the real price is revealed, with how far off you were and where that flat sits among every similar sale in the same town over the last year.

**Play:** https://weichao-li.github.io/guess-the-hdb-price/

## Where the data comes from

Every flat is a real registered transaction from HDB's [resale flat prices dataset](https://data.gov.sg/datasets/d_8b84c4ee58e3cfc0ece0d773c8ca6abc/view) on data.gov.sg (about 246,000 sales since 2017).

The data.gov.sg API rate-limits anonymous callers after a few quick requests, which is too tight for a game that needs thousands of flats for comparisons. So:

- `tools/fetch_resales.py` pages through the API politely (backing off on HTTP 429) and writes the last 12 months to `data/resales.json` in a compact column format (about 24,000 sales).
- `.github/workflows/pages.yml` runs that script every Monday, commits the new snapshot and redeploys GitHub Pages in the same run (a bot commit alone would not trigger a deploy). It also deploys on every push to `main`.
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
- Guess with the slider (logarithmic, $150k to $2M), the ± buttons ($10k steps), or by typing (`520k`, `1.1m` and `520` all work). Enter locks in.
- Score per flat: 1,000 for an exact guess, falling linearly to 0 at 50% off. Maximum 5,000.
- The reveal plots the flat against every sale of the same type in the same town over the last 12 months, with the median and your guess marked.
- The floor plan square is drawn to scale on a 1 m grid next to a typical 93 m² 4-room flat.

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

Refresh the data snapshot:

```sh
python tools/fetch_resales.py
```

A game, not a valuation.
