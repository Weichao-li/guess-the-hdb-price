// Guess The HDB Price: five real resale flats, guess each price.
"use strict";
{
const DATASET = "d_8b84c4ee58e3cfc0ece0d773c8ca6abc";
const LIVE_URL = `https://data.gov.sg/api/action/datastore_search?resource_id=${DATASET}&limit=100&sort=month%20desc`;
const ROUNDS = 5;
const MIN = 150_000, MAX = 2_000_000, STEP = 10_000;
const TYPE_COLOURS = {
  "1 ROOM": "#5b6472", "2 ROOM": "#4f7f3a", "3 ROOM": "#11796f", "4 ROOM": "#2d5b9a",
  "5 ROOM": "#6a4c9c", "EXECUTIVE": "#c2410c", "MULTI-GENERATION": "#8a6d00"
};
const money = new Intl.NumberFormat("en-SG", {style: "currency", currency: "SGD", currencyDisplay: "narrowSymbol", maximumFractionDigits: 0});
const compact = new Intl.NumberFormat("en-SG", {style: "currency", currency: "SGD", currencyDisplay: "narrowSymbol", notation: "compact", maximumFractionDigits: 2});
const monthFmt = new Intl.DateTimeFormat("en-SG", {month: "long", year: "numeric"});
const $ = id => document.getElementById(id);

let flats = [], newestMonth = "", game = null, places = null;

// Postal district from the first two digits of the postal code (URA's sector table), with its usual areas.
const DISTRICTS = [
  ["01 02 03 04 05 06", "Raffles Place, Cecil, Marina"], ["07 08", "Anson, Tanjong Pagar"], ["14 15 16", "Queenstown, Tiong Bahru"],
  ["09 10", "Telok Blangah, HarbourFront"], ["11 12 13", "Pasir Panjang, Clementi"], ["17", "High Street, Beach Road"],
  ["18 19", "Middle Road, Golden Mile"], ["20 21", "Little India, Farrer Park"], ["22 23", "Orchard, River Valley"],
  ["24 25 26 27", "Bukit Timah, Holland, Tanglin"], ["28 29 30", "Novena, Thomson"], ["31 32 33", "Balestier, Toa Payoh"],
  ["34 35 36 37", "MacPherson, Braddell"], ["38 39 40 41", "Geylang, Eunos"], ["42 43 44 45", "Katong, Joo Chiat, Marine Parade"],
  ["46 47 48", "Bedok, Upper East Coast"], ["49 50 81", "Loyang, Changi"], ["51 52", "Tampines, Pasir Ris"],
  ["53 54 55 82", "Serangoon, Hougang, Punggol, Sengkang"], ["56 57", "Bishan, Ang Mo Kio"], ["58 59", "Upper Bukit Timah, Ulu Pandan"],
  ["60 61 62 63 64", "Jurong, Boon Lay"], ["65 66 67 68", "Bukit Batok, Bukit Panjang, Choa Chu Kang"], ["69 70 71", "Lim Chu Kang, Tengah"],
  ["72 73", "Woodlands, Kranji"], ["77 78", "Upper Thomson, Springleaf"], ["75 76", "Yishun, Sembawang"], ["79 80", "Seletar"]
];
const SECTOR = {};
DISTRICTS.forEach(([sectors], i) => sectors.split(" ").forEach(s => SECTOR[s] = i + 1));
// HDB's mature estates: older towns with established amenities. Every other town is non-mature.
const MATURE = new Set(["ANG MO KIO", "BEDOK", "BISHAN", "BUKIT MERAH", "BUKIT TIMAH", "CENTRAL AREA", "CLEMENTI", "GEYLANG",
  "KALLANG/WHAMPOA", "MARINE PARADE", "PASIR RIS", "QUEENSTOWN", "SERANGOON", "TAMPINES", "TOA PAYOH"]);

/* ---------- data ---------- */
function title(s){ return s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_, p, c) => p + c.toUpperCase()); }
const typeLabel = t => t.replace(/^(\d) ROOM$/, "$1-room").replace("EXECUTIVE", "Executive").replace("MULTI-GENERATION", "Multi-generation");
function monthName(ym){ const [y, m] = ym.split("-").map(Number); return monthFmt.format(new Date(y, m - 1, 1)); }
function storeyText(r){ const [a, b] = r.split(" TO ").map(Number); return `Floors ${a} to ${b}`; }
function leaveText(remaining, start){ return `${remaining.replace(/\b0(\d)/g, "$1")} left (started ${start})`; }

function fromSnapshot(snap){
  const d = snap.dicts;
  return snap.rows.map(r => ({
    month: d.month[r[0]], town: d.town[r[1]], type: d.flat_type[r[2]], block: r[3], street: d.street[r[4]],
    storey: d.storey[r[5]], area: r[6], model: d.model[r[7]], leaseStart: r[8], remaining: r[9], price: r[10]
  }));
}
function fromApi(rec){
  return {month: rec.month, town: rec.town, type: rec.flat_type, block: rec.block, street: rec.street_name,
    storey: rec.storey_range, area: Number(rec.floor_area_sqm), model: rec.flat_model,
    leaseStart: Number(rec.lease_commence_date), remaining: rec.remaining_lease, price: Math.round(Number(rec.resale_price)), live: true};
}
const valid = f => f.town && TYPE_COLOURS[f.type] && f.area > 0 && f.price >= 50_000 && /^\d{4}-\d{2}$/.test(f.month) && / TO /.test(f.storey);
const key = f => [f.month, f.block, f.street, f.storey, f.area, f.price].join("|");

async function loadData(){
  const r = await fetch("data/resales.json");
  if (!r.ok) throw new Error("snapshot " + r.status);
  const snap = await r.json();
  flats = fromSnapshot(snap).filter(valid);
  newestMonth = flats.reduce((m, f) => f.month > m ? f.month : m, "");
  const oldest = flats.reduce((m, f) => f.month < m ? f.month : m, newestMonth);
  const refreshed = new Date(snap.fetched + "T00:00:00");
  snapNote = `This game uses ${flats.length.toLocaleString("en-SG")} sales from ${monthName(oldest)} to ${monthName(newestMonth)}` +
    (isNaN(refreshed) ? "" : `, refreshed ${refreshed.toLocaleDateString("en-SG", {day: "numeric", month: "long", year: "numeric"})}`);
  $("dataNote").textContent = snapNote + ".";
  if (flats.length < ROUNDS * 4) throw new Error("snapshot too small");
}

// One live call for anything registered since the snapshot, in the background so it never delays play.
// The API rate-limits anonymous callers, so failure is expected and silent.
let snapNote = "";
async function mergeLive(){
  try {
    const live = await fetch(LIVE_URL, {signal: AbortSignal.timeout(8000)});
    if (!live.ok) return;
    const seen = new Set(flats.map(key));
    const fresh = (await live.json()).result.records.map(fromApi).filter(f => valid(f) && !seen.has(key(f)));
    flats.push(...fresh);
    $("dataNote").textContent = snapNote + (fresh.length ? `, plus ${fresh.length} newer sales fetched live just now.` : ", and checked live just now.");
  } catch (e) { /* keep the snapshot note */ }
}

// Where every HDB block is (built by tools/build_places.py). Optional: the game plays without it.
async function loadPlaces(){
  try {
    const r = await fetch("data/places.json");
    if (!r.ok) return;
    places = await r.json();
    places.mapSvg = places.map.areas.map((a, i) => `<path data-i="${i}" d="${a.d}"/>`).join("");
    if (game && !$("sheet").hidden) renderPlace(game.flats[game.i]);
  } catch (e) { /* no map, the rest of the game is unaffected */ }
}

/* ---------- picking five flats ---------- */
function rng(seed){ let s = seed >>> 0 || 1; return () => (s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), ((s ^= s >>> 16) >>> 0) / 4294967296); }
function pickFive(rand){
  const out = [], towns = new Set(), types = new Map();
  for (let tries = 0; out.length < ROUNDS && tries < 5000; tries++){
    const f = flats[Math.floor(rand() * flats.length)];
    if (towns.has(f.town) || (types.get(f.type) || 0) >= 2) continue;   // five towns, a mix of flat types
    if (f.type === "1 ROOM" || f.type === "MULTI-GENERATION"){ if (rand() > .3) continue; }
    out.push(f); towns.add(f.town); types.set(f.type, (types.get(f.type) || 0) + 1);
  }
  // Thin data: relax the variety rules rather than start a short game.
  while (out.length < ROUNDS){ const f = flats[Math.floor(rand() * flats.length)]; if (!out.includes(f)) out.push(f); }
  return out;
}

/* ---------- slider: logarithmic between MIN and MAX ---------- */
const toPrice = v => Math.round(MIN * (MAX / MIN) ** (v / 1000) / STEP) * STEP;
const toSlider = p => Math.round(1000 * Math.log(Math.min(MAX, Math.max(MIN, p)) / MIN) / Math.log(MAX / MIN));
function parsePrice(text){
  const t = text.toLowerCase().replace(/[\s,]/g, "").replace(/^(sgd|s\$|\$)/, "");
  const m = t.match(/^(\d+(?:\.\d+)?)(k|m|mil)?$/); if (!m) return null;
  let n = parseFloat(m[1]); if (m[2] === "k") n *= 1e3; else if (m[2]) n *= 1e6;
  else if (n < 10) n *= 1e6;          // "1.2" means $1.2M
  else if (n < 5000) n *= 1e3;        // "520" means $520k
  return Math.round(n);
}
function setGuess(p, from){
  game.guess = Math.min(MAX, Math.max(MIN, Math.round(p / 1000) * 1000));
  const s = $("slider"), v = toSlider(game.guess);
  if (from !== "slider") s.value = v;
  s.style.setProperty("--p", (s.value / 10) + "%");
  s.setAttribute("aria-valuetext", money.format(game.guess));
  if (from !== "typed") $("typed").value = money.format(game.guess);
}

/* ---------- rendering ---------- */
function planSvg(area){
  const S = 10, W = 160, H = 160;                       // 16 m x 16 m at 10 units per metre
  let g = "";
  for (let i = 0; i <= 16; i++){ const c = i % 5 === 0 ? "g5" : "g";
    g += `<line class="${c}" x1="${i*S}" y1="0" x2="${i*S}" y2="${H}"/><line class="${c}" x1="0" y1="${i*S}" x2="${W}" y2="${i*S}"/>`; }
  const box = a => { const w = Math.sqrt(a * 1.3), h = a / w; return {w: w * S, h: h * S}; };
  const ref = box(93), f = box(area);
  g += `<rect class="ref" x="0" y="${H - ref.h}" width="${ref.w}" height="${ref.h}"/>`;
  g += `<rect class="flat" x="0" y="${H - f.h}" width="${f.w}" height="${f.h}"/>`;
  g += `<text class="lbl" x="${f.w / 2}" y="${H - f.h / 2}">${Math.round(area)} m²</text>`;
  g += `<text class="dim" x="${W / 2}" y="${H + 9}">16 m</text>`;
  const svg = $("plan"); svg.innerHTML = g;
  svg.setAttribute("aria-label", `Floor plan outline, ${Math.round(area)} square metres, beside a typical 93 square metre 4-room flat`);
}

function renderPlace(f){
  $("districtPill").hidden = $("blockRow").hidden = true;
  $("where").hidden = true;
  if (!places) return;
  const hit = places.addr[`${f.block}|${f.street}`];
  const areas = places.map.areas;
  // A block we can't place (say a brand-new one from the live call) falls back to its town's planning area.
  // Central Area has no planning area of that name; Kallang/Whampoa is mostly in Kallang.
  const townArea = {"CENTRAL AREA": "Outram", "KALLANG/WHAMPOA": "Kallang"}[f.town] || title(f.town);
  const ai = hit && hit[3] >= 0 ? hit[3] : areas.findIndex(a => a.n === townArea);
  const area = areas[ai];
  if (!area) return;
  const svg = $("map");
  svg.setAttribute("viewBox", `-4 -4 ${places.map.w + 8} ${places.map.h + 8}`);
  svg.innerHTML = places.mapSvg + (hit ? `<circle class="halo" cx="${hit[1]}" cy="${hit[2]}" r="9"/><circle class="pin" cx="${hit[1]}" cy="${hit[2]}" r="4.5"/>` : "");
  svg.querySelector(`[data-i="${ai}"]`).classList.add("on");
  svg.setAttribute("aria-label", `Map of Singapore with the ${area.n} planning area highlighted${hit ? " and the block marked" : ""}, in the ${area.r} region`);
  $("whereCap").textContent = hit
    ? `${area.n} planning area, ${area.r} region`
    : `${area.n} planning area, ${area.r} region (block not mapped yet)`;
  $("where").hidden = false;
  if (!hit) return;
  $("addr").textContent = `Blk ${f.block} ${title(f.street)}, Singapore ${hit[0]}`;
  const d = SECTOR[hit[0].slice(0, 2)];
  if (d){
    const pill = $("districtPill");
    pill.replaceChildren(`District ${d}`, Object.assign(document.createElement("span"), {className: "dnames", textContent: `, ${DISTRICTS[d - 1][1]}`}));
    pill.title = `Postal district D${String(d).padStart(2, "0")}`;
    pill.hidden = false;
  }
  if (hit[4]){
    $("blockFacts").textContent = `Built ${hit[4]}` + (hit[5] ? `, ${hit[5]} storeys` : "");
    $("blockRow").hidden = false;
  }
}

function showRound(){
  const f = game.flats[game.i];
  document.documentElement.style.setProperty("--type", TYPE_COLOURS[f.type]);
  $("flatNo").textContent = game.i + 1;
  $("ftype").textContent = typeLabel(f.type);
  $("town").textContent = title(f.town);
  $("sold").textContent = (f.live ? "Just registered, " : "Sold ") + monthName(f.month);
  $("estate").textContent = MATURE.has(f.town) ? "Mature estate" : "Non-mature estate";
  drawPips();
  $("addr").textContent = `Blk ${f.block} ${title(f.street)}`;
  $("storey").textContent = storeyText(f.storey);
  $("area").textContent = `${Math.round(f.area)} m² (${Math.round(f.area * 10.764).toLocaleString("en-SG")} sq ft)`;
  $("model").textContent = f.model;
  $("lease").textContent = leaveText(f.remaining, f.leaseStart);
  planSvg(f.area);
  renderPlace(f);
  $("guess").hidden = false; $("reveal").hidden = true; $("comps").hidden = true;
  setGuess(game.lastGuess || 600_000);
  $("lock").disabled = false;
  $("sheet").hidden = false; $("summary").hidden = true; $("loading").hidden = true;
  window.scrollTo({top: 0, behavior: "instant"});
  $("slider").focus({preventScroll: true});
  roundShownAt = performance.now();
}
let roundShownAt = 0;

function verdictFor(err){
  const a = Math.abs(err);
  if (a < .03) return "Spot on. Agent material.";
  if (a < .08) return "Very close lah.";
  if (a < .15) return "Not bad at all.";
  if (a < .3) return "Agak-agak only.";
  return "Wah, way off.";
}

const grade = pts => pts >= 700 ? "good" : pts <= 200 ? "bad" : "ok";

// Five pips in the top bar: finished flats take their result colour, the current one is ringed.
function drawPips(){
  $("pips").replaceChildren(...game.flats.map((_, i) => {
    const d = game.done[i], el = document.createElement("i");
    el.className = d ? grade(d.pts) : i === game.i ? "now" : "";
    return el;
  }));
}

function lockIn(){
  if (!game || game.done[game.i] !== undefined) return;
  const f = game.flats[game.i], g = game.guess, err = (g - f.price) / f.price;
  const pts = Math.round(1000 * Math.max(0, 1 - Math.abs(err) / .5));
  game.done[game.i] = {guess: g, err, pts}; game.score += pts; game.lastGuess = g;
  $("score").textContent = game.score.toLocaleString("en-SG");
  $("guess").hidden = true; $("reveal").hidden = false;
  $("actual").textContent = money.format(f.price);
  const dir = err > 0 ? "over" : "under", pct = Math.abs(err * 100);
  $("off").textContent = pct < .5 ? `Dead on at ${money.format(g)}` : `${pct.toFixed(pct < 10 ? 1 : 0)}% ${dir} at ${money.format(g)}`;
  $("pts").textContent = `+${pts} points`;
  $("pts").className = "pill " + grade(pts);
  $("verdict").textContent = verdictFor(err);
  drawPips();
  showComps(f, g);
  $("next").textContent = game.i + 1 < ROUNDS ? "Next flat" : "See my score";
  $("announce").textContent = `It sold for ${money.format(f.price)}. You were ${pct.toFixed(0)} percent ${dir}. ${pts} points.`;
  $("next").focus({preventScroll: true});
}

function showComps(f, guess){
  const comps = flats.filter(c => c.town === f.town && c.type === f.type).map(c => c.price).sort((a, b) => a - b);
  const median = comps[Math.floor(comps.length / 2)];
  const rank = comps.filter(p => p < f.price).length / Math.max(1, comps.length - 1);
  $("compsTitle").textContent = comps.length > 1
    ? `${rank > .66 ? "Pricier than most" : rank < .33 ? "Cheaper than most" : "Right in the middle of"} ${typeLabel(f.type).toLowerCase()} flats in ${title(f.town)}`
    : `The only ${typeLabel(f.type).toLowerCase()} sale in ${title(f.town)} in this period`;
  $("chartNote").textContent = comps.length > 1
    ? `${comps.length} ${typeLabel(f.type).toLowerCase()} sales in ${title(f.town)} over the last 12 months, median ${money.format(median)}. Bigger, higher and newer-lease flats usually sit to the right.`
    : "Not enough similar sales to compare.";
  $("comps").hidden = false;
  game.chart = {comps, price: f.price, guess, median};
  drawChart();
}

function drawChart(){
  const box = $("chart"); if (!game?.chart || $("comps").hidden) return;
  const {comps, price, guess, median} = game.chart, W = box.clientWidth, H = box.clientHeight;
  const L = 8, R = 8, top = 34, mid = 86, lo = Math.min(comps[0] ?? price, price, guess), hi = Math.max(comps.at(-1) ?? price, price, guess);
  const pad = (hi - lo) * .06 || 50_000, a = lo - pad, b = hi + pad, x = p => L + (W - L - R) * (p - a) / (b - a);
  const r = rng(comps.length * 7919 + price);
  let g = `<line class="axis" x1="${L}" x2="${W - R}" y1="${mid + 32}" y2="${mid + 32}"/>`;
  const span = b - a, raw = span / (W < 520 ? 3 : 5), mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw);
  for (let t = Math.ceil(a / step) * step; t <= b; t += step) g += `<text class="tick" x="${x(t)}" y="${H - 4}" text-anchor="middle">${compact.format(t)}</text><line class="axis" x1="${x(t)}" x2="${x(t)}" y1="${mid + 32}" y2="${mid + 38}"/>`;
  for (const p of comps) g += `<circle cx="${x(p)}" cy="${mid + (r() - .5) * 44}" r="4" fill="var(--type)" fill-opacity=".28"/>`;
  if (comps.length > 1) g += `<line x1="${x(median)}" x2="${x(median)}" y1="${mid - 30}" y2="${mid + 32}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 3"/><text class="tick" x="${x(median)}" y="${mid - 36}" text-anchor="${Math.abs(x(median) - x(price)) < 90 ? (median < price ? "end" : "start") : "middle"}">median</text>`;
  const anchor = px => px < W * .2 ? "start" : px > W * .8 ? "end" : "middle";
  g += `<circle cx="${x(price)}" cy="${mid}" r="9" fill="var(--type)" stroke="var(--paper)" stroke-width="3"/>`;
  g += `<text x="${x(price)}" y="${top - 14}" text-anchor="${anchor(x(price))}" style="font-weight:800">This flat ${compact.format(price)}</text><line x1="${x(price)}" x2="${x(price)}" y1="${top - 8}" y2="${mid - 10}" stroke="var(--ink)"/>`;
  g += `<path d="M${x(guess)} ${mid + 22}l-8 12h16z" fill="var(--ink)"/>`;
  g += `<text x="${x(guess)}" y="${mid + 54}" text-anchor="${anchor(x(guess))}">You ${compact.format(guess)}</text>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${comps.length} similar sales from ${compact.format(comps[0] ?? price)} to ${compact.format(comps.at(-1) ?? price)}; this flat at ${compact.format(price)}, your guess at ${compact.format(guess)}">${g}</svg>`;
}

function next(){
  if (!game) return;
  if (game.i + 1 < ROUNDS){ game.i++; showRound(); }
  else showSummary();
}

function showSummary(){
  const total = game.score, avgErr = game.done.reduce((s, d) => s + Math.abs(d.err), 0) / ROUNDS;
  $("sheet").hidden = true; $("summary").hidden = false;
  document.documentElement.style.setProperty("--type", "#14213d");
  $("flatNo").textContent = ROUNDS;
  $("sumTitle").textContent = `${total.toLocaleString("en-SG")} out of 5,000`;
  $("sumLine").textContent = `On average you were ${(avgErr * 100).toFixed(1)}% off. ${total >= 4000 ? "You could do this for a living." : total >= 2500 ? "Solid agak-agak." : "The resale market is humbling, isn't it?"}`;
  $("sumRows").innerHTML = "";
  game.flats.forEach((f, i) => {
    const d = game.done[i], tr = document.createElement("tr"), cells = [
      [`${title(f.town)}`, `${typeLabel(f.type)}, ${Math.round(f.area)} m²`],
      [money.format(d.guess)], [money.format(f.price)], [`${(Math.abs(d.err) * 100).toFixed(1)}%`], [String(d.pts), null, grade(d.pts)]];
    cells.forEach(([main, sub, pill], c) => { const td = document.createElement("td");
      if (pill){ td.append(Object.assign(document.createElement("span"), {className: "pill " + pill, textContent: main})); tr.append(td); return; }
      if (c === 0){ const chip = document.createElement("span"); chip.className = "chip"; chip.style.background = TYPE_COLOURS[f.type]; td.append(chip); }
      td.append(main); if (sub){ const s = document.createElement("small"); s.textContent = sub; td.append(s); } tr.append(td); });
    $("sumRows").append(tr);
  });
  window.scrollTo({top: 0, behavior: "instant"});
  $("sumTitle").setAttribute("tabindex", "-1"); $("sumTitle").focus();
}

function newGame(){
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  game = {flats: pickFive(rng(seed)), i: 0, done: [], score: 0, guess: 600_000, lastGuess: null, chart: null};
  $("score").textContent = "0";
  showRound();
}

/* ---------- copy score (Async Clipboard, visible + announced feedback) ---------- */
let bubbleTimer;
async function copyScore(){
  const lines = game.done.map(d => { const p = Math.round(Math.abs(d.err) * 100); return p === 0 ? "0%" : `${d.err > 0 ? "+" : "−"}${p}%`; }).join("  ");
  const text = `Guess The HDB Price: ${game.score.toLocaleString("en-SG")}/5,000\n${lines}\n${location.origin}${location.pathname}`;
  let ok = true;
  try { await navigator.clipboard.writeText(text); } catch (e) { ok = false; }
  const b = $("bubble"); b.textContent = ok ? "Copied" : "Couldn't copy";
  clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { b.textContent = ""; }, 2000);
}

/* ---------- wire up ---------- */
function init(){
  $("slider").addEventListener("input", e => setGuess(toPrice(+e.target.value), "slider"));
  // Range inputs don't take part in implicit form submission, so Enter on the slider locks in explicitly.
  // Ignore key repeat and Enter right after a round appears, so a double press on "Next flat" can't lock in the new flat.
  $("slider").addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat && performance.now() - roundShownAt > 350) $("guess").requestSubmit();
  });
  $("typed").addEventListener("input", e => { const p = parsePrice(e.target.value); if (p) setGuess(p, "typed"); });
  $("typed").addEventListener("blur", () => setGuess(game.guess));
  $("typed").addEventListener("focus", e => e.target.select());
  $("minus").addEventListener("click", () => setGuess(game.guess - STEP));
  $("plus").addEventListener("click", () => setGuess(game.guess + STEP));
  $("guess").addEventListener("submit", e => { e.preventDefault(); const p = parsePrice($("typed").value); if (p) setGuess(p); lockIn(); });
  $("next").addEventListener("click", next);
  $("again").addEventListener("click", newGame);
  $("copy").addEventListener("click", copyScore);
  const ro = new ResizeObserver(drawChart); ro.observe($("chart"));

  loadPlaces();
  loadData().then(() => { newGame(); mergeLive(); }).catch(() => {
    $("loadMsg").textContent = "Couldn't load the sales data. Check your connection and reload the page.";
    document.querySelector(".load-title").textContent = "The brochure didn't arrive.";
  });
}
init();
}
