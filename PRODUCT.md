# Product

<!-- impeccable:product-schema 1 -->

> The user chose this idea from a shortlist and named it "Guess The HDB Price". Other facts are inferred from the course brief (Agentic Engineering deck, slides 43-47) because the user asked for full autonomy; items marked (inferred) are not user-confirmed.

## Platform

web

## Stack

delegated: static HTML/CSS/JS with no build step, hosted on GitHub Pages. The user explicitly declined the astryx design system; impeccable and modern-web-guidance guide the build. A weekly GitHub Action refreshes the data snapshot.

## Users

People in Singapore, most of whom live in, grew up in, or are shopping for an HDB flat, and who have strong opinions about what flats "should" cost. Course classmates reviewing Project 2. (inferred)

## Product Purpose

Guess The HDB Price is a guessing game built on real HDB resale transactions. Each round shows one flat that actually sold: town, flat type, block and street, storey range, floor area, model, lease left, month sold. The player guesses the price, then sees the real price, how close they were, and where that flat sits among similar recent sales in the same town. A game is five flats. Success: players learn how much town, lease, size and storey move prices, and want to play again or share their score.

## Positioning

Every flat is a real registered sale from the government's resale dataset, and the reveal puts it in context against its actual neighbours. No made-up listings, no agent estimates.

## Operating Context

Phone first, played in a minute or two, often sent to friends or family in a chat. Data: data.gov.sg datastore API, which rate-limits unauthenticated clients after a few quick requests. The page loads a same-origin snapshot of the last 12 months (refreshed weekly by a GitHub Action from that API) and makes one live API call for the newest sales, falling back silently to the snapshot.

## Capabilities and Constraints

- Real fields only: month, town, flat_type, block, street_name, storey_range, floor_area_sqm, flat_model, lease_commence_date, remaining_lease, resale_price.
- Scoring is by percentage error; close guesses score high, wild ones near zero.
- Comparable sales: same town and flat type within the snapshot window.
- No accounts, no backend. Best score in localStorage.
- Must not present the game as valuation advice.

## Evidence on Hand

Only the dataset itself (about 246k sales since 2017; about 25k in the last 12 months). No testimonials, users, or press exist; none may be invented.

## Product Principles

1. Every number is a real sale, labelled with its month.
2. The reveal teaches: show why, not just how wrong.
3. One thumb, one minute: guessing must be fast and precise on a phone.
4. Local and playful in voice, exact in figures.

## Accessibility & Inclusion

WCAG AA contrast, full keyboard play, reduced motion respected, readable at 360px, prices formatted for en-SG.
