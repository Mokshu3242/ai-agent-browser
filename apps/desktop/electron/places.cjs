// Places the way job boards and people write them: which country a city is in, and
// "Newyork", "NYC Office" and "New York, NY, USA" as one and the same.

const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const COUNTRIES = new Map();
for (let first = 65; first <= 90; first++) {
  for (let second = 65; second <= 90; second++) {
    const code = String.fromCharCode(first, second);
    const name = REGION_NAMES.of(code);
    if (name !== code && !COUNTRIES.has(name.toLowerCase())) COUNTRIES.set(name.toLowerCase(), name.toLowerCase());
  }
}
const US = "united states";
for (const name of ["usa", "us", "u.s.", "u.s", "united states of america"]) COUNTRIES.set(name, US);
for (const name of ["uk", "england", "scotland", "wales", "london"]) COUNTRIES.set(name, "united kingdom");
COUNTRIES.set("turkey", "t\u00fcrkiye");
COUNTRIES.set("czech republic", "czechia");
// Big cities that boards name without their country.
for (const [country, cities] of Object.entries({ canada: "toronto vancouver montreal ottawa waterloo ontario quebec", india: "bangalore bengaluru hyderabad mumbai pune delhi gurugram", ireland: "dublin", france: "paris", germany: "berlin munich", netherlands: "amsterdam", poland: "warsaw", japan: "tokyo", israel: "tel-aviv", australia: "sydney melbourne", switzerland: "zurich", spain: "madrid barcelona", sweden: "stockholm" })) {
  for (const city of cities.split(" ")) COUNTRIES.set(city.replace("-", " "), country);
}
const STATE_CODES = Object.fromEntries("AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|DC District of Columbia".split("|").map((item) => [item.slice(0, 2), item.slice(3).toLowerCase()]));
const US_STATES = new Set(Object.values(STATE_CODES).filter((name) => name !== "new york"));
const US_CITIES = ["boston", "chicago", "seattle", "bellevue", "redmond", "austin", "dallas", "houston", "denver", "boulder", "atlanta", "miami", "philadelphia", "phoenix", "pittsburgh", "portland", "new york", "san francisco", "san francisco bay area", "bay area", "los angeles", "san diego", "san jose", "san mateo", "palo alto", "mountain view", "menlo park", "sunnyvale", "santa clara", "redwood city", "washington dc"];
for (const name of [...US_STATES, ...US_CITIES]) COUNTRIES.set(name, US);
const SAME_PLACE = { uk: "united kingdom", england: "united kingdom", nyc: "new york", "new york city": "new york", "new york metro": "new york", "greater new york": "new york", manhattan: "new york", brooklyn: "new york", sf: "san francisco", "south san francisco": "san francisco", "sf bay area": "san francisco bay area", la: "los angeles", "greater boston": "boston", dc: "washington dc", "washington d.c": "washington dc", "washington d.c.": "washington dc", "u.s.": US, "u.s": US, us: US, usa: US, "united states of america": US };

/** Boards write "Cambridge, MA USA", "Boston MA 02110" and "US-CA-Menlo Park". Commas make those one kind. */
const evened = (place) =>
  String(place)
    .replace(/\b(US|USA)-([A-Z]{2})-/g, "$1, $2, ")
    .replace(/\bWashington,? D\.?C\.?(?![a-z])/gi, "Washington DC")
    .replace(/(?<![A-Z])([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?(?=\s*(?:$|[,;|/()]|\s(?:USA?|or|and|[-\u2013\u2014])\b))/g, (all, code, at, whole) => (STATE_CODES[code] && code !== "DC" && /[a-z.]\s$/i.test(whole.slice(0, at)) ? `, ${code}` : all.slice(0, 2)))
    .replace(/(?<=\b[A-Z]{2}|[a-z])(?<!\b(?:the|in|within|from|or|and)) (USA?|United States)\b/g, ", $1")
    .replace(/\s+,/g, ",");
const tidyPart = (part) => part.toLowerCase().replace(/\b(hybrid|in-?office|(?:head)?offices?|hq|headquarters|only|onsite|on-site|metro area|metropolitan area|based)\b|^the\s|^[\s:-]+|[\s:-]+$/g, "").replace(/\s+/g, " ").trim();
const nameOf = (part) => SAME_PLACE[part] ?? part;

/** The single places in "Boston, MA; Remote - US": "boston", "massachusetts" and "united states". */
function placeParts(place) {
  return [...new Set(
    evened(place)
      .split(/[,;|/()\u2022\n]+|\s[-\u2013\u2014]\s|\s(?:or|and|&)\s|(?<=^US)-|\bremote\b[\s:-]*(?:in|within|from)?\b/i)
      .map((part) => part.trim())
      .map((part) => nameOf(STATE_CODES[part] ?? tidyPart(part)))
      .filter((part) => part && !/^(in|on-?site)$/.test(part)),
  )];
}
/** The countries in "New York, Canada". Nothing if it names none that we know. */
const countriesOf = (text) => [...new Set(placeParts(text).map((item) => COUNTRIES.get(item)).filter(Boolean))];

const SMALL = new Set(["of", "and", "the"]);
const SHORT = { [US]: "United States", "united kingdom": "United Kingdom", "washington dc": "Washington DC", eu: "EU", emea: "EMEA", apac: "APAC", uk: "UK" };
const CODE_OF = Object.fromEntries(Object.entries(STATE_CODES).map(([code, name]) => [name, code]));
/** The way the posting wrote it, or with capitals if we changed it. */
const written = (name, raw) => SHORT[name] ?? (raw.toLowerCase() === name && /\p{Lu}/u.test(raw) ? raw : name.replace(/\p{L}+/gu, (word) => (SMALL.has(word) ? word : word[0].toUpperCase() + word.slice(1))));

/** One place, such as "Cambridge, MA", out of "Cambridge, Massachusetts, United States". */
function onePlace(raws) {
  const parts = [];
  for (const raw of raws) {
    const isCode = Object.hasOwn(STATE_CODES, raw);
    const name = nameOf(isCode ? STATE_CODES[raw] : tidyPart(raw));
    if (name && !parts.some((other) => other.name === name)) parts.push({ name, raw: raw.replace(/\b(office|hq|headquarters|hybrid|only)\b/gi, "").trim() });
  }
  const city = parts.find(({ name }) => !US_STATES.has(name) && COUNTRIES.get(name) !== name);
  const state = parts.find((part) => part !== city && US_STATES.has(part.name));
  const country = parts.find((part) => part !== city && part !== state && COUNTRIES.get(part.name) === part.name);
  if (!city) return state ? written(state.name, state.raw) : country ? written(country.name, country.raw) : "";
  const own = written(city.name, city.raw);
  if (US_CITIES.includes(city.name) && city.name !== "portland") return own;
  if (state) return `${own}, ${CODE_OF[state.name]}`;
  return country && country.name !== US ? `${own}, ${written(country.name, country.raw)}` : own;
}

/** The places of a job, each once and in one style: "San Francisco", "Cambridge, MA", "Remote (United States)". */
function placesIn(place) {
  const found = [];
  for (const piece of evened(place).split(/\s*[;|\u2022\n]\s*|\s+or\s+(?![^()]*\))|\s\/\s/)) {
    const isRemote = /\bremote\b/i.test(piece);
    const raws = piece.replace(/\bremote\b[\s:-]*(in|within|from)?\b/gi, ",").split(/[,()/]+|\s[-\u2013\u2014]\s|(?<=^\s*USA?)-|\s(?:and|or|&)\s/).map((part) => part.replace(/^[\s:-]+|[\s:-]+$/g, "")).filter(Boolean);
    const names = raws.map((raw) => nameOf(STATE_CODES[raw] ?? tidyPart(raw)));
    const cities = names.filter((name) => US_CITIES.includes(name));
    const countries = names.filter((name) => COUNTRIES.get(name) === name);
    // "Boston, Seattle, Austin" and "Spain, Portugal" are lists. "Boston, MA, United States" is one place.
    const isList = names.length > 1 && (new Set(cities).size > 1 || new Set(countries).size > 1);
    let groups = [raws];
    if (isList) {
      groups = [];
      raws.forEach((raw, index) => {
        const isRest = groups.length > 0 && (US_STATES.has(names[index]) || (names[index] === US && cities.length > 0));
        if (isRest) groups.at(-1).push(raw);
        else groups.push([raw]);
      });
    }
    for (const group of groups) {
      const one = onePlace(group);
      const name = isRemote ? (one ? `Remote (${one})` : "Remote") : one;
      if (name && !found.includes(name)) found.push(name);
    }
  }
  return found;
}
/** "San Francisco or New York", or "Albania, Croatia and 15 more" */
function shortPlace(place) {
  const all = placesIn(place);
  const far = all.map((name) => /^Remote \((.+)\)$/.exec(name)?.[1]).filter(Boolean);
  // "Remote (United States or Canada)" says remote once.
  const names = far.length > 1 && far.length < 4 ? [...all.filter((name) => !/^Remote \(/.test(name)), `Remote (${far.slice(0, -1).join(", ")} or ${far.at(-1)})`] : all;
  if (names.length === 0) return /^\W*(in-?office|on-?site|hybrid|office)\W*$/i.test(place) ? "" : String(place).trim();
  return names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : [names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" or ");
}
/** Whether a place says nothing about where, such as "Multiple Locations". */
const isNowhere = (place) => /^\W*$|^\W*((multiple|various|several|all|flexible|many) (locations?|offices|cities)|flexible|hybrid|in-?office|on-?site|n\/a|tbd)\W*$/i.test(place);
/** Whether a job is in one of the places. "United States" takes every place there. */
function isIn(place, wishes) {
  const [parts, countries] = [placeParts(place), countriesOf(place)];
  return wishes.some((wish) => parts.includes(wish) || (COUNTRIES.get(wish) === wish ? countries.includes(wish) : wish.length > 3 && parts.some((part) => part.includes(wish))));
}

/** Towns people reach from a big city every day. The state keeps apart Cambridge here and in England. */
const AROUND = {
  boston: ["massachusetts", "cambridge somerville brookline waltham watertown burlington lexington newton quincy medford needham bedford woburn wellesley"],
  "new york": ["new york|new jersey", "jersey city|hoboken|newark|long island city|queens|white plains|weehawken"],
  "san francisco": ["california", "oakland|berkeley|emeryville|south san francisco|san mateo|burlingame|redwood city|menlo park|palo alto|foster city|san bruno|san carlos|daly city"],
  "san jose": ["california", "santa clara|sunnyvale|mountain view|cupertino|palo alto|milpitas|menlo park|los altos|campbell|fremont"],
  seattle: ["washington", "bellevue|redmond|kirkland|bothell|renton"],
  "los angeles": ["california", "santa monica|culver city|el segundo|pasadena|burbank|glendale|venice|long beach"],
  "washington dc": ["virginia|maryland", "arlington|mclean|reston|bethesda|alexandria|tysons|herndon"],
};
/** The city someone named that a place is close to, such as "boston" for "Cambridge, MA", or "". */
function nearTo(place, wishes) {
  for (const single of placesIn(place)) {
    const parts = placeParts(single);
    const states = parts.filter((part) => US_STATES.has(part));
    for (const wish of wishes) {
      const [where, towns] = AROUND[wish] ?? [];
      if (!towns || !parts.some((part) => towns.split(towns.includes("|") ? "|" : " ").includes(part))) continue;
      const isThere = states.length > 0 ? states.some((state) => where.split("|").includes(state)) : !/^(cambridge|newark|arlington|burlington|bedford|lexington|glendale|alexandria|newton)$/.test(parts[0]);
      if (isThere) return written(wish, wish);
    }
  }
  return "";
}

/** Whether two words are one slip apart: a letter too many, too few, another one, or two swapped. */
function isSlip(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  let from = 0;
  while (from < a.length && a[from] === b[from]) from++;
  const [x, y] = [a.slice(from), b.slice(from)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
const tight = (name) => name.replace(/[\s.-]+/g, "");
const KNOWN_PLACES = new Map([...COUNTRIES.keys(), ...Object.keys(SAME_PLACE)].map((name) => [tight(name), nameOf(name)]));
/** A place the way someone types it: "Newyork", "Bostan" and "SF" are places we know. */
function readPlace(said) {
  const name = nameOf(tidyPart(said));
  if (COUNTRIES.has(name)) return name;
  const code = STATE_CODES[name.toUpperCase()];
  if (code) return code;
  const key = tight(name);
  if (KNOWN_PLACES.has(key)) return KNOWN_PLACES.get(key);
  return (key.length > 5 && [...KNOWN_PLACES].find(([known]) => known.length > 5 && isSlip(key, known))?.[1]) || name;
}
/** The places someone wants. In "Boston, MA" the state only says which Boston. */
function readPlaces(text) {
  const said = evened(text).split(/[,;\n]+|\s(?:or|and)\s/i).map((item) => item.trim()).filter(Boolean);
  return [...new Set(said.map((item, index) => ({ item, name: readPlace(item), before: index > 0 ? readPlace(said[index - 1]) : "" }))
    .filter(({ item, name, before }) => !(item.length === 2 && US_STATES.has(name) && before && !US_STATES.has(before) && COUNTRIES.get(before) !== before))
    .map(({ name }) => name))].filter((name) => name && !/^(remote|anywhere)$/.test(name));
}

module.exports = { countriesOf, isIn, nearTo, isNowhere, isSlip, placeParts, placesIn, readPlaces, shortPlace, COUNTRIES, US, US_CITIES, US_STATES };
