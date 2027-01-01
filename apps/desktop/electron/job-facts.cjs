// What a job posting says about itself, and the filters that go by it. No model is
// needed for this. What a posting doesn't say stays empty, and is never guessed.

const { factsIn, noDots, LEVELS: DEGREES } = require("./job-details.cjs");
const { countriesOf, isNowhere, placesIn } = require("./places.cjs");

const HOURS_A_YEAR = 2_080;
const DAY_MS = 86_400_000;
const PER_YEAR = { hour: HOURS_A_YEAR, week: 52, fortnight: 26, month: 12, year: 1 };

const MODES = ["remote", "hybrid", "office"];
const LEVELS = ["intern", "entry", "mid", "senior", "lead"];
const KINDS = ["full", "part", "contract", "intern"];
const POSTED = [0, 1, 3, 7, 30];
const SORTS = ["fit", "new", "pay"];
const VISAS = ["any", "not-no", "yes"];
/** Who may apply: all, no jobs just for citizens, none that need a green card either, or only such jobs. */
const CITIZENS = ["any", "not-only", "not-need", "only"];
/** Travel above this share of the time is a lot. */
const MUCH_TRAVEL = 25;
const FIRST_FILTERS = {
  words: "", sort: "fit", posted: 0, modes: [], levels: [], kinds: [], pay: 0, years: 0, visa: "any", citizen: "any", opt: "any", degree: "", fit: 0, from: [],
  /** Jobs that don't say what a filter asks for stay in, unless this is on. */
  sure: false,
  /** Remote jobs that are closed to the country the user named. */
  hideFar: true,
  /** Hides what the user can't get: jobs in other countries, and the ones that take nobody who needs a visa. */
  forMe: true,
  hideAgencies: false, hideClearance: false, hideTravel: false, hideLanguage: false, onlyVerify: false, onlyMoving: false, onlyNew: false, companies: [],
};

function kindOf(raw, title) {
  const words = [raw].flat().filter(Boolean).join(" ").toLowerCase().replace(/[_-]/g, " ");
  if (/\bintern(ship)?s?\b/i.test(title) || /intern/.test(words)) return "intern";
  if (/contract|freelance|temp/.test(words)) return "contract";
  if (/part ?time/.test(words)) return "part";
  if (/full ?time|permanent|regular/.test(words)) return "full";
  if (/\b(contract(or)?|freelance|temporary)\b/i.test(title)) return "contract";
  return /\bpart[- ]time\b/i.test(title) ? "part" : "";
}

/** "University Graduate", "Early Career" and the like. */
const NEW_GRAD = /\bnew[- ]?(college )?grad(uate)?s?\b|\b(recent|university|college) grad(uate)?s?\b|\bgraduate (program|scheme|software|engineer|role|position)\b|\bearly[- ]career\b|\bentry[- ]level\b/i;
const newGradIn = (title, text) =>
  NEW_GRAD.test(title) || /\b(campus|graduate|class of 20\d\d|20\d\d (start|grads?))\b/i.test(title)
  || text.split(/[.!?\n;]+/).some((item) => /\b(new|recent|university|college) grad(uate)?s?\b|\bgraduating (in|by|between)\b|\bclass of 20\d\d\b/i.test(item) && !NOT.test(item));

function levelOf(raw, title, years) {
  const read = (words) =>
    /\bintern(ship)?s?\b/i.test(words) ? "intern"
    : /\b(senior|sr)\b.*\b(manager|director)\b|\b(manager|director|head|vp|vice president|chief|executive|principal|staff|lead|distinguished|fellow)\b/i.test(words) ? "lead"
    : /\b(senior|sr|iii|iv)\b/i.test(words) ? "senior"
    : /\b(mid|midweight|intermediate|ii)\b/i.test(words) ? "mid"
    : NEW_GRAD.test(words) || /\b(entry|junior|jr|graduate|trainee|apprentice|campus|associate|i)\b/i.test(words) ? "entry" : "";
  // "Member of Technical Staff" and "Product Manager" are kinds of work, not levels.
  const name = title.replace(/\btechnical staff\b/gi, "").replace(/\b(product|program|project|account|community) manager\b/gi, "").replace(/\s*[([].*?[)\]]\s*$/, (end) => ` ${end.replace(/[()[\]]/g, "")}`).trim();
  // "New Grad 2027: Engineer II" is for new graduates.
  return (NEW_GRAD.test(name) && read(name) !== "intern" ? "entry" : read(name)) || read([raw].flat().filter(Boolean).join(" ").replace(/-/g, " ")) || (years === null ? "" : years <= 1 ? "entry" : years < 5 ? "mid" : "senior");
}

const NUMBERS = "one two three four five six seven eight nine ten".split(" ");
const EXTRAS = /^\W*(preferred|nice[- ]to[- ]have|bonus|pluses|desired|good to have|what would be great|extra credit)\b|\b(qualifications|skills|experience|requirements) \(?preferred\b/i;
const WRITTEN = new RegExp(`\\b(${NUMBERS.join("|")})\\b(?=\\s*(\\(\\d+\\)\\s*)?(\\+|or more|to|-)?\\s*(\\w+\\s+)?years?\\b)`, "gi");
const YEARS = String.raw`(\d{1,2})\s*(?:\(\d+\)\s*)?(?:\+|or more|(?:-|–|—|to)\s*\d{1,2}\s*\+?)?\s*(?:years?|yrs?)\b`;
const ASKED = [
  new RegExp(String.raw`(?<![\d.,$])${YEARS}(?=[^.\n]{0,80}\bexperience\b|['’]?\s*(?:of\s+)?(?:\w+[\s,/-]+){0,4}(?:building|developing|working|writing|designing|shipping|programming|engineering|development|research|industry)\b)`, "gi"),
  new RegExp(String.raw`\bexperience\b[^.\n]{0,25}?\b${YEARS}`, "gi"),
];
/** The least years of experience it asks for, or null. */
function yearsOf(text) {
  const asked = [];
  for (const item of text.split(/\n|(?<=[a-z)])\.\s/)) {
    // What comes after "Nice to have" isn't asked of anyone.
    if (item.length < 80 && EXTRAS.test(item)) break;
    if (!/\b(years?|yrs?)\b/i.test(item)) continue;
    if (/\b(combined|collective(ly)?|founders?|founded|years ago|years old|vest\w*|in business|history)\b|\bour (team|company|engineers)\b.{0,30}\bha(s|ve)\b/i.test(item) || /\b(preferred|a plus|is a bonus|nice to have)\W*$/i.test(item)) continue;
    const digits = item.replace(WRITTEN, (word) => NUMBERS.indexOf(word.toLowerCase()) + 1);
    const found = ASKED.flatMap((pattern) => [...digits.matchAll(pattern)]).map((match) => Number(match[1])).filter((years) => years <= 15);
    // "A bachelor's and 5 years, or a PhD and 2" asks for 2 at least.
    if (found.length > 0) asked.push(Math.min(...found));
  }
  return asked.length > 0 ? Math.max(...asked) : null;
}

const SIGNS = { $: "USD", "€": "EUR", "£": "GBP", CA$: "CAD", C$: "CAD", A$: "AUD", US$: "USD" };
const COINS = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$" };
const amount = (digits, k) => Number(digits.replace(/,/g, "")) * (k ? 1000 : 1);
/** The pay for a year, when the text has a range. */
function payIn(text) {
  const range = /((?:\b(?:USD|EUR|GBP|CAD|AUD)\s?)?(?:(?:CA|US|[CA])?\$|[€£])|\b(?:USD|EUR|GBP|CAD|AUD))\s?(\d{1,3}(?:,\d{3})+|\d{2,6}(?:\.\d{1,2})?)\s?(k)?(?:\s*(?:USD|EUR|GBP|CAD|AUD))?(?:\s*(?:\/|per|an)\s*(?:hour|hr|year|yr))?\s*(?:-|–|—|to|and)\s*(?:(?:USD|EUR|GBP|CAD|AUD)\s?)?(?:(?:CA|US|[CA])?\$|[€£])?\s?(\d{1,3}(?:,\d{3})+|\d{2,6}(?:\.\d{1,2})?)\s?(k)?/gi;
  for (const found of text.matchAll(range)) {
    const [all, sign, low, lowK, high, highK] = found;
    const after = text.slice(found.index + all.length, found.index + all.length + 40).toLowerCase();
    const isHourly = /^[^.\n]{0,25}\b(hour|hr|hourly)\b/.test(after) || /^\s*\/\s*h/.test(after);
    const times = isHourly ? HOURS_A_YEAR : /^[^.\n]{0,20}\bmonth/.test(after) ? 12 : 1;
    const from = amount(low, lowK ?? highK) * times;
    const to = amount(high, highK) * times;
    // "$10,000 to $20,000 customers" and the like.
    if (from >= 15_000 && to >= from && to <= 2_000_000) {
      const said = sign.toUpperCase().replace(/\s/g, "");
      const after3 = /^\s*(CAD|AUD)\b/i.exec(text.slice(found.index + all.length))?.[1];
      return { min: Math.round(from), max: Math.round(to), currency: after3?.toUpperCase() ?? /^(USD|EUR|GBP|CAD|AUD)/.exec(said)?.[1] ?? SIGNS[said], ...(isHourly && { hourly: true }) };
    }
  }
  return null;
}
function payOf({ min, max, currency, period }, ...texts) {
  const word = String(period ?? "year").toLowerCase();
  const times = PER_YEAR[Object.keys(PER_YEAR).find((name) => word.startsWith(name)) ?? (word.startsWith("annual") ? "year" : "year")];
  const [low, high] = [Number(min) || 0, Number(max) || 0];
  if (low || high) return { min: Math.round((low || high) * times), max: Math.round((high || low) * times), currency: currency || "USD", ...(times === HOURS_A_YEAR && { hourly: true }) };
  for (const text of texts) {
    const found = payIn(String(text ?? ""));
    if (found) return found;
  }
  return null;
}

/** The pay in one style: "$205K to $300K, equity" or "$45 to $60 an hour". What can't be read stays as the board wrote it. */
function payText(pay, said = "") {
  const extra = /\bequity\b|\bstock\b|\brsus?\b/i.test(said) && !/\bno (equity|stock)\b/i.test(said) ? "equity" : "";
  if (!pay) return String(said).replace(/\s*[•·]\s*/g, ", ").replace(/\s*[–—]\s*/g, " to ").replace(/\boffers equity\b/i, "equity").trim();
  const coin = COINS[pay.currency] ?? `${pay.currency} `;
  const by = pay.hourly ? HOURS_A_YEAR : 1;
  const write = (value) => {
    const number = value / by;
    if (pay.hourly) return `${coin}${Number(number.toFixed(2))}`;
    return number >= 10_000 ? `${coin}${Number((number / 1000).toFixed(number % 1000 === 0 ? 0 : 1))}K` : `${coin}${Math.round(number).toLocaleString("en-US")}`;
  };
  const range = pay.max > pay.min ? `${write(pay.min)} to ${write(pay.max)}` : write(pay.max);
  return [`${range}${pay.hourly ? " an hour" : ""}`, extra].filter(Boolean).join(", ");
}

const NOT = /\b(not|no|unable|cannot|without|never|neither|nor)\b|n['’]t\b/i;
/** "yes" and "no" only when the posting says so itself. */
function visaOf(text) {
  let says = "";
  for (const sentence of text.split(/[.!?\n;]+/)) {
    if (!/\bsponsor/i.test(sentence) || !/visa|h-?1b|sponsorship|immigration|work permit/i.test(sentence)) continue;
    // A question on the form, not an answer.
    if (/\b(will|do|would|does) you\b|\bdo you (now|require|need)\b/i.test(sentence)) continue;
    if (NOT.test(sentence)) says ||= "no";
    else if (/\b(we|can|will|do|offers?|provided?|provides?|available|supports?|eligible|open to|happy to|able to|sponsors)\b/i.test(sentence)) return "yes";
  }
  return says;
}
const clearanceIn = (text) => text.split(/[.!?\n;]+/).some((item) => /\b(security clearance|ts\/sci|top secret|secret clearance)\b|\bactive clearance\b|\b(obtain|hold|maintain) (and \w+ )?an? (\w+ )?clearance\b/i.test(item) && !/\bno\b|\bnot (required|needed)\b|\bpreferred|\ba plus\b/i.test(item));
/** Closed to people on a visa, whatever it says about sponsoring. */
const citizensIn = (text) => text.split(/[.!?\n;]+/).some((item) => /\b(must|required?|requires|only|eligib\w*|need to|restricted to|limited to|has to)\b/i.test(item) && /\b(us|united states|american) (citizen(s|ship)?|persons?|nationals?)\b|\bcitizen(ship)? of the (us|united states)\b|\bgreen card\b|\b(lawful|legal) permanent residents?\b/i.test(item) && !/\bnot (required|needed|necessary)\b|\bno\b|regardless|discriminat|without regard|preferred|\bvisa holders?\b|\bh-?1b\b/i.test(item));
/** Whether it asks for a PhD, and not just "a master's or PhD". */
const phdIn = (title, text) => /\bph\.?d\b/i.test(title) || text.split(/\n/).some((item) => /\bph\.?\s?d\b/i.test(item) && /\b(required|must|require)\b/i.test(item) && !/\b(bachelor|master|b\.?s|m\.?s|or equivalent|preferred|plus|not required)\b/i.test(item));
const isAgency = (company, text) => /\b(staffing|recruit(ing|ment|ers?)|talent (group|solutions|partners|acquisition)|headhunt\w*|manpower|personnel)\b/i.test(company) || /\b(our client|on behalf of (our|a) client)\b/i.test(text.slice(0, 1_500));

const HYBRID = /\bhybrid (work|role|position|schedule|model|policy|working|setup|environment)\b|\b(days (a|per|each) week|days\/week) (in|from|at) (the|our|an?)( \w+)? (office|hub)\b|\bin[- ](the |our )?office (at least )?(\w+|\d) days\b/i;

/** Everything the filters go by. */
function factsOf({ title, company, place, remote, text, says = {} }) {
  const years = yearsOf(text);
  const words = noDots(text);
  const about = `${title} ${place}`;
  const mode = MODES.includes(says.mode) ? says.mode
    : /\bhybrid\b/i.test(about) ? "hybrid"
    : remote && !(HYBRID.test(text) && !/\b(remote|anywhere)\b/i.test(about)) ? "remote"
    : HYBRID.test(text) ? "hybrid"
    : placesIn(place).every((name) => countriesOf(name).join() === name.toLowerCase()) || isNowhere(place) ? "" : "office";
  const pay = payOf(says, says.pay, text);
  const more = factsIn(text);
  const phd = says.phd === true || phdIn(title, text) || more.degree === "phd";
  return { ...more, citizenOnly: says.citizens === true || more.citizenOnly, degree: phd ? "phd" : more.degree, mode, kind: kindOf(says.kind, title), level: levelOf(says.level, title, years), years, pay, visa: ["yes", "no"].includes(says.visa) ? says.visa : visaOf(words), clearance: clearanceIn(words), citizens: says.citizens === true || more.citizenOnly || citizensIn(words), phd, newGrad: says.newGrad === true || newGradIn(title, words), agency: isAgency(company, text) };
}

const some = (value, all) => (Array.isArray(value) ? [...new Set(value.filter((item) => all.includes(item)))] : []);
/** The filters from the UI, with everything odd left out. */
function readFilters(value, before = FIRST_FILTERS) {
  const given = { ...before, ...value };
  const number = (item, most) => (Number.isFinite(Number(item)) ? Math.min(most, Math.max(0, Math.round(Number(item)))) : 0);
  const names = (list) => (Array.isArray(list) ? [...new Set(list.map((item) => String(item).slice(0, 100)).filter(Boolean))].slice(0, 200) : []);
  return {
    words: String(given.words ?? "").slice(0, 100),
    sort: SORTS.includes(given.sort) ? given.sort : "fit",
    posted: POSTED.includes(Number(given.posted)) ? Number(given.posted) : 0,
    modes: some(given.modes, MODES), levels: some(given.levels, LEVELS), kinds: some(given.kinds, KINDS),
    pay: number(given.pay, 2_000_000), years: number(given.years, 15), fit: number(given.fit, 100),
    visa: VISAS.includes(given.visa) ? given.visa : "any",
    citizen: CITIZENS.includes(given.citizen) ? given.citizen : "any",
    opt: VISAS.includes(given.opt) ? given.opt : "any",
    degree: DEGREES.includes(given.degree) && given.degree !== "phd" ? given.degree : "",
    from: names(given.from), companies: names(given.companies),
    sure: given.sure === true, hideFar: given.hideFar !== false, forMe: given.forMe !== false, hideAgencies: given.hideAgencies === true, hideClearance: given.hideClearance === true, onlyNew: given.onlyNew === true,
    hideTravel: given.hideTravel === true, hideLanguage: given.hideLanguage === true, onlyVerify: given.onlyVerify === true, onlyMoving: given.onlyMoving === true,
  };
}

/** The jobs that pass, in the order the user wants. */
function filterJobs(jobs, filters, { now = Date.now(), needsVisa = false } = {}) {
  const words = filters.words.toLowerCase().split(/\s+/).filter(Boolean);
  const textOf = (job) => `${job.title} ${job.company} ${job.place} ${job.text}`.toLowerCase();
  // "Intern" isn't "international". But while someone still types "reac", the start of a word is enough.
  const starts = words.map((word) => {
    const safe = `(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
    const whole = new RegExp(`${safe}(?:e?s|ships?)?(?![\\p{L}\\p{N}])`, "u");
    return jobs.some((job) => whole.test(textOf(job))) ? whole : new RegExp(safe, "u");
  });
  const hidden = new Set(filters.companies.map((name) => name.toLowerCase()));
  // "Doesn't say" passes, unless the user only wants what is sure.
  const isIn = (value, wanted) => wanted.length === 0 || (value ? wanted.includes(value) : !filters.sure);
  const fit = (job) => job.closer?.fit ?? job.points;
  const passes = (job) => {
    const { facts } = job;
    const dollars = facts.pay?.currency === "USD" ? facts.pay.max : 0;
    if (job.isGone || hidden.has(job.company.toLowerCase())) return false;
    if (filters.from.length > 0 && ![job.source, ...(job.seen ?? []).map(({ source }) => source)].some((source) => filters.from.includes(source))) return false;
    if (filters.posted > 0 && (job.time ? now - job.time > filters.posted * DAY_MS : filters.sure)) return false;
    if (!isIn(facts.mode, filters.modes) || !isIn(facts.level, filters.levels) || !isIn(facts.kind, filters.kinds)) return false;
    if (filters.pay > 0 && (dollars ? dollars < filters.pay : filters.sure)) return false;
    if (filters.years > 0 && (facts.years === null ? filters.sure : facts.years > filters.years)) return false;
    if (filters.visa === "yes" ? facts.visa !== "yes" || facts.citizens : filters.visa === "not-no" && (facts.visa === "no" || facts.citizens)) return false;
    // Someone who asks to see the jobs for citizens gets them.
    if (filters.forMe && (job.abroad || (needsVisa && ((facts.citizens && filters.citizen !== "only") || (facts.clearance && filters.citizen !== "only") || facts.visa === "no" || facts.opt === "no")))) return false;
    if (filters.citizen === "only" ? !facts.citizens : filters.citizen === "not-need" ? facts.citizens : filters.citizen === "not-only" && facts.citizenOnly) return false;
    if (filters.opt === "yes" ? facts.opt !== "yes" : filters.opt === "not-no" && facts.opt === "no") return false;
    if (filters.degree && (facts.degree ? DEGREES.indexOf(facts.degree) > DEGREES.indexOf(filters.degree) : filters.sure)) return false;
    if ((filters.hideTravel && facts.travel > MUCH_TRAVEL) || (filters.hideLanguage && facts.language) || (filters.onlyVerify && !facts.verify) || (filters.onlyMoving && facts.moving !== "yes")) return false;
    if (fit(job) < filters.fit) return false;
    if ((filters.hideFar && job.far) || (filters.hideAgencies && facts.agency) || (filters.hideClearance && facts.clearance) || (filters.onlyNew && !job.isNew)) return false;
    if (words.length === 0) return true;
    const text = textOf(job);
    return starts.every((start) => start.test(text));
  };
  const order = {
    fit: (a, b) => fit(b) - fit(a),
    new: (a, b) => b.time - a.time,
    pay: (a, b) => (b.facts.pay?.currency === "USD" ? b.facts.pay.max : 0) - (a.facts.pay?.currency === "USD" ? a.facts.pay.max : 0),
  };
  return jobs.filter(passes).sort(order[filters.sort]);
}

/**
 * Filters from "only show remote entry level jobs over 100k from this week".
 * Null if the words name none, so something else can be meant.
 */
function filtersFrom(said) {
  const low = ` ${String(said).toLowerCase()} `;
  if (/\b(clear|reset|remove|drop|no)\b[^.]{0,20}\bfilters?\b|\bshow (me )?all (the |my )?jobs\b/.test(low)) return { ...FIRST_FILTERS };
  const found = {};
  const list = (pairs) => pairs.filter(([pattern]) => pattern.test(low)).map(([, value]) => value);
  const modes = list([[/\bremote\b/, "remote"], [/\bhybrid\b/, "hybrid"], [/\b(on-?site|on site|in[- ]office|in person)\b/, "office"]]);
  const levels = list([[/\bintern(ship)?s?\b/, "intern"], [/\b(entry[- ]level|junior|new grad|graduate)\b/, "entry"], [/\bmid([- ]level)?\b/, "mid"], [/\bsenior\b/, "senior"], [/\b(lead|staff|principal|manager)\b/, "lead"]]);
  const kinds = list([[/\bfull[- ]time\b/, "full"], [/\bpart[- ]time\b/, "part"], [/\b(contract|freelance)\b/, "contract"]]);
  if (modes.length > 0) found.modes = modes;
  if (levels.length > 0) found.levels = levels;
  if (kinds.length > 0) found.kinds = kinds;
  if (/\b(today|24 hours|last day)\b/.test(low)) found.posted = 1;
  else if (/\b(this|last|past) week\b|\b7 days\b/.test(low)) found.posted = 7;
  else if (/\b(this|last|past) month\b|\b30 days\b/.test(low)) found.posted = 30;
  const pay = /(?:over|above|more than|at least|from|paying|pay)\s*\$?\s?(\d{2,3}(?:,\d{3})|\d{2,7})\s?(k)?\b/.exec(low);
  if (pay && amount(pay[1], pay[2]) >= 15_000) found.pay = amount(pay[1], pay[2]);
  if (/\b(sponsor\w*|visa|h-?1b)\b/.test(low)) found.visa = "yes";
  if (/\b(opt|cpt)\b/.test(low)) found.opt = "yes";
  if (/\be-?verify\b/.test(low)) found.onlyVerify = true;
  if (/\bcitizen\w*\b/.test(low)) found.citizen = "only";
  if (/\brelocation\b/.test(low)) found.onlyMoving = true;
  if (/\bbachelor\W?s?\b/.test(low)) found.degree = "bachelor";
  else if (/\bmaster\W?s?\b/.test(low)) found.degree = "master";
  if (/\bnew(est)? first\b|\bsort by (date|new\w*)\b/.test(low)) found.sort = "new";
  if (/\b(best|highest)[- ]paid\b|\bsort by (pay|salary)\b/.test(low)) found.sort = "pay";
  return Object.keys(found).length > 0 ? found : null;
}

module.exports = { factsOf, filterJobs, filtersFrom, payIn, payText, readFilters, visaOf, yearsOf, FIRST_FILTERS };
