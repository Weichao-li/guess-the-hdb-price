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

let flats = [], newestMonth = "", game = null, places = null, townFilter = "";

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
  // Playing one town: draw only its flats, and drop the five-different-towns rule.
  const pool = townFilter ? flats.filter(f => f.town === townFilter) : flats;
  const out = [], towns = new Set(), types = new Map();
  for (let tries = 0; out.length < ROUNDS && tries < 5000; tries++){
    const f = pool[Math.floor(rand() * pool.length)];
    if ((!townFilter && towns.has(f.town)) || (types.get(f.type) || 0) >= 2) continue;   // a mix of towns and flat types
    if (f.type === "1 ROOM" || f.type === "MULTI-GENERATION"){ if (rand() > .3) continue; }
    out.push(f); towns.add(f.town); types.set(f.type, (types.get(f.type) || 0) + 1);
  }
  // Thin data: relax the variety rules rather than start a short game.
  for (let tries = 0; out.length < ROUNDS && tries < 5000; tries++){ const f = pool[Math.floor(rand() * pool.length)]; if (!out.includes(f)) out.push(f); }
  while (out.length < ROUNDS) out.push(pool[out.length % pool.length]);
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
// Typical layouts by flat type, drawn by us in metres (x right, y down) after the common HDB arrangement:
// bedrooms in a row along one face, bathrooms clustered off a short corridor, an open living/dining
// room, the kitchen with its service yard, and the household shelter ("HS") by the entrance.
// Not any unit's actual plan; scaled to the flat's real floor area.
//   rooms: [label, x, y, w, h, kind]   kind: bed | live | wet | open (no label, no walls to other open
//          spaces) | ledge (outside the walls: air-con ledge, balcony)
//   doors: [x, y, "h"|"v", width, swing]   on a horizontal or vertical wall, hinged at (x, y);
//          swing +1/-1 is the side the leaf opens into; 0 is a doorless opening
//   windows: [x, y, "h"|"v", length]   on outside walls
//   furniture: [kind, x, y, w, h]   bed | sofa | table | counter
const PLANS = {
  "2 ROOM": {
    rooms: [["Bedroom", 0, 0, 3.2, 3.4, "bed"], ["Bath", 3.2, 0, 1.4, 2, "wet"], ["HS", 3.2, 2, 1.4, 1.4, "wet"],
      ["Living / dining", 0, 3.4, 4.6, 3.6, "live"], ["Kitchen", 4.6, .6, 2.2, 3.6, "wet"], ["Yard", 4.6, 4.2, 1.6, 1.2, "wet"]],
    doors: [[1.4, 3.4, "h", .8, -1], [3.2, .3, "v", .7, 1], [3.4, 3.4, "h", .7, -1], [4.6, 3.6, "v", .6, 0], [4.8, 4.2, "h", .7, 1], [1, 7, "h", .9, -1]],
    windows: [[.6, 0, "h", 1.8], [0, 4.2, "v", 2], [6.8, 1.2, "v", 1.4]],
    furniture: [["bed", .3, .3, 1.6, 2], ["sofa", .2, 4.4, .8, 2], ["counter", 6.2, .6, .6, 3.6]]
  },
  "3 ROOM": {
    rooms: [["Living / dining", 0, 1.2, 4.4, 5.6, "live"], ["Bedroom", 4.4, 0, 2.9, 3.4, "bed"], ["Master", 7.3, 0, 3.2, 3.4, "bed"],
      ["", 4.4, 3.4, 3.8, .8, "open"], ["Kitchen", 4.4, 4.2, 2, 3.6, "wet"], ["Bath", 6.4, 4.2, 1.8, 2, "wet"], ["Bath", 8.2, 3.4, 1.8, 2, "wet"],
      ["Yard", 6.4, 6.2, 1.8, 1.6, "wet"], ["HS", 0, 6.8, 1.6, 1.6, "wet"], ["", 1.6, 6.8, 2.8, 1, "open"], ["Ledge", 8.2, 5.4, 1.8, 1, "ledge"]],
    doors: [[4.6, 3.4, "h", .8, -1], [7.4, 3.4, "h", .8, -1], [8.5, 3.4, "h", .7, 1], [6.7, 4.2, "h", .7, 1], [4.4, 4.4, "v", 1.2, 0],
      [6.4, 6.4, "v", .7, 1], [1.6, 7, "v", .7, -1], [2.2, 7.8, "h", .9, -1]],
    windows: [[0, 2.4, "v", 2.6], [.6, 1.2, "h", 2.6], [5, 0, "h", 1.6], [8, 0, "h", 1.8], [10.5, 1, "v", 1.6], [4.6, 7.8, "h", 1.2]],
    furniture: [["sofa", .2, 2.2, .8, 2.2], ["table", 2.2, 4.4, 1.4, .9], ["bed", 4.9, .3, 1, 2], ["bed", 8, .3, 1.6, 2], ["counter", 4.4, 4.6, .6, 2.8]]
  },
  "4 ROOM": {
    rooms: [["Master", 0, .4, 3.6, 4.6, "bed"], ["Bedroom", 3.6, 0, 3, 3.2, "bed"], ["Bedroom", 6.6, 0, 3, 3.2, "bed"],
      ["", 3.6, 3.2, 6, 1, "open"], ["Bath", 3.6, 4.2, 1.6, 2, "wet"], ["Bath", 5.2, 4.2, 1.6, 2, "wet"], ["Dining", 6.8, 4.2, 2.8, 2, "open"],
      ["Living", 9.6, .6, 3.6, 5.4, "open"], ["", 9.6, 6, 2, 1.6, "open"], ["HS", 11.6, 6, 1.6, 1.6, "wet"],
      ["Yard", 3.2, 6.2, 2, 2.2, "wet"], ["Kitchen", 5.2, 6.2, 4.4, 2.2, "wet"], ["Ledge", .6, 5, 2.6, 1.2, "ledge"]],
    doors: [[3.6, 3.3, "v", .8, -1], [5.6, 3.2, "h", .8, -1], [6.8, 3.2, "h", .8, -1], [3.6, 4.4, "v", .7, 1], [5.4, 4.2, "h", .7, 1],
      [7, 6.2, "h", 1.6, 0], [5.2, 6.6, "v", .8, -1], [11.6, 6.3, "v", .8, 1], [10, 7.6, "h", 1, -1]],
    windows: [[0, 1.4, "v", 2], [4.2, 0, "h", 1.8], [7.2, 0, "h", 1.8], [13.2, 1.4, "v", 3], [10.2, .6, "h", 2.4], [6, 8.4, "h", 2], [3.4, 8.4, "h", 1.4]],
    furniture: [["bed", .3, 1.4, 2, 1.6], ["bed", 3.9, .3, 1, 2], ["bed", 8.3, .3, 1, 2], ["sofa", 12.2, 1.6, .8, 2.4], ["table", 7.4, 4.6, 1.6, .9], ["counter", 5.2, 7.8, 4.4, .6]]
  },
  "5 ROOM": {
    rooms: [["Master", 0, .4, 3.6, 4.6, "bed"], ["Bedroom", 3.6, 0, 3, 3.2, "bed"], ["Bedroom", 6.6, 0, 3, 3.2, "bed"],
      ["", 3.6, 3.2, 6, 1, "open"], ["Bath", 3.6, 4.2, 1.6, 2, "wet"], ["Bath", 5.2, 4.2, 1.6, 2, "wet"], ["Dining", 6.8, 4.2, 2.8, 2, "open"],
      ["Living", 9.6, .6, 3.6, 5.4, "open"], ["Study", 13.2, .6, 2.2, 3, "open"], ["", 13.2, 3.6, 2.2, 2.4, "open"], ["", 9.6, 6, 4.2, 1.6, "open"], ["HS", 13.8, 6, 1.6, 1.6, "wet"],
      ["Yard", 3.2, 6.2, 2, 2.2, "wet"], ["Kitchen", 5.2, 6.2, 4.4, 2.2, "wet"], ["Ledge", .6, 5, 2.6, 1.2, "ledge"]],
    doors: [[3.6, 3.3, "v", .8, -1], [5.6, 3.2, "h", .8, -1], [6.8, 3.2, "h", .8, -1], [3.6, 4.4, "v", .7, 1], [5.4, 4.2, "h", .7, 1],
      [7, 6.2, "h", 1.6, 0], [5.2, 6.6, "v", .8, -1], [13.8, 6.3, "v", .8, 1], [11, 7.6, "h", 1, -1]],
    windows: [[0, 1.4, "v", 2], [4.2, 0, "h", 1.8], [7.2, 0, "h", 1.8], [15.4, 1.2, "v", 3.6], [10.2, .6, "h", 2.4], [13.6, .6, "h", 1.6], [6, 8.4, "h", 2], [3.4, 8.4, "h", 1.4]],
    furniture: [["bed", .3, 1.4, 2, 1.6], ["bed", 3.9, .3, 1, 2], ["bed", 8.3, .3, 1, 2], ["sofa", 9.9, 3.6, 2.6, .8], ["table", 13.5, 1, 1.4, .7], ["table", 7.4, 4.6, 1.6, .9], ["counter", 5.2, 7.8, 4.4, .6]]
  },
  "EXECUTIVE": {
    rooms: [["Balcony", 0, 0, 2.6, 1.6, "ledge"], ["Living / dining", 0, 1.6, 4.4, 8.2, "live"], ["Study", 4.4, 0, 2.8, 4, "bed"], ["Bedroom", 7.2, 0, 3, 4, "bed"],
      ["Bedroom", 10.2, 0, 3, 4, "bed"], ["", 4.4, 4, 8.8, 1, "open"], ["Kitchen", 4.4, 5, 2.8, 4.8, "wet"], ["Bath", 7.2, 5, 1.6, 2, "wet"],
      ["Bath", 8.8, 5, 1.6, 2, "wet"], ["Master", 10.4, 5, 3.2, 4.2, "bed"], ["Yard", 7.2, 7, 3.2, 1.6, "wet"], ["", 0, 9.8, 2.4, 1.2, "open"], ["HS", 2.4, 9.8, 1.4, 1.2, "wet"]],
    doors: [[.4, 1.6, "h", 1.6, 0], [4.6, 4, "h", .8, -1], [7.4, 4, "h", .8, -1], [12.2, 4, "h", .8, -1], [7.4, 5, "h", .7, 1], [11, 5, "h", .8, 1],
      [10.4, 5.4, "v", .7, -1], [4.4, 6, "v", 1.2, 0], [7.2, 7.6, "v", .8, 1], [2.4, 10, "v", .7, 1], [.6, 11, "h", 1, -1]],
    windows: [[0, 3, "v", 4], [5, 0, "h", 1.6], [7.8, 0, "h", 1.8], [10.8, 0, "h", 1.8], [13.6, 6, "v", 2], [5, 9.8, "h", 1.6]],
    furniture: [["sofa", .2, 3, .8, 2.4], ["table", 2, 7, 1.6, .9], ["table", 4.8, .4, 1.4, .7], ["bed", 7.6, .4, 1.6, 2], ["bed", 11.4, .4, 1, 2], ["bed", 11.2, 6.6, 1.6, 2], ["counter", 4.4, 5.4, .6, 4]]
  }
};
PLANS["1 ROOM"] = {
  rooms: [["Living / bed", 0, 0, 4.4, 4.8, "live"], ["Bath", 4.4, 0, 1.6, 2, "wet"], ["Kitchen", 4.4, 2, 2.4, 2.8, "wet"], ["Yard", 4.4, 4.8, 1.6, 1.2, "wet"]],
  doors: [[4.4, .3, "v", .7, 1], [4.4, 2.4, "v", 1.2, 0], [4.6, 4.8, "h", .7, 1], [1, 4.8, "h", .9, -1]],
  windows: [[.8, 0, "h", 2], [0, 1.4, "v", 2], [6.8, 2.6, "v", 1.4]],
  furniture: [["bed", .3, .3, 1.6, 2], ["sofa", .2, 3, 2, .8], ["counter", 6.2, 2, .6, 2.8]]
};
PLANS["MULTI-GENERATION"] = {...PLANS.EXECUTIVE, rooms: PLANS.EXECUTIVE.rooms.map(r => r[0] === "Study" ? ["Bedroom", ...r.slice(1)] : r)};

function planSvg(f){
  const P = PLANS[f.type] || PLANS["4 ROOM"], S = 10;
  const inside = P.rooms.filter(r => r[5] !== "ledge");
  const k = Math.sqrt(f.area / inside.reduce((a, r) => a + r[3] * r[4], 0)) * S;   // template metres -> SVG units
  const xs = P.rooms.flatMap(r => [r[1] + r[3]]), ys = P.rooms.flatMap(r => [r[2] + r[4]]);
  const right = Math.max(...xs) * k, bottom = Math.max(...ys) * k;
  const M = Math.max(16, Math.ceil(Math.max(right, bottom) / S) + 1), G = M * S;
  const ox = Math.round((G - right) / 2 / S) * S, oy = Math.round((G - bottom) / 2 / S) * S;   // centre on whole metres
  const X = v => (ox + v * k).toFixed(1), Y = v => (oy + v * k).toFixed(1), L = v => (v * k).toFixed(1);
  let g = "";
  for (let i = 0; i <= M; i++){ const c = i % 5 === 0 ? "g5" : "g";
    g += `<line class="${c}" x1="${i*S}" y1="0" x2="${i*S}" y2="${G}"/><line class="${c}" x1="0" y1="${i*S}" x2="${G}" y2="${i*S}"/>`; }

  // Floors.
  for (const [, x, y, w, h, kind] of P.rooms) g += `<rect class="floor ${kind}" x="${X(x)}" y="${Y(y)}" width="${L(w)}" height="${L(h)}"/>`;

  // Walls: rasterise the rooms on a 10 cm grid, then draw a wall wherever two cells belong to different
  // rooms (thin) or a room meets the outside (thick). Open spaces have no walls between each other.
  const D = 10, rooms = P.rooms.map((r, i) => ({i, x: Math.round(r[1] * D), y: Math.round(r[2] * D), w: Math.round(r[3] * D), h: Math.round(r[4] * D), open: r[5] === "open" || r[5] === "live", out: r[5] === "ledge"}));
  const W = Math.max(...rooms.map(r => r.x + r.w)), H = Math.max(...rooms.map(r => r.y + r.h));
  const cell = new Int16Array(W * H).fill(-1);
  for (const r of rooms) if (!r.out) for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) cell[yy * W + xx] = r.i;
  const at = (xx, yy) => xx < 0 || yy < 0 || xx >= W || yy >= H ? -1 : cell[yy * W + xx];
  const kindOf = (a, b) => a === b ? 0 : a < 0 || b < 0 ? 2 : rooms[a].open && rooms[b].open ? 0 : 1;
  const segs = {1: [], 2: []};
  for (let yy = 0; yy <= H; yy++){ let run = 0, start = 0;          // horizontal walls along y = yy
    for (let xx = 0; xx <= W; xx++){ const t = xx < W ? kindOf(at(xx, yy - 1), at(xx, yy)) : 0;
      if (t !== run){ if (run) segs[run].push(`M${(ox + start / D * k).toFixed(1)} ${(oy + yy / D * k).toFixed(1)}H${(ox + xx / D * k).toFixed(1)}`); run = t; start = xx; } } }
  for (let xx = 0; xx <= W; xx++){ let run = 0, start = 0;          // vertical walls along x = xx
    for (let yy = 0; yy <= H; yy++){ const t = yy < H ? kindOf(at(xx - 1, yy), at(xx, yy)) : 0;
      if (t !== run){ if (run) segs[run].push(`M${(ox + xx / D * k).toFixed(1)} ${(oy + start / D * k).toFixed(1)}V${(oy + yy / D * k).toFixed(1)}`); run = t; start = yy; } } }
  for (const [, x, y, w, h, kind] of P.rooms) if (kind === "ledge") g += `<rect class="ledge" x="${X(x)}" y="${Y(y)}" width="${L(w)}" height="${L(h)}"/>`;
  // Door openings are cut out of the walls with a mask, so the floor shows through whatever its colour.
  const gaps = P.doors.map(([x, y, o, w]) => `M${X(x)} ${Y(y)}L${o === "h" ? X(x + w) : X(x)} ${o === "h" ? Y(y) : Y(y + w)}`).join("");
  g += `<mask id="planGaps" maskUnits="userSpaceOnUse" x="-10" y="-10" width="${G + 20}" height="${G + 20}"><rect x="-10" y="-10" width="${G + 20}" height="${G + 20}" fill="#fff"/><path d="${gaps}" stroke="#000" stroke-width="3.4"/></mask>`;
  g += `<g mask="url(#planGaps)"><path class="wall-in" d="${segs[1].join("")}"/><path class="wall-out" d="${segs[2].join("")}"/></g>`;

  // Windows: a pale break in the outside wall with the glazing line through it.
  for (const [x, y, o, len] of P.windows){
    const [x2, y2] = o === "h" ? [x + len, y] : [x, y + len];
    g += `<path class="win" d="M${X(x)} ${Y(y)}L${X(x2)} ${Y(y2)}"/><path class="glass" d="M${X(x)} ${Y(y)}L${X(x2)} ${Y(y2)}"/>`;
  }
  // Doors: clear the wall, then draw the leaf and its swing.
  for (const [x, y, o, w, s] of P.doors){
    const [x2, y2] = o === "h" ? [x + w, y] : [x, y + w];
    if (!s) continue;
    const [lx, ly] = o === "h" ? [x, y + s * w] : [x + s * w, y];
    const sweep = (o === "h") === (s > 0) ? 1 : 0;
    g += `<path class="door" d="M${X(x)} ${Y(y)}L${X(lx)} ${Y(ly)}M${X(lx)} ${Y(ly)}A${L(w)} ${L(w)} 0 0 ${sweep} ${X(x2)} ${Y(y2)}"/>`;
  }
  // Furniture, for a sense of scale.
  for (const [t, x, y, w, h] of P.furniture){
    g += `<rect class="furn" x="${X(x)}" y="${Y(y)}" width="${L(w)}" height="${L(h)}" rx="${t === "table" ? 1.5 : .6}"/>`;
    if (t === "bed"){ const pw = Math.min(w, h) * .28; g += w > h
      ? `<path class="furn-line" d="M${X(x + pw)} ${Y(y)}V${Y(y + h)}"/>` : `<path class="furn-line" d="M${X(x)} ${Y(y + pw)}H${X(x + w)}"/>`; }
    if (t === "sofa"){ const b = Math.min(w, h) * .3; g += w > h
      ? `<path class="furn-line" d="M${X(x)} ${Y(y + h - b)}H${X(x + w)}"/>` : `<path class="furn-line" d="M${X(x + w - b)} ${Y(y)}V${Y(y + h)}"/>`; }
  }
  // Labels, where they fit. Household shelters only became standard in the late 1990s.
  for (const [n, x, y, w, h] of P.rooms){
    const label = n === "HS" && f.leaseStart < 1997 ? "Store" : n;
    if (!label || w * k < label.length * 2.1 + 2 || h * k < 8) continue;
    g += `<text class="room-lbl" x="${X(x + w / 2)}" y="${Y(y + h / 2)}">${label}</text>`;
  }
  g += `<text class="dim" x="${G / 2}" y="${G + 9}">${M} m</text>`;
  const svg = $("plan");
  svg.setAttribute("viewBox", `-6 -6 ${G + 12} ${G + 18}`);
  svg.innerHTML = g;
  const beds = P.rooms.filter(r => /^(Master|Bedroom)/.test(r[0])).length;
  svg.setAttribute("aria-label", `Typical ${typeLabel(f.type)} floor plan scaled to ${Math.round(f.area)} square metres, with ${beds ? `${beds} bedroom${beds === 1 ? "" : "s"}, living and dining` : "a combined living and sleeping area"}, kitchen, service yard and bathrooms`);
  $("planCap").textContent = `Typical ${typeLabel(f.type)} layout, scaled to this flat's ${Math.round(f.area)} m² on a 1 m grid. Not this unit's actual plan.`;
}

// Small drawn icons, one stroke weight, for the nearby list.
const ICONS = {
  mrt: '<rect x="5" y="2.5" width="10" height="12" rx="2.5"/><path d="M5 9h10M7.5 12h.01M12.5 12h.01M7.5 14.5 5.5 17.5M12.5 14.5l2 3"/>',
  school: '<path d="M2 7.5 10 4l8 3.5-8 3.5z"/><path d="M5.5 9.5v4c0 1.4 2 2.5 4.5 2.5s4.5-1.1 4.5-2.5v-4M18 7.5v5"/>',
  mall: '<path d="M4 7h12l-1 10.5H5z"/><path d="M7.5 9.5V6a2.5 2.5 0 0 1 5 0v3.5"/>',
  hawker: '<path d="M3 10h14a7 6 0 0 1-14 0z"/><path d="M7.5 7c0-1.5 1.5-1.5 1.5-3M11.5 7c0-1.5 1.5-1.5 1.5-3"/>'
};
const distText = m => m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
const photoUrl = (file, w = 240) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${w}`;

/* ---------- viewer: a facility photo, or Street View at the block, in a modal dialog ---------- */
function openViewer(title, media, caption){
  $("viewerTitle").textContent = title;
  $("viewerMedia").replaceChildren(media);
  $("viewerCap").replaceChildren(...caption);
  $("viewer").showModal();
}
function link(text, href){ return Object.assign(document.createElement("a"), {textContent: text, href, target: "_blank", rel: "noopener"}); }
function showPhoto(name, [file, author, licence]){
  const img = Object.assign(document.createElement("img"), {src: photoUrl(file, 1280), alt: `Photo of ${name}`, decoding: "async"});
  openViewer(name, img, [`Photo: ${author || "unknown author"}, ${licence}. `, link("View on Wikimedia Commons", photoPage(file))]);
}
function showStreetView(){
  const {lat, lon, label} = $("streetView").dataset;
  // Google's own Street View player. Where it has no imagery it says so, and the Maps link below still works.
  const frame = Object.assign(document.createElement("iframe"), {
    src: `https://www.google.com/maps?layer=c&cbll=${lat},${lon}&cbp=11,0,0,0,0&output=svembed`,
    title: `Street View near ${label}`, allowFullscreen: true});
  openViewer(`Street View near ${label}`, frame, ["Imagery from Google: the nearest panorama to the block, which is sometimes a visitor's photo sphere. Drag to look around. ",
    link("Open in Google Maps", `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`)]);
}
function initViewer(){
  const v = $("viewer");
  // Light dismiss for browsers without closedby (Safari): a backdrop click lands on the dialog itself, outside its box.
  if (!("closedBy" in HTMLDialogElement.prototype)) v.addEventListener("click", e => {
    if (e.target !== v) return;
    const r = v.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) v.close();
  });
  v.addEventListener("close", () => { if (!v.open) $("viewerMedia").replaceChildren(); });   // stop the iframe or big image
  $("streetView").addEventListener("click", showStreetView);
}
const photoPage = file => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(" ", "_"))}`;
function renderNearby(hit, label){
  const F = places.facilities, P = places.photos || {}, credits = [];
  const item = (kind, idx, name, dist, sub) => {
    const li = document.createElement("li"), photo = (P[kind] || [])[idx];
    if (photo){
      // A photo from Wikimedia Commons, linked to its file page; author and licence go in the credit line.
      const [file, author, licence] = photo;
      const btn = Object.assign(document.createElement("button"), {type: "button", className: "near-photo"});
      btn.setAttribute("aria-label", `Enlarge photo of ${name}`);
      btn.append(Object.assign(document.createElement("img"), {src: photoUrl(file, 320), alt: "", loading: "lazy", decoding: "async", width: 96, height: 72}));
      btn.addEventListener("click", () => showPhoto(name, photo));
      li.append(btn);
      credits.push(`${name}: ${author || "unknown author"}, ${licence}`);
    } else {
      li.insertAdjacentHTML("beforeend", `<span class="near-icon"><svg viewBox="0 0 20 20" aria-hidden="true">${ICONS[kind]}</svg></span>`);
    }
    const body = document.createElement("span"); body.className = "near-body";
    body.append(Object.assign(document.createElement("b"), {textContent: name}));
    if (sub) body.append(Object.assign(document.createElement("small"), {textContent: sub}));
    li.append(body, Object.assign(document.createElement("span"), {className: "near-dist", textContent: dist}));
    return li;
  };
  const n = hit[14], school = F.school[hit[12]].replace(/ Primary School$/i, " Primary");
  $("nearList").replaceChildren(
    item("mrt", hit[6], F.mrt[hit[6]], distText(hit[7])),
    item("school", hit[12], school, distText(hit[13]), n ? `${n} primary school${n === 1 ? "" : "s"} within 1 km` : "No primary school within 1 km"),
    item("mall", hit[8], F.mall[hit[8]], distText(hit[9])),
    item("hawker", hit[10], F.hawker[hit[10]], distText(hit[11])));
  $("photoCredits").textContent = credits.length ? `Photos from Wikimedia Commons. ${credits.join("; ")}.` : "";
  // Google Street View at the block (a plain Maps URL: no API key, opens in Google Maps).
  const m = places.map, lon = hit[1] / (m.cos * m.k) + m.lon0, lat = m.lat1 - hit[2] / m.k;
  Object.assign($("streetView").dataset, {lat: lat.toFixed(6), lon: lon.toFixed(6), label: label || "the block"});
  $("streetView").hidden = !m.k;
  $("nearby").hidden = false;
}

function renderPlace(f){
  $("districtPill").hidden = $("blockRow").hidden = $("nearby").hidden = true;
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
  if (places.facilities && hit.length >= 15) renderNearby(hit, `Blk ${f.block} ${title(f.street)}`);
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
  planSvg(f);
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

/* ---------- play one town ---------- */
const slug = t => t.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
function townsList(){ return [...new Set(flats.map(f => f.town))].sort(); }
// Match what the player typed to a town: exact name first, then a town that starts with it, then one that contains it.
function findTown(text){
  const q = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q || q === "all of singapore" || q === "all") return "";
  const towns = townsList(), name = t => title(t).toLowerCase();
  return towns.find(t => name(t) === q || slug(t) === slug(q)) || towns.find(t => name(t).startsWith(q)) || towns.find(t => name(t).includes(q)) || null;
}
function setTown(town, {announce = true} = {}){
  townFilter = town;
  const url = new URL(location.href);
  if (town) url.searchParams.set("town", slug(town)); else url.searchParams.delete("town");
  history.replaceState(null, "", url);
  $("townInput").value = town ? title(town) : "";
  const count = town ? flats.filter(f => f.town === town).length : flats.length;
  $("townMsg").classList.remove("err");
  $("townMsg").textContent = announce ? (town ? `Five flats from ${title(town)}, out of ${count.toLocaleString("en-SG")} sales there.` : "Five flats from all over Singapore.") : "";
}
function initTownPicker(){
  $("townList").replaceChildren(...townsList().map(t => Object.assign(document.createElement("option"), {value: title(t)})));
  const fromUrl = new URLSearchParams(location.search).get("town");
  const start = fromUrl ? townsList().find(t => slug(t) === slug(fromUrl)) : "";
  setTown(start || "", {announce: false});
  if (fromUrl && !start) $("townMsg").classList.add("err"), $("townMsg").textContent = `No HDB town called "${fromUrl}", so these five are from all over Singapore.`;
  $("townForm").hidden = false;
  $("townForm").addEventListener("submit", e => {
    e.preventDefault();
    const t = findTown($("townInput").value);
    if (t === null){ $("townMsg").classList.add("err"); $("townMsg").textContent = `No HDB town matches "${$("townInput").value.trim()}". Try Pasir Ris, Tampines or Toa Payoh.`; return; }
    setTown(t);
    newGame();
  });
  // Picking a suggestion from the list starts straight away; part of a name waits for Play, so a stray blur can't end a game.
  $("townInput").addEventListener("change", () => {
    const v = $("townInput").value.trim().toLowerCase(), t = townsList().find(x => title(x).toLowerCase() === v);
    if (t && t !== townFilter) $("townForm").requestSubmit();
  });
}

/* ---------- copy score (Async Clipboard, visible + announced feedback) ---------- */
let bubbleTimer;
async function copyScore(){
  const lines = game.done.map(d => { const p = Math.round(Math.abs(d.err) * 100); return p === 0 ? "0%" : `${d.err > 0 ? "+" : "−"}${p}%`; }).join("  ");
  const where = townFilter ? ` (${title(townFilter)})` : "";
  const text = `Guess The HDB Price${where}: ${game.score.toLocaleString("en-SG")}/5,000\n${lines}\n${location.origin}${location.pathname}${location.search}`;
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

  initViewer();
  loadPlaces();
  loadData().then(() => { initTownPicker(); newGame(); mergeLive(); }).catch(() => {
    $("loadMsg").textContent = "Couldn't load the sales data. Check your connection and reload the page.";
    document.querySelector(".load-title").textContent = "The brochure didn't arrive.";
  });
}
init();
}
