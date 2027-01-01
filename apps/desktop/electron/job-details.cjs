// The finer details of a job posting: who may apply, the degree, travel, help to move
// and so on, each with the sentence that says it. What a posting doesn't say stays empty.

const NOT = /\b(not|no|unable|cannot|without|never|neither|nor|ineligible)\b|n['’]t\b/i;
const EXTRA = /\b(preferred|a plus|is a bonus|nice[- ]to[- ]have|desired|ideally|would be great)\b/i;
/** What comes after a heading like this isn't asked of anyone. */
const EXTRAS_HEAD = /^\W*(preferred|nice[- ]to[- ]have|bonus|pluses|desired|good to have|extra credit)\b|\b(qualifications|skills|experience|requirements) \(?preferred\b/i;
/** Dots that end no sentence. */
const noDots = (text) =>
  text.replace(/\bU\.\s?S\.(\s?A\.)?/g, "US").replace(/\b(e\.g|i\.e)\./gi, "$1").replace(/\bPh\.\s?D\.?/gi, "PhD").replace(/\b([BM])\.\s?(S|A|Sc|Tech)\b\.?/g, "$1$2").replace(/\b(St|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|approx|incl|etc)\.(?=\s+[\da-z])/g, "$1");
const sentencesOf = (text) => noDots(text).split(/\n+|(?<=[.!?;])\s+/).map((item) => item.trim()).filter(Boolean);
/** Only the lines about what is required. */
function askedFor(text) {
  const rows = [];
  let isExtra = false;
  for (const row of noDots(text).split("\n").map((item) => item.trim()).filter(Boolean)) {
    // A new heading ends the part with the extras.
    if (row.length < 80 && !/^[-•*]/.test(row)) isExtra = EXTRAS_HEAD.test(row) || (isExtra && !/^\W*(minimum|basic|required|requirements|qualifications|must|what you|who you|you (have|are|will))\b/i.test(row));
    if (!isExtra) rows.push(...row.split(/(?<=[.!?;])\s+/));
  }
  return rows.filter((row) => !EXTRA.test(row));
}
const find = (rows, isIt) => rows.find(isIt) ?? "";

// --- Who may apply ---

const US_CITIZEN = /\b(US|United States|American) citizens?(hip)?\b|\bcitizens?(hip)? of the (US|United States)\b/i;
const ALSO_OTHERS = /\b(green card|permanent residen\w*|US persons?|US nationals?|visa|h-?1b|refugee|asylee|asylum)\b/i;
const MUST = /\b(must|required?|requires|requirement|only|eligib\w*|need|restricted to|limited to|has to|mandatory|due to|obtain)\b/i;
const NOT_ASKED = /\bnot (required|needed|necessary|a requirement)\b|\bno\b|regardless|discriminat|without regard|irrespective|preferred|protected|\bstatus,/i;
/** Only citizens. A green card isn't enough. */
const citizenLine = (rows) => find(rows, (row) => US_CITIZEN.test(row) && MUST.test(row) && !ALSO_OTHERS.test(row) && !NOT_ASKED.test(row));

const OPT = /\b(OPT|CPT)\b|\bF-?1\b/;
function optOf(rows) {
  let no = "";
  for (const row of rows) {
    if (!OPT.test(row) || /\?\s*$/.test(row)) continue;
    if (NOT.test(row)) no ||= row;
    else if (/\b(eligib\w*|welcome\w*|accept\w*|support\w*|consider\w*|sponsor\w*|open to|can|may|encouraged|ok|okay|available|provide\w*)\b/i.test(row)) return { value: "yes", quote: row };
  }
  return { value: no ? "no" : "", quote: no };
}
const verifyLine = (rows) => find(rows, (row) => /\be-?\s?verify\b/i.test(row) && !/\b(does|do) not\b|n['’]t\b/i.test(row));

// --- What they want ---

const DEGREES = [
  ["bachelor", /\b[Bb]achelor\b|\b[Bb]achelor['’]?s\b|\b[Uu]ndergraduate degree\b|\b(4|four)[- ]year degree\b|\b[Cc]ollege degree\b|\bB(S|Sc|A|E|Tech)\b(?=\s*(\/|,|or\b|in\b|degree|and\b|\())/],
  ["master", /\b[Mm]aster['’]?s\b|\b[Mm]aster (of|degree)\b|\b[Gg]raduate degree\b|\bM(S|Sc|A|Eng|Tech)\b(?=\s*(\/|,|or\b|in\b|degree|and PhD|\())(?!\s*(Office|Excel|SQL))/],
  ["phd", /\b(PhD|doctorate|doctoral)\b/i],
];
const LEVELS = ["none", "bachelor", "master", "phd"];
/** The lowest degree that is enough. "Bachelor's or Master's" is a bachelor's. */
function degreeOf(rows) {
  const none = find(rows, (row) => /\bno (college |university )?degree (is )?(required|needed|necessary)\b|\bdegree (is )?not (required|needed)\b/i.test(row));
  if (none) return { value: "none", quote: none };
  let best = { value: "", quote: "" };
  for (const row of rows) {
    // "Our PhDs work with you" asks for nothing.
    if (!/\b(degree|require\w*|must|completed|pursuing|enrolled|graduat\w+|equivalent|qualification\w*|have|hold|in (computer|a related|engineering|math\w*|statistics|data|science|physics|electrical|machine))\b/i.test(row) || /\b(our|team of|colleagues)\b.{0,30}\bPhDs?\b/i.test(row)) continue;
    const value = DEGREES.find(([, pattern]) => pattern.test(row))?.[0];
    if (value && (!best.value || LEVELS.indexOf(value) < LEVELS.indexOf(best.value))) best = { value, quote: row };
  }
  return best;
}

const TONGUES = "German French Spanish Italian Portuguese Dutch Polish Swedish Danish Norwegian Finnish Czech Hebrew Arabic Turkish Russian Ukrainian Mandarin Cantonese Chinese Japanese Korean Hindi Vietnamese Thai Indonesian Greek Romanian Hungarian".split(" ");
const TONGUE = new RegExp(`\\b(${TONGUES.join("|")})\\b`);
/** A language other than English that they need. */
function languageOf(rows) {
  const quote = find(rows, (row) => TONGUE.test(row) && /\b(fluen\w+|proficien\w+|native|bilingual|business[- ]level|conversational|speak(s|ing|er)?|[BC][12]\b)/i.test(row) && !/\bnot (required|needed)\b|\bor (another|other)\b|\bEnglish or\b|\bor English\b/i.test(row));
  return { value: TONGUE.exec(quote)?.[1] ?? "", quote };
}

/** The most travel in percent, or null. */
function travelOf(rows) {
  let most = { value: null, quote: "" };
  for (const row of rows) {
    if (!/\btravel\b/i.test(row) || /\btravel (insurance|benefits?|stipend|discounts?|perks?|industry|company)\b/i.test(row)) continue;
    if (/\bno travel\b|\btravel (is )?(not|none|n\/a)\b/i.test(row)) return { value: 0, quote: row };
    const numbers = [...row.matchAll(/(\d{1,3})\s*%/g)].map(([, digits]) => Number(digits)).filter((number) => number <= 100);
    const near = /\btravel\b.{0,60}\d{1,3}\s*%|\d{1,3}\s*%.{0,40}\btravel\b/i.test(row);
    if (near && numbers.length > 0 && (most.value === null || Math.max(...numbers) > most.value)) most = { value: Math.max(...numbers), quote: row };
  }
  return most;
}

function movingOf(rows) {
  let no = "";
  for (const row of rows) {
    if (!/\brelocat\w+\b/i.test(row)) continue;
    if (NOT.test(row)) {
      if (/\brelocation\b/i.test(row)) no ||= row;
    } else if (/\brelocation (assistance|support|package|bonus|benefits?|stipend|reimburse\w*|help|allowance|costs?|expenses|is (available|offered|provided))\b|\b(offers?|provides?|cover|assist\w*|help|support)\b.{0,40}\brelocat\w+/i.test(row)) return { value: "yes", quote: row };
  }
  return { value: no ? "no" : "", quote: no };
}

const MONTH = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)`;
const DATE = new RegExp(String.raw`\b${MONTH} \d{1,2}(?:st|nd|rd|th)?(?:,? \d{4})?\b|\b\d{1,2} ${MONTH}(?: \d{4})?\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b20\d\d-\d\d-\d\d\b`);
/** The last day to apply, as they wrote it. */
function deadlineOf(rows) {
  const quote = find(rows, (row) => DATE.test(row) && /\b(apply (by|before|no later)|applications? (close|deadline|window|will be accepted|must be|due|are due|accepted)|deadline|closing date|closes on|posting (will )?(close|end|expire)s?)\b/i.test(row));
  return { value: DATE.exec(quote)?.[0] ?? "", quote };
}
const START = new RegExp(String.raw`\b(?:start(?:ing|s)?(?: date)?|begin(?:ning|s)?)\b[^.\n]{0,30}?\b((?:${MONTH}|spring|summer|fall|autumn|winter|early|mid|late)[ ,-]{0,2}(?:of )?20\d\d)\b`, "i");
function startOf(rows) {
  const quote = find(rows, (row) => START.test(row) && !/\b(founded|started in|since)\b/i.test(row));
  return { value: START.exec(quote)?.[1] ?? "", quote };
}

/** What the filters go by, and the sentences that say it. */
function detailsIn(text) {
  const all = sentencesOf(text);
  const asked = askedFor(text);
  return {
    citizen: citizenLine(all), opt: optOf(all), verify: verifyLine(all), degree: degreeOf(asked), language: languageOf(asked),
    travel: travelOf(all), moving: movingOf(all), deadline: deadlineOf(all), start: startOf(all),
  };
}
/** The same without the sentences, to keep with the job. */
function factsIn(text) {
  const { citizen, opt, verify, degree, language, travel, moving } = detailsIn(text);
  return { citizenOnly: citizen !== "", opt: opt.value, verify: verify !== "", degree: degree.value, language: language.value, travel: travel.value, moving: moving.value };
}
/** Nobody can apply anymore, and the page says so. */
const isClosed = (text) => /\b(no longer (accepting applications|available|open|active|posted)|\b(this|that|the) (position|job|role|posting|requisition)( you are looking for)? (has been|is|was) (now )?(filled|closed|removed|expired|no longer)|this job (has )?(expired|closed))\b/i.test(text.slice(0, 1_500));

const HEADINGS = [/\b(requirements?|qualifications?|what (you'll|you will) (need|bring)|who you are|must[- ]haves?)\b/i, /\b(responsibilit\w+|duties|what (you'll|you will) do|you will|job (summary|description)|about (the|this) (role|job|position|team))\b/i, /\b(experience|skills)\b/i];
const AFTER = /\n\s*(similar jobs|related jobs|recommended jobs|other jobs|more jobs|jobs you may|people also viewed|cookie (preferences|settings|policy)|privacy policy|©|join our talent)/i;
const wordsOf = (text) => new Set(text.toLowerCase().match(/[\p{L}\d+#]{2,}/gu) ?? []);
/** Where the title stands on the page. A list often calls the job a little different than its page. */
function titleIn(text, title) {
  const low = text.toLowerCase();
  const name = title.toLowerCase().replace(/\s*[([].*$/, "").trim();
  for (const short of [name, name.replace(/[\s,–-]+(\d|i{1,3}|iv|v)$/, ""), name.split(/\s*[,–|]\s*|\s+-\s+/)[0]]) {
    const at = short.length > 3 ? low.indexOf(short) : -1;
    if (at >= 0) return at + short.length;
  }
  const wanted = wordsOf(name);
  let at = 0;
  for (const line of text.split("\n")) {
    at += line.length + 1;
    const said = wordsOf(line);
    if (line.length < 150 && wanted.size > 1 && [...wanted].filter((word) => said.has(word)).length >= Math.max(2, wanted.size * 0.6)) return at;
  }
  return -1;
}
/** The job in the text of a whole page, without its menu and the other jobs below. Null if it isn't there. */
function postingFrom(text, title) {
  const at = titleIn(text, title);
  const rest = text.slice(Math.max(0, at));
  const end = rest.slice(400).search(AFTER);
  const words = (end < 0 ? rest : rest.slice(0, end + 400)).trim();
  // Without the title, more has to look like a job.
  return words.length >= 500 && HEADINGS.filter((pattern) => pattern.test(words)).length >= (at < 0 ? 3 : 1) ? words : null;
}

module.exports = { detailsIn, factsIn, isClosed, noDots, postingFrom, LEVELS };
