# Product

<!-- impeccable:product-schema 1 -->

> Inferred from the course brief (Agentic Engineering deck, slides 43-47) and the user's instructions; the user asked for full autonomy and no questions, so no interview round was run. Items marked (inferred) are not user-confirmed.

## Platform

web

## Stack

delegated: plain static HTML/CSS/JS in one `index.html`, no build step, because the deploy target is GitHub Pages and the brief is a first deployed site.

## Users

People in Singapore with a spare minute (in a queue, on the MRT, at a desk) who like a quick guessing game, and classmates of the course reviewing the project. (inferred)

## Product Purpose

"Which One Lah?" is a higher-or-lower game played on live Singapore sensor data: two places, one live reading each (air temperature, humidity, wind, PM2.5, free taxis within 1 km), pick the higher. Success is a player who plays several rounds and comes away knowing something true about how much the island varies right now. It also fulfils Project 2: a front-end app on external APIs, on GitHub, published with GitHub Pages.

## Positioning

The answers are live: the same pair can flip between rounds, and every number is a government sensor reading from minutes ago. Static higher-or-lower games cannot claim that.

## Operating Context

Played on phones first and on laptops; one-handed taps or A/B and arrow keys. Sessions are short (a streak of a few rounds). Data comes from data.gov.sg real-time APIs with no key; feeds can be slow, partial, or down.

## Capabilities and Constraints

- Five feeds: v2 air-temperature, relative-humidity, wind-speed, pm25; v1 taxi-availability (about 4,000 points).
- Single static page; no backend, no accounts. Best streak stored in localStorage.
- Must degrade per feed: a missing feed removes its rounds, not the game.
- Singlish flavour in copy ("lah", "shiok") is part of the voice. (inferred)

## Evidence on Hand

Only live API data. No testimonials, user counts or press exist; none may be invented.

## Product Principles

1. The data is the game: every claim on screen is a live reading with its unit.
2. Fair calls: no rounds decided by sensor noise.
3. One tap to play, one tap to go again.
4. Local, playful voice; never at the expense of the true number.

## Accessibility & Inclusion

WCAG AA contrast, full keyboard play, reduced-motion respected, readable at 360px.
