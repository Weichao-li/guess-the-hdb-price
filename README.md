# Which One Lah?

A higher-or-lower game played on **live Singapore data**. Each round puts two places side by side: which is hotter right now, more humid, windier, hazier, or has more free taxis nearby? Pick one and the real readings are revealed. Keep the streak going.

**Play it:** https://weichao-li.github.io/which-one-lah/

The map behind the game is drawn only from the live position of every available taxi in Singapore, so the island's shape (and where the taxis are waiting) is redrawn from the data each time.

## Data sources

All from [data.gov.sg](https://data.gov.sg/) real-time APIs. No account or API key needed, and they allow cross-origin requests, so the whole app is a single static page.

| Round | Feed | Updates |
| --- | --- | --- |
| Hotter / cooler | `v2/real-time/api/air-temperature` | every minute, ~17 stations |
| More humid | `v2/real-time/api/relative-humidity` | every minute, ~17 stations |
| Windier | `v2/real-time/api/wind-speed` | every minute, ~18 stations |
| Hazier air | `v2/real-time/api/pm25` | hourly, 5 regions |
| More free taxis | `v1/transport/taxi-availability` | every 30 s, ~4,000 taxis counted within 1 km of 18 landmarks |

## Product thinking

This started from the Project 2 brief: build a front-end app on external data via APIs. Before writing any code, the questions were:

- **Why does it need to exist?** Weather and transport dashboards for Singapore already exist, and most people glance at them once. A game makes you *guess* first, which is what makes a number stick: you find out that Pulau Ubin is breezier than Orchard, or that the free taxis gather at the airport. Honest answer: partly "because the API was there", and it's a playful way to explore it.
- **Who is it for?** People in Singapore with a spare minute (queueing, on the MRT) and anyone curious about how much the island varies across its 50 km.
- **What was considered?** A "should I run for the bus?" helper (bus arrivals + rain). It's useful, but it has been built many times (busrouter, arrival apps). A taxi heatmap and a causeway monitor were also past examples. A game on the same feeds felt fresher.
- **Existing solutions?** Higher-or-lower games exist on static data (search volumes, populations). We didn't find one on *live* city sensor data, where the right answer can change between rounds.
- **What do we still need to find out?** Whether near-tie rounds feel unfair, and whether some metrics are too predictable (the North is often hazier, taxis are always at Changi). The game varies metrics each round and makes pairs closer as your streak grows.

## How it works

- `index.html` is the whole app: HTML, CSS and plain JavaScript, with no build step.
- On load it fetches all five feeds in parallel. If one fails, its rounds are skipped. If all fail, the page shows a retry state.
- Pairs are chosen from readings that differ. Early rounds pick wide gaps; as the streak grows, the pool slides toward the closest calls.
- Data refreshes between rounds once it's more than 5 minutes old.
- Best streak is kept in `localStorage`.

## Run locally

```sh
python -m http.server 8000
# open http://localhost:8000
```

## Deploy

Hosted on GitHub Pages from the `main` branch root.
