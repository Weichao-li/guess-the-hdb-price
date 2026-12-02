---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Surface: index.html (Guess The HDB Price)

Mode: Experience. Audience: people in Singapore with opinions about flat prices; classmates. Task: guess a real resale price, see the truth in context, five flats a game. Constraints: static page, same-origin snapshot plus one live data.gov.sg call, phone first.

Unattended run: the user asked for no questions, so the decision page was not served and the assigned direction was built.

## Direction contract

THESIS: each round is a unit sheet from an HDB launch brochure: the flat drawn to scale, its facts in a spec table, and the price row left blank for you to fill in. Refuses the category default of a property-portal listing card with a photo carousel.
OWN-WORLD: glossy white brochure paper, navy ink, and the brochure's flat-type colour code carried as large flat fields (3-room teal, 4-room blue, 5-room violet, executive coral, 2-room sage, multi-generation gold); a to-scale floor-plan square on a 1 m grid; ruled spec tables; price figures in a heavy grotesk with tabular numerals.
STORY: the player reads the sheet, drags or types a guess, locks it in, sees the real price, their error and points, and the flat's place among same-town same-type sales; after five, a summary they can copy and send.
FIRST VIEWPORT: top bar with wordmark, flat counter and score; a full-width flat-type colour band carrying town and flat type in large type; beneath it the plan square (left) and spec table (right); the guess bar (price readout, slider, steppers, Lock in) directly under them and inside the first screen on a phone.
FORM: candidate 5 of 7 (HDB launch brochure); seed:ba52442b1500bcab
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
