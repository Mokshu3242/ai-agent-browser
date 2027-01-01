// The Jobs helper by voice or chat: which job is meant, what to answer, and what to
// offer next. Answers are short, because they are read out loud.
//
// All of this happens on the laptop. An application is only ever filled in from here.
// Sending it needs a yes on its own card.

const { bestMatch, isTypoOf, readCommand, readJobWords, stageIn, JOB_COMMANDS } = require("./commands.cjs");
const { filtersFrom } = require("./job-facts.cjs");

const OFFER_MS = 3 * 60_000;
const LIMITS = { said: 3, word: 90, ref: 200 };
const PLACES = {
  first: 0, "1st": 0, one: 0, top: 0, best: 0, second: 1, "2nd": 1, two: 1, third: 2, "3rd": 2, three: 2, fourth: 3, "4th": 3, four: 3,
  fifth: 4, "5th": 4, five: 4, sixth: 5, "6th": 5, seventh: 6, "7th": 6, eighth: 7, ninth: 8, tenth: 9,
};
const YES = /^(?:(?:yes|yeah|yep|yup|ok|okay|sure|please|go ahead|do it|do that|go for it|sounds good|absolutely|definitely|of course|why not)[\s,.!]*(?:please|thanks|now)?[\s,.!]*)+$/i;
const NO = /^(?:no|nope|nah|not now|not yet|never ?mind|no thanks|no thank you|later|leave it|none|neither)[\s,.!]*(?:thanks|thank you)?[.!]*$/i;
/** Says nothing about which job. */
const EMPTY_WORDS = new Set("a an the my in to for at with of on and that this it is job jobs role position opening posting listing match one company page application".split(" "));
const SAME = { ml: "machine learning", swe: "software engineer", sde: "software", dev: "developer", fullstack: "full stack" };
const THIS = /^(?:the )?(?:it|job|role|position|posting|listing|this|that|they|them|these|same|current|here|this here|(?:this|that|same|current) (?:one|job|role|position|opening|posting|listing|match|company))?$/i;

const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
const cut = (text, most = LIMITS.word) => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, "")}...`);
const and = (list, word = "and") => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} ${word} ${list.at(-1)}`);
/** A name that is quick to say. "Engineer, ML (m/f/d) - Boston" has a lot that nobody says. */
const titleOf = ({ title }) => cut(title.replace(/\s*[([][^)\]]*[)\]]/g, "").replace(/\s+[-|–—]\s+.*$/, "").trim() || title, 60);
const nameOf = (job) => `${titleOf(job)} at ${job.company}`;
const fitOf = (job) => job.closer?.fit ?? job.points;
const partsOf = (words) => String(words).toLowerCase().split(/[^\p{L}\p{N}+#]+/u).flatMap((part) => (SAME[part] ?? part).split(" ")).filter((part) => part && !EMPTY_WORDS.has(part));

/** How many of the words a job has. Typos only count when nothing fits without them. */
function hitsIn(job, parts, { typos = false } = {}) {
  const own = `${job.title} ${job.company}`.toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);
  const joined = job.company.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return parts.filter((part, index) =>
    own.some((word) => (part.length > 1 ? word.startsWith(part) : word === part) || (typos && isTypoOf(part, word))) ||
    // "open ai" is OpenAI.
    [parts[index - 1], parts[index + 1]].some((other, side) => other && joined.startsWith(side === 0 ? other + part : part + other)),
  ).length;
}

/**
 * Which jobs the words can mean.
 * @returns {{ jobs: object[], isNear?: boolean, isNamed: boolean }} One is clear, more need a
 *   question. `isNear` says that only some of the words fit.
 */
function whichJobs(words, { all, listed, current }) {
  const ref = String(words).trim().replace(/^["']|["']$/g, "").replace(/[.!?]+$/, "");
  if (THIS.test(ref)) return { jobs: current ? [current] : all.length === 1 ? all : [], isNamed: false };
  const low = ref.toLowerCase().replace(/^(?:number|no\.?|#|job|the job) ?(?=\w+$)/, "");
  const place = low.match(/\b(first|1st|top|best|second|2nd|third|3rd|fourth|4th|fifth|5th|sixth|6th|seventh|7th|eighth|ninth|tenth|last)\b/)?.[1] ?? (/^(?:one|two|three|four|five)$/.test(low) ? low : "");
  const digit = /^(\d{1,2})$/.exec(low)?.[1];
  const parts = partsOf(place ? low.replace(place, " ") : low);
  if (digit) return { jobs: [listed[digit - 1]].filter(Boolean), isNamed: false };
  if (parts.length === 0) return place ? { jobs: [place === "last" ? listed.at(-1) : place === "best" || place === "top" ? all[0] : listed[PLACES[place]]].filter(Boolean), isNamed: false } : { jobs: [], isNamed: false };

  for (const typos of [false, true]) {
    const scored = all.map((job) => ({ job, hits: hitsIn(job, parts, { typos }) })).filter(({ hits }) => hits > 0);
    if (scored.length === 0) continue;
    const most = Math.max(...scored.map(({ hits }) => hits));
    const isNear = most < parts.length;
    if (isNear && !typos) continue;
    if (isNear && most < parts.length / 2) return { jobs: [], isNamed: true };
    let jobs = scored.filter(({ hits }) => hits === most).map(({ job }) => job);
    if (place) jobs = [place === "last" ? jobs.at(-1) : jobs[PLACES[place]]].filter(Boolean);
    // "The Stripe job", while they talk about one at Stripe.
    else if (current && jobs.some(({ id }) => id === current.id)) jobs = [current];
    return { jobs, isNear, isNamed: true };
  }
  return { jobs: [], isNamed: true };
}

const ALL = { modes: ["remote", "hybrid", "office"], levels: ["intern", "entry", "mid", "senior", "lead"], kinds: ["full", "part", "contract", "intern"] };
/** The filters in the words, with what they don't want turned around. */
function filtersIn(said) {
  const low = said.toLowerCase();
  if (/\b(clear|reset|remove|drop)\b.*\bfilters?\b|^show(?: me)? (?:all|everything)/.test(low)) return filtersFrom("clear the filters");
  const not = /\b(?:no|not|without|hide|exclude|except|isn't|aren't|don't)\b(?: (?:need|want|require|any|the|a|at|in|ask|asking|for|show|me))* (.+)/.exec(low);
  const unwanted = not && !/\bfilters?\b/.test(not[1]) ? filtersFrom(not[1]) : null;
  const found = { ...filtersFrom(unwanted ? low.replace(not[0], "") : low) };
  for (const [name, all] of Object.entries(ALL)) if (unwanted?.[name]) found[name] = all.filter((item) => !unwanted[name].includes(item));
  // "Hide those without sponsorship" and "no sponsorship needed" aren't the same.
  if (unwanted?.visa) found.visa = /\bhide\b.*\b(?:without|no|don't|not)\b/.test(low) ? "yes" : "any";
  if (unwanted?.citizen) found.citizen = "not-need";
  // Nobody wants less of these, so "no relocation" asks for nothing.
  for (const name of ["onlyMoving", "onlyVerify", "degree"]) if (unwanted?.[name]) delete found[name];
  if (unwanted?.opt) found.opt = "not-no";
  if (not && /\btravel/.test(not[1])) found.hideTravel = true;
  if (not && /clearance/.test(not[1])) found.hideClearance = true;
  if (not && /agenc|recruiter/.test(not[1])) found.hideAgencies = true;
  if (/\bnew ones\b|\bonly (?:the )?new\b/.test(low)) found.onlyNew = true;
  const years = /\b(\d{1,2})\s*(?:years|yrs)\b/.exec(low);
  if (years) found.years = Math.max(1, Number(years[1]));
  if (/\b(newest|latest|date|recent)\b/.test(low) && !found.posted) found.sort = "new";
  if (/\bby (?:the )?(?:pay|salary|money)\b|\bpaid (?:first|ones)\b|\bpays (?:the )?(?:most|best)\b/.test(low)) found.sort = "pay";
  if (/\bby (?:the )?(?:fit|match|score)\b|\bbest (?:fit|match\w*) first\b/.test(low)) found.sort = "fit";
  return Object.keys(found).length > 0 ? found : null;
}
/** "New York" from "only the ones in New York". */
const placeIn = (said) => /\b(?:in|near|around|from) (?:the )?([\p{L}][\p{L} .'-]{1,40}?)(?=$|,| (?:with|that|for|over|under|from|paying|only|please|and|or|this|last)\b)/iu.exec(said)?.[1]?.trim() ?? "";
const NOT_A_PLACE = /^(?:this|last|the|past|person|office|an office|total|general|my|your|it|them|tech|ai|ml|software|today|yesterday|\w+ (?:week|month))\b/i;

const companyIn = (said) => /\bat (?!least)([\p{L}\p{N}][\p{L}\p{N} .&'-]{1,40}?)(?=$|,| (?:in|with|that|for|near)\b)/iu.exec(said)?.[1]?.trim() ?? "";

/** What to look for, from "remote machine learning jobs in Boston at Acme". */
function searchIn(words) {
  const place = placeIn(words);
  const company = companyIn(words);
  const kind = words
    .replace(/\b(?:in|near|around|from) (?:the )?.*$/i, "")
    .replace(/\bat (?!least).*$/i, "")
    .replace(/\b(?:that|which|with|who|paying|over|above|under|without|posted)\b.*$/i, "")
    .replace(/\b(?:jobs?|roles?|positions?|openings?|work)\b/gi, " ")
    .replace(/\bnew grad(?:uate)?\b/gi, " ")
    .replace(/\b(?:some|any|a|an|the|more|new|good|like|similar to|as|for me|only|just|my|remote|hybrid|on-?site|entry[- ]level|full[- ]time|part[- ]time|for|me|fit|nice|great|other)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { kind: /[\p{L}]/u.test(kind) ? kind.slice(0, 80) : "", place: NOT_A_PLACE.test(place) ? "" : place, company };
}

/** Facts that have a field of their own in About you. The first group is the value. */
const FACTS = [
  ["sponsorship", /\bi (?:do not|don't|won't|will not|never|no longer) (?:need|require|want)(?: \w+){0,2} sponsor/i, () => "No"],
  ["sponsorship", /\bi(?:'ll| will| would| might| may)? (?:also )?(?:need|require)(?: \w+){0,3} sponsor/i, () => "Yes"],
  ["visa", /\bi(?:'m| am| have)(?: currently)?(?: here)?(?: on| in)? (?:an? |the |my )?((?:f-?1|j-?1|h-?1b|o-?1|l-?1|stem opt|opt|cpt|green card|permanent resident|us citizen|u\.s\. citizen)\b.{0,40})/i],
  ["authorized", /\bi(?:'m| am)(?: legally)? (not )?(?:allowed|authorized|authorised|eligible) to work\b/i, (found) => (found[1] ? "No" : "Yes")],
  ["start", /\bi can(?: only)? (?:start|begin|join)(?: work(?:ing)?)?(?: a job)? (.{3,60})/i],
  ["start", /\bmy (?:start date|earliest start(?: date)?|availability) (?:is|starts?) (.{3,60})/i],
  ["pay", /\bmy (?:salary|pay|expected salary|expected pay|salary expectation|pay expectation|desired salary)(?: expectations?)? (?:is|are) (.{2,60})/i],
  ["pay", /\bi (?:want|expect)(?: to (?:earn|make|get))?(?: at least| about| around)? (\$? ?\d[\d,.]* ?(?:k|thousand|dollars)?.{0,30})/i],
  ["relocate", /\bi(?:'m| am| would| will| can|'d)? ?(not|never|can't|won't)?(?: be)? ?(?:willing to |happy to |open to |ready to )?(?:relocate|relocating|move for (?:a|the) job)/i, (found, all) => (/\b(not|never|can't|won't|wouldn't|don't)\b/i.test(all) ? "No" : "Yes")],
  ["name", /\bmy (?:full |legal )?name is ([\p{L}][\p{L}'. -]{2,60})$/iu],
  ["email", /\bmy e-?mail(?: address)? is (.+)/i, (found) => spokenEmail(found[1])],
  ["phone", /\bmy (?:phone|mobile|cell|phone number|mobile number|cell number)(?: number)? is ([\d+(][\d ()+.-]{6,24})/i],
  ["linkedin", /\bmy linkedin(?: profile| page| link)? is (\S*linkedin\.com\/\S+)/i],
  ["github", /\bmy github(?: profile| page| link)? is (\S*github\.com\/\S+)/i],
  ["website", /\bmy (?:website|portfolio)(?: link)? is (\S+\.\S+)/i],
  ["address", /\bmy (?:home |street |mailing )?address is (.{5,120})/i],
  ["city", /\bi live in ([\p{L}][\p{L} .'-]{1,40})(?=$|,)/iu],
  ["graduation", /\bi (?:will |'ll )?(?:graduated?|am graduating|finish(?:ed)? my (?:degree|master'?s|studies)) (?:in |on )?(.*\d{4})/i],
  ["gpa", /\bmy gpa is (\d(?:\.\d+)?)/i],
  ["school", /\bi (?:study|studied) at ([\p{L}][\p{L} .'&-]{2,80})/iu],
  ["pronouns", /\bmy pronouns are ([\p{L}/ ]{3,30})/iu],
];
/** What makes a note one for applications, and not for the browser as a whole. */
const FOR_JOBS = /\b(sponsor\w*|visa|h-?1b|opt|cpt|f-?1|work permit|authori[sz]ed to work|green card|relocat\w*|salary|resume|résumé|cover letters?|linkedin|github|gpa|graduat\w*|degree|notice period|start (?:work|date|in|on)|job|jobs|interviews?|applications?|employer|recruiters?|internship|years of experience)\b|\bmy (?:phone|e-?mail|address|full name|legal name|name is|pronouns)\b/i;
const NEVER_KEPT = /\b(password|passcode|pin (?:is|code)|ssn|social security|cvv|cvc|card number|bank account)\b|(?:\d[ -]?){13,19}/i;
const spokenEmail = (text) => {
  const mail = String(text).trim().toLowerCase().replace(/[.!]+$/, "").replace(/\s+at\s+/g, "@").replace(/\s+dot\s+/g, ".").replace(/\s+underscore\s+/g, "_").replace(/\s+(?:dash|hyphen)\s+/g, "-").replace(/\s+/g, "");
  return /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(mail) ? mail : "";
};
const factIn = (words) => {
  for (const [id, pattern, read = (found) => found[1]] of FACTS) {
    const found = pattern.exec(words);
    const value = found && String(read(found, words)).trim().replace(/[.!]+$/, "");
    if (value) return { id, value };
  }
  return null;
};
const NAMES_OF_FIELDS = [
  [/phone/i, "phone"], [/e-?mail/i, "email"], [/linkedin/i, "linkedin"], [/github/i, "github"], [/website|portfolio/i, "website"], [/address/i, "address"],
  [/sponsor/i, "sponsorship"], [/visa/i, "visa"], [/gpa/i, "gpa"], [/salary|pay/i, "pay"], [/start/i, "start"], [/degree/i, "degree"], [/school/i, "school"],
  [/major/i, "major"], [/graduat/i, "graduation"], [/relocat|move/i, "relocate"], [/pronoun/i, "pronouns"], [/\bname\b/i, "name"], [/city|live/i, "city"],
];
const SAID_AS = {
  name: "your name", email: "your e-mail", phone: "your phone", linkedin: "your LinkedIn", github: "your GitHub", website: "your website", address: "your address", city: "your city",
  sponsorship: "that you need sponsorship", visa: "your visa", gpa: "your GPA", pay: "the pay you expect", start: "when you can start", degree: "your degree", school: "your school",
  major: "your field", graduation: "your graduation date", relocate: "whether you would move", pronouns: "your pronouns", authorized: "whether you may work in the US",
};
/** What an application can't go without, and how to ask for it. */
const NEEDED = [
  ["name", "What is your full name?", (said) => /^(?:(?:it's|it is|my name is|i'm|i am) )?([\p{L}][\p{L}'.-]*(?: [\p{L}][\p{L}'.-]*){1,5})$/iu.exec(said.trim().replace(/[.!]+$/, ""))?.[1] ?? ""],
  ["email", "What e-mail address should they write to?", (said) => spokenEmail(said.replace(/^(?:it's|it is|my e-?mail(?: address)? is)\s+/i, ""))],
];

const STAGE_SAID = { saved: "saved", filled: "filled in, but not sent", applied: "applied", interview: "at the interview stage", offer: "an offer", closed: "closed" };
const MODE_SAID = { remote: "remote", hybrid: "hybrid", office: "in the office" };
const LEVEL_SAID = { intern: "an internship", entry: "entry level", mid: "mid level", senior: "senior", lead: "a lead role" };
const ago = (time, now) => {
  const days = Math.floor((now - time) / 86_400_000);
  return days < 1 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};
const thousands = (value) => Math.round(value / 1000).toLocaleString("en-US");
function payOf({ facts, pay }) {
  const known = facts?.pay;
  if (!known) return pay ? `It pays ${pay}.` : "";
  const coin = { USD: "dollars", EUR: "euros", GBP: "pounds" }[known.currency] ?? known.currency;
  if (known.hourly) {
    const [from, to] = [known.min, known.max].map((year) => Math.round(year / 2080));
    return `It pays ${to > from ? `${from} to ${to}` : to} ${coin} an hour.`;
  }
  return `It pays ${known.max > known.min ? `${thousands(known.min)} to ${thousands(known.max)}` : thousands(known.max)} thousand ${coin} a year.`;
}
const visaOf = ({ facts }) => (facts?.visa === "yes" ? "They say they sponsor visas." : facts?.visa === "no" ? "They say they don't sponsor visas." : "");

/** One change in a few words. */
function sayChange({ kind, where, after, before }) {
  if (kind === "order" || kind === "skills") return cut(`${where ? `in ${cut(where, 40)}, ` : ""}${after.replace(/^./, (letter) => letter.toLowerCase())}`, 130);
  if (kind === "project") return `the project ${cut(after, 50)} instead of ${cut(before, 50)}`;
  return `${where ? `in ${cut(where, 40)}, ` : ""}it says now: ${cut(after, 110)}`;
}

/**
 * @param {object} input
 * @param {object} input.jobs See jobs.cjs.
 * @param {object} input.browser What main.cjs can do. `front`, `apply`, `open`, `savePdf`,
 *   `showJob`, which opens a job on the Jobs screen, or its list for "",
 *   `lookCloser` and `tell`, which says something later by itself.
 * @param {(texts: string[]) => void} input.keep These must not go to a cloud model.
 */
const parseHost = (url) => (URL.canParse(url) ? new URL(url).host.replace(/^www\./, "") : "");
function createJobTalk({ jobs, browser, keep, now = Date.now }) {
  /** The jobs that were read out last, in that order, and the one the talk is about. */
  let listed = [];
  let currentId = "";
  let openInUi = "";
  /** The changes that were read out, so "the third one" stays the third one. */
  let changes = { jobId: "", ids: [] };
  /** A question that waits for its answer: one of some jobs, a yes, or something about them. */
  let waiting = null;
  let wasJobs = false;
  let turns = 0;
  /** Job ids that a model writes for right now. */
  const making = new Set();

  const list = () => jobs.list();
  const inList = (all) => {
    const found = all.filter((job) => !job.stage);
    return found.length > 0 ? found : all;
  };
  async function spot() {
    const all = await list();
    const known = new Map(all.map((job) => [job.id, job]));
    const page = browser.front()?.url;
    const onPage = page ? all.find(({ url }) => url && url.split(/[?#]/)[0] === page.split(/[?#]/)[0]) : null;
    const shown = listed.map((id) => known.get(id)).filter(Boolean);
    return { all, listed: shown.length > 0 ? shown : inList(all), current: onPage ?? known.get(currentId) ?? null };
  }
  /** Whether "tell me more" can mean a job right now. */
  const isAboutJobs = async () => {
    const front = browser.front();
    if (front?.screen === "jobs") return true;
    if (wasJobs) return true;
    return Boolean(front?.url && currentId && (await spot()).current?.url?.split(/[?#]/)[0] === front.url.split(/[?#]/)[0]);
  };
  function talkAbout(job) {
    currentId = job.id;
    // A page that they look at stays in front.
    if (!browser.front()?.url) browser.showJob(job.id);
  }
  /** The list goes on the screen, and "it" is the job that is named. */
  function showList(job) {
    if (job) currentId = job.id;
    browser.showJob("");
  }
  const offer = (command, job, extra = {}) => (waiting = { kind: "yes", command, id: job?.id ?? "", at: now(), ...extra });

  function askWhich(options, { command, with: about, said }) {
    waiting = { kind: "job", command, about, said, ids: options.map(({ id }) => id), at: now() };
    listed = options.map(({ id }) => id);
    const company = options[0].company;
    const isOneCompany = options.every((job) => job.company === company);
    const names = options.slice(0, LIMITS.said).map(isOneCompany ? titleOf : nameOf);
    // Two with the same name are told apart by the place.
    const labels = new Set(names).size === names.length ? names : options.slice(0, LIMITS.said).map((job, index) => `${names[index]}${job.place ? ` in ${cut(job.place, 30)}` : ""}`);
    return {
      say: `${options.length > LIMITS.said ? `There are ${options.length}. ` : ""}Which one${isOneCompany ? ` at ${company}` : ""}: ${and(labels, "or")}?`,
      ideas: options.slice(0, LIMITS.said).map((_job, index) => ["The first one", "The second one", "The third one"][index]),
    };
  }

  const NO_JOBS = { say: "There are no jobs on your list yet. What kind of job do you want, and where?", ideas: ["Find jobs"] };

  /** Picks the job, or gives back what to say instead. */
  async function pick(input, { from = (all) => all, isLoose = false } = {}) {
    const where = await spot();
    if (input.id) {
      const job = where.all.find(({ id }) => id === input.id);
      return job ? { job } : { answer: { say: "That job isn't on your list anymore." } };
    }
    if (where.all.length === 0) return { answer: isLoose ? null : NO_JOBS };
    const wanted = from(where.all);
    const pool = wanted.length > 0 ? wanted : where.all;
    let found = whichJobs(input.with, { all: pool, listed: where.listed, current: where.current });
    // Not one that is left, but maybe one that is done.
    if (found.jobs.length === 0 && pool !== where.all) found = whichJobs(input.with, { ...where });
    if (found.jobs.length === 1 && !found.isNear) return { job: found.jobs[0], isNamed: found.isNamed };
    if (found.jobs.length > 1 && !found.isNear) return { answer: askWhich(found.jobs, input), isNamed: true };
    if (isLoose) return { answer: null, isNamed: found.isNamed };
    if (found.isNear) {
      const [job] = found.jobs;
      if (found.jobs.length > 1) return { answer: askWhich(found.jobs, input) };
      offer(input.command, job, { about: input.with, said: input.said });
      return { answer: { say: `I don't see exactly that. Do you mean ${nameOf(job)}?`, ideas: ["Yes", "Read the list"] } };
    }
    if (found.isNamed) return { answer: { say: `I don't see ${cut(input.with.replace(/^the /i, ""), 50)} on your list. Tell me the company, or say "read the list".`, ideas: ["Read the list", "Clear the filters"] } };
    const top = where.listed.slice(0, LIMITS.said);
    return { answer: askWhich(top.length > 0 ? top : where.all.slice(0, LIMITS.said), input) };
  }

  /** What to offer after talking about a job, and the question that goes with it. */
  function nextStep(job, resumes = 1) {
    if (["applied", "interview", "offer", "closed"].includes(job.stage)) return { ask: "", ideas: ["Which did I apply to", "Show the next one"] };
    if (!job.resume && resumes > 0) {
      offer("make_resume", job);
      return { ask: " Shall I make your résumé for it?", ideas: ["Make my résumé for it", "Apply to it", "Show the next one"] };
    }
    offer("apply_job", job);
    return { ask: " Shall I fill in the application?", ideas: ["Apply to it", "Show the next one", "Not interested"] };
  }

  /** The start of the list, read out. */
  async function readOut() {
    const all = inList(await list());
    showList(all[0]);
    if (all.length === 0) return NO_JOBS;
    listed = all.map(({ id }) => id);
    const top = all.slice(0, LIMITS.said).map(nameOf);
    return {
      say: `${all.length === 1 ? `There is one: ${top[0]}.` : `The top ${top.length} are ${and(top)}.`} Which one do you want to hear about?`,
      ideas: ["Tell me about the first one", "Show the next one", "Only remote"],
    };
  }

  function tellAbout(job) {
    const facts = job.facts ?? {};
    const what = [MODE_SAID[facts.mode], LEVEL_SAID[facts.level], facts.years > 0 && `${facts.years} or more years of experience`].filter(Boolean);
    return [
      `${nameOf(job)}${job.place && facts.mode !== "remote" ? `, in ${cut(job.place, 50)}` : ""}.`,
      what.length > 0 && `It's ${and(what)}.`,
      payOf(job),
      visaOf(job),
      job.isGone && "It isn't on their list anymore, so it may be closed.",
      fitOf(job) !== undefined && `It fits ${fitOf(job)} of 100.`,
    ].filter(Boolean).join(" ");
  }

  /** What only one part of a job was asked for. */
  function answerAbout(job, said) {
    const facts = job.facts ?? {};
    const it = nameOf(job);
    if (/\b(pay|pays|salary|how much)\b/i.test(said)) return payOf(job) || `The posting for ${it} doesn't say what it pays.`;
    if (/\b(sponsor\w*|visa|h-?1b)\b/i.test(said)) return visaOf(job) || `The posting for ${it} doesn't say anything about visas.`;
    if (/\b(remote|hybrid|on ?site|office|where|located)\b/i.test(said)) return facts.mode || job.place ? `It's ${and([MODE_SAID[facts.mode], job.place && `in ${cut(job.place, 60)}`].filter(Boolean), "and")}.` : "The posting doesn't say where it is.";
    if (/\byears\b/i.test(said)) return facts.years !== null && facts.years !== undefined ? `It asks for ${count(facts.years, "year")} of experience.` : "The posting doesn't say how many years.";
    if (/\b(still (?:open|there|up|online)|closed|available)\b/i.test(said)) return job.isGone ? `${it} isn't on their list anymore, so it may be closed.` : `${it} was still on their list when I last looked.`;
    if (/\b(posted|how old|when)\b/i.test(said)) return job.time ? `It was posted ${ago(job.time, now())}.` : "The posting doesn't say when it went up.";
    if (/\b(level|full[- ]time|part[- ]time)\b/i.test(said)) return facts.level || facts.kind ? `It's ${and([LEVEL_SAID[facts.level], { full: "full time", part: "part time", contract: "a contract", intern: "an internship" }[facts.kind]].filter(Boolean))}.` : "The posting doesn't say.";
    return "";
  }

  /** Does slow work, and tells how it went when it is done. */
  function later(job, work) {
    const turn = turns;
    making.add(job.id);
    void work()
      .catch((error) => ({ say: `That didn't work for ${nameOf(job)}. ${error.message}` }))
      .then((done) => {
        making.delete(job.id);
        // They stopped it.
        if (!done) return;
        const { say, ideas = [], next = null } = done;
        // "Yes" may answer something else by now.
        if (next && turn === turns) offer(next, job);
        keep([say]);
        browser.tell({ text: say, ideas });
      });
  }

  /** Asks for what an application needs, one question at a time. Null when all is there. */
  function askMissing(person, job) {
    const missing = NEEDED.find(([field]) => !person[field]);
    if (!missing) return null;
    waiting = { kind: "field", field: missing[0], id: job.id, at: now() };
    return { say: `${missing[1]} I keep it on this laptop.`, ideas: [] };
  }

  async function addFact({ id, value }, note) {
    const { person } = await jobs.get();
    const kept = `${person.notes ?? ""}`.trim();
    const lines = kept ? kept.split("\n") : [];
    const isNew = note && !lines.some((line) => line.toLowerCase() === note.toLowerCase());
    // What was said before about the same thing is old now.
    const others = lines.filter((line) => !id || factIn(line)?.id !== id);
    const notes = isNew ? [...others, note].join("\n") : kept;
    if (notes.length > 2_000) return { say: "My notes about you are full. Remove some in About you first." };
    await jobs.setAbout({ person: { ...(id && { [id]: value }), ...(isNew && { notes }) } });
    return null;
  }

  const work = {
    async find_jobs({ with: raw, said }) {
      showList();
      let words = raw;
      const like = /\b(?:like|similar to) (.+)$/i.exec(raw)?.[1];
      if (like) {
        const { all, listed: shown, current } = await spot();
        const found = whichJobs(like, { all, listed: shown, current });
        if (found.jobs.length === 1 && !found.isNear) words = titleOf(found.jobs[0]).replace(/\b(?:senior|staff|principal|lead|sr|junior|jr)\b\.?/gi, "").replace(/,.*$/, "").trim();
        else if (THIS.test(like)) return askWhich(shown.slice(0, LIMITS.said), { command: "find_jobs", with: raw, said });
      }
      const { kind, place, company } = searchIn(words);
      const filters = filtersIn(raw);
      if (!kind && !(await jobs.isReady())) return { say: "What kind of job do you want, and where? You can also add your résumé on this screen.", ideas: ["Find software engineer jobs", "Find machine learning jobs"] };
      if (place) {
        const { wishes } = await jobs.get();
        if (!wishes.places.toLowerCase().includes(place.toLowerCase())) await jobs.setAbout({ wishes: { places: [place, wishes.places].filter(Boolean).join(", ") } });
      }
      let found = await jobs.look(kind);
      if (filters || company) found = await jobs.setFilters({ ...filters, ...(company && { words: company }) });
      browser.lookCloser();
      const { best } = await jobs.summary();
      if (!best) {
        return company
          ? { say: `I see nothing at ${company}. Open its careers page and say "add this company", then I look there too.`, ideas: ["Clear the filters"] }
          : { say: "I found nothing that fits right now. Try another job title, or take the filters off.", ideas: ["Clear the filters", "Which sources do you use"] };
      }
      listed = inList(await list()).map(({ id }) => id);
      showList(best);
      offer("tell_job", best);
      return { say: `I found ${count(found, "job")}. The best match is ${nameOf(best)}, with ${fitOf(best)} of 100. Want to hear about it?`, ideas: ["Tell me about it", "Why does it fit", "Show the next one"] };
    },

    async google_jobs({ with: raw }) {
      const words = String(raw ?? "").replace(/\b(?:please |can you |go )?(?:on |to |in |using |with |from |use )?google\b(?: search)?/gi, " ").replace(/\b(?:find|search|look|get|and|to|me)\b(?: for)?/gi, " ").replace(/^\s*for\b/i, "").replace(/\s+/g, " ").trim();
      const { kind, place } = searchIn(words);
      if (!kind && !(await jobs.isReady())) return { say: "What kind of job do you want, and where?", ideas: ["Search Google for software engineer jobs"] };
      const { added, known } = await browser.searchGoogle({ title: kind, place });
      if (added === 0) return { say: known > 0 ? "I had all of those already. Go to the next page on Google and say it again, then I read that one too." : "I saw nothing on Google that fits. Try another job title.", ideas: ["Show my jobs"] };
      const all = inList(await list());
      listed = all.map(({ id }) => id);
      showList(all[0]);
      return { say: `I added ${count(added, "job")} from Google to your matches.`, ideas: ["What did you find", "Only new ones"] };
    },

    async filter_jobs({ said, with: words, isLoose }) {
      let filters = filtersIn(said) ?? (words && filtersIn(words));
      const place = placeIn(said);
      if (place && !NOT_A_PLACE.test(place)) filters = { ...filters, words: place };
      else if (companyIn(said)) filters = { ...filters, words: companyIn(said) };
      if (!filters) return isLoose ? null : { say: "What should the jobs be like? Say something like remote, entry level, over 100k or from this week.", ideas: ["Only remote", "Only from this week", "With sponsorship"] };
      const left = await jobs.setFilters(filters);
      const all = inList(await list());
      showList(all[0]);
      if (left === 0 && (await jobs.summary()).ids.length === 0) return NO_JOBS;
      if (left === 0) {
        offer("filter_jobs", null, { said: "clear the filters" });
        return { say: "No job fits that. Shall I clear the filters?", ideas: ["Clear the filters"] };
      }
      listed = all.map(({ id }) => id);
      offer("tell_job", all[0]);
      return { say: `${count(left, "job")} fit${left === 1 ? "s" : ""}. The first is ${nameOf(all[0])}. Want to hear about it?`, ideas: ["Tell me about it", "Show the next one", "Clear the filters"] };
    },

    list_jobs: () => readOut(),

    async next_job() {
      return step(1);
    },
    async previous_job() {
      return step(-1);
    },

    async tell_job(input) {
      const { job, answer } = await pick(input);
      if (!job) return answer;
      talkAbout(job);
      const part = answerAbout(job, input.said);
      if (part) return { say: part, ideas: ["Tell me about it", "Why does it fit", "Apply to it"] };
      const next = nextStep(job, (await jobs.get()).resumes.length);
      return { say: `${tellAbout(job)}${job.stage && job.stage !== "saved" ? ` You have it as ${STAGE_SAID[job.stage]}.` : ""}${next.ask}`, ideas: ["Why does it fit", ...next.ideas].slice(0, 3) };
    },

    async why_job(input) {
      const { job, answer } = await pick(input);
      if (!job) return answer;
      talkAbout(job);
      const why = (job.why ?? []).map((item) => item.replace(/^./, (letter) => letter.toLowerCase()));
      const fit = fitOf(job);
      const { good, missing } = job.closer ?? {};
      const next = nextStep(job, (await jobs.get()).resumes.length);
      const reasons = [
        fit !== undefined && `${nameOf(job)} fits ${fit} of 100.`,
        good ? `${good.replace(/[.\s]+$/, "")}.` : why.length > 0 && `${and(why).replace(/^./, (letter) => letter.toUpperCase())}.`,
        missing ? `What's missing: ${missing.replace(/[.\s]+$/, "")}.` : job.resume?.gaps?.length > 0 && `It also asks for ${and(job.resume.gaps.slice(0, 3))}, and that isn't in your résumé.`,
      ].filter(Boolean);
      return { say: `${reasons.join(" ") || "I haven't compared it with your résumé yet."}${next.ask}`, ideas: next.ideas };
    },

    async compare_jobs(input) {
      const where = await spot();
      if (where.all.length === 0) return NO_JOBS;
      const parts = String(input.with).split(/\s*\|\s*/).filter(Boolean).slice(0, 2);
      const two = [];
      for (const about of parts) {
        const found = whichJobs(about, where);
        if (found.jobs.length !== 1 || found.isNear) return { say: `I'm not sure which job "${cut(about, 40)}" is. Say it with the company, or as the first and the second one.`, ideas: ["Compare the first two", "Read the list"] };
        two.push(found.jobs[0]);
      }
      const [a, b] = two;
      if (!b || a.id === b.id) return { say: "Which two jobs? Say it like: compare the first and the second one.", ideas: ["Compare the first two"] };
      const names = a.company === b.company ? [titleOf(a), titleOf(b)] : [a.company, b.company];
      const [x, y] = names[0] === names[1] ? ["The first", "the second"] : names;
      const sides = (one, other) => one && other && one !== other && `${x}: ${one}. ${y.replace(/^./, (letter) => letter.toUpperCase())}: ${other}.`;
      const fits = [fitOf(a), fitOf(b)];
      const money = ({ facts }) => (facts?.pay ? payOf({ facts }).replace(/^It pays |\.$/g, "") : "pay not given");
      const visa = ({ facts }) => (facts?.visa === "yes" ? "sponsors visas" : facts?.visa === "no" ? "doesn't sponsor visas" : "says nothing about visas");
      const isClose = Math.abs(fits[0] - fits[1]) < 4;
      const better = fits[0] >= fits[1] ? a : b;
      listed = [a.id, b.id];
      currentId = better.id;
      const lines = [
        fits.every((fit) => fit !== undefined) && (isClose ? `Both fit you about the same, ${fits[0]} and ${fits[1]} of 100.` : `${better === a ? x : y.replace(/^./, (letter) => letter.toUpperCase())} fits you better, ${Math.max(...fits)} against ${Math.min(...fits)} of 100.`),
        (a.facts?.pay || b.facts?.pay) && sides(money(a), money(b)),
        sides([MODE_SAID[a.facts?.mode], cut(a.place ?? "", 40)].filter(Boolean).join(", "), [MODE_SAID[b.facts?.mode], cut(b.place ?? "", 40)].filter(Boolean).join(", ")),
        sides(visa(a), visa(b)),
      ].filter(Boolean);
      offer("tell_job", better);
      return { say: `${lines.join(" ")} Want to hear more about ${isClose ? nameOf(better) : "the better one"}?`, ideas: ["Yes", "The first one", "The second one"] };
    },

    async open_job(input) {
      const { job, answer } = await pick(input);
      if (!job) return answer;
      currentId = job.id;
      browser.open(job.url);
      return { say: `Opening ${nameOf(job)}.`, ideas: ["Apply to it", "Make my résumé for it"] };
    },

    async make_resume(input) {
      const { job, answer } = await pick(input, { from: (all) => all.filter(({ stage }) => !["applied", "closed"].includes(stage)) });
      if (!job) return answer;
      talkAbout(job);
      if (making.size > 0) return { say: "I'm still writing the one before. I tell you when it's ready." };
      const { resumes } = await jobs.get();
      if (resumes.length === 0) return { say: "I need your own résumé first. Add it in About you on the Jobs screen, best with its Overleaf code.", ideas: [] };
      if (job.resume && !input.isAgain) {
        offer("make_resume", job, { isAgain: true });
        return { say: `You have one for ${nameOf(job)} already. Shall I make it again? That drops the changes you made to it.`, ideas: ["Yes", "What did you change", "Save the PDF"] };
      }
      later(job, async () => {
        const made = await jobs.prepare(job.id);
        if (!made) return null;
        changes = { jobId: job.id, ids: made.changes.map(({ id }) => id) };
        currentId ||= job.id;
        const better = made.fit > made.was ? ` It fits ${made.fit} of 100 now, up from ${made.was}.` : "";
        if (made.changes.length === 0) return { say: `Your résumé for ${nameOf(job)} is ready, and nothing in it changed. ${made.note || "It fit as it was."} Shall I fill in the application?`, ideas: ["Apply to it", "Save the PDF"], next: "apply_job" };
        return { say: `Your résumé for ${nameOf(job)} is ready. I made ${count(made.changes.length, "change")}, only from your own facts.${better} Want to hear what I changed?`, ideas: ["What did you change", "Save the PDF", "Apply to it"], next: "resume_changes" };
      });
      return { say: `I'm fitting your résumé to ${nameOf(job)}. It takes a little while, and I tell you when it's ready.`, ideas: [] };
    },

    async resume_changes(input) {
      const { job, answer } = await pickMade(input);
      if (!job) return answer;
      const all = job.resume.changes;
      if (all.length === 0) return { say: `I changed nothing in your résumé for ${nameOf(job)}.`, ideas: ["Save the PDF", "Apply to it"] };
      changes = { jobId: job.id, ids: all.map(({ id }) => id) };
      const numbers = ["First", "Second", "Third"];
      const told = all.slice(0, LIMITS.said).map((change, index) => (all.length === 1 ? sayChange(change).replace(/^./, (letter) => letter.toUpperCase()) : `${numbers[index]}, ${sayChange(change)}`).replace(/[.]*$/, "."));
      const more = all.length - told.length;
      return {
        say: `${count(all.length, "change")} for ${job.company}. ${told.join(" ")}${more > 0 ? ` The other ${more === 1 ? "one is" : `${more} are`} on the screen.` : ""} Say "undo the second change" if you don't like one.`,
        ideas: [all.length > 1 ? "Undo the second change" : "Undo the change", "Save the PDF", "Apply to it"],
      };
    },

    async undo_change(input) {
      const { all, current } = await spot();
      if (!current?.resume && !all.some((job) => job.resume)) return { say: "There is no change to undo.", ideas: ["Read the list"] };
      const { job, answer } = await pickMade({ ...input, with: "" });
      if (!job) return answer;
      const now_ = job.resume.changes;
      if (now_.length === 0) return { say: "There is no change left to undo.", ideas: ["Save the PDF", "Apply to it"] };
      if (changes.jobId !== job.id) changes = { jobId: job.id, ids: now_.map(({ id }) => id) };
      const words = input.with.toLowerCase();
      let ids;
      if (/\b(all|everything)\b/.test(words)) ids = now_.map(({ id }) => id);
      else {
        const places = [...words.matchAll(/\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|sixth|6th|seventh|7th|eighth|ninth|tenth|\d{1,2})\b/g)].map(([place]) => PLACES[place] ?? Number(place) - 1);
        if (/\blast\b/.test(words)) places.push(changes.ids.length - 1);
        ids = places.map((place) => changes.ids[place]);
        if (ids.some((id) => id === undefined)) return { say: `There ${changes.ids.length === 1 ? "is only one change" : `are ${changes.ids.length} changes`}. Which one?`, ideas: ["What did you change"] };
        if (ids.length === 0) {
          const about = words.replace(/\b(the|change|changes|edit|line|bullet|one|about|with|in|that|it|this|them)\b/g, " ").trim();
          const named = about ? bestMatch(now_, about, ({ where, before, after }) => `${where} ${before} ${after}`) : null;
          if (named) ids = [named.id];
          else if (now_.length === 1) ids = [now_[0].id];
          else return { say: `Which of the ${now_.length} changes? Say first, second, or all.`, ideas: ["What did you change", "Undo the first change", "Undo all changes"] };
        }
      }
      const wanted = ids.map((id) => now_.find((change) => change.id === id));
      if (wanted.length > 0 && wanted.every((change) => !change)) return { say: "That one is undone already.", ideas: ["What did you change"] };
      const able = [...new Set(wanted.filter(Boolean))];
      const inResume = async () => (await list()).find(({ id }) => id === job.id)?.resume?.changes ?? [];
      for (const change of able) {
        // Taking one back can take others with it.
        if ((await inResume()).some(({ id }) => id === change.id)) await jobs.undoChange(job.id, change.id);
      }
      const left = (await inResume()).length;
      return { say: `${able.length === 1 ? `Undone.${able[0].before && able[0].kind !== "project" ? ` That line says again: ${cut(able[0].before, 90).replace(/[.]*$/, ".")}` : ""}` : `Undone, ${count(able.length, "change")}.`} ${left === 0 ? "None is left." : `${left} ${left === 1 ? "is" : "are"} left.`}`, ideas: ["What did you change", "Save the PDF", "Apply to it"] };
    },

    async save_pdf(input) {
      const { job, answer } = await pickMade(input);
      if (!job) return answer;
      const name = await browser.savePdf(job.id);
      offer("apply_job", job);
      return { say: `Saved in your Downloads as ${name}. Shall I fill in the application for ${job.company}?`, ideas: ["Apply to it", "Show the next one"] };
    },

    async write_letter(input) {
      const { job, answer } = await pick(input);
      if (!job) return answer;
      talkAbout(job);
      if (making.size > 0) return { say: "I'm still writing the one before. I tell you when it's ready." };
      if ((await jobs.get()).resumes.length === 0) return { say: "I need your own résumé first, because I only write what is in it. Add it in About you on the Jobs screen." };
      later(job, async () => {
        await jobs.write(job.id);
        const check = (await list()).find(({ id }) => id === job.id)?.check ?? [];
        return { say: `Your letter for ${nameOf(job)} is ready on the Jobs screen.${check.length > 0 ? ` Please check ${and(check.slice(0, 3))} in it.` : ""} Shall I fill in the application?`, ideas: ["Apply to it", "Make my résumé for it"], next: "apply_job" };
      });
      return { say: `I'm writing a letter for ${nameOf(job)}. I tell you when it's ready.`, ideas: [] };
    },

    async apply_job(input) {
      if (/^(?:the )?(?:all|both|every|first (?:two|three|\d+)|top (?:two|three|\d+))\b/i.test(input.with)) {
        const { listed: [job] } = await spot();
        if (!job) return NO_JOBS;
        offer("apply_job", job);
        return { say: `I do them one at a time, so you can check each one. Shall I start with ${nameOf(job)}?`, ideas: ["Yes", "Read the list"] };
      }
      const { job, answer } = await pick(input, { from: (all) => all.filter(({ stage }) => !["applied", "interview", "offer", "closed"].includes(stage)) });
      if (!job) return answer;
      currentId = job.id;
      if (["applied", "interview", "offer"].includes(job.stage) && !input.isAgain) {
        offer("apply_job", job, { isAgain: true });
        return { say: `You applied to ${nameOf(job)} ${job.since ? ago(job.since, now()) : "already"}. Shall I fill it in once more?`, ideas: ["Yes", "Which did I apply to"] };
      }
      const missing = askMissing((await jobs.get()).person, job);
      if (missing) return missing;
      if (job.isGone && !input.isAgain) {
        offer("apply_job", job, { isAgain: true });
        return { say: `${nameOf(job)} isn't on their list anymore, so it may be closed. Shall I try anyway?`, ideas: ["Yes", "Show the next one"] };
      }
      await browser.apply(job.id);
      return { say: `I'm filling in the application for ${nameOf(job)}. I ask you when I don't know something, and I ask you before it is sent.`, ideas: [] };
    },

    async attach_resume(input) {
      const front = browser.front();
      const page = front?.url ? parseHost(front.url) : "";
      if (!page) return { say: "Open the page with the form first. Or say \"apply to\" and the company, and I fill in all of it.", ideas: ["Read the list"] };
      const { list: options } = await jobs.resumesFor({ url: front.url, title: front.title });
      if (options.length === 0) return { say: "I have no résumé to put in. Add one in Jobs, under About you.", ideas: ["Open jobs"] };
      if (!input.isAgain) {
        offer("attach_resume", null, { isAgain: true });
        return { say: `Shall I put your résumé "${options[0].label}" into the form on ${page}?`, ideas: ["Yes", "No"] };
      }
      return { say: await browser.attach(options[0].key, page), ideas: [] };
    },

    async mark_job(input) {
      const [word, ...rest] = input.with.split(",");
      const isStage = ["saved", "filled", "applied", "interview", "offer", "closed"].includes(word.trim());
      const stage = isStage ? word.trim() : stageIn(input.said);
      if (!stage) return { say: "Shall I write it down as saved, applied, interview, offer or closed?" };
      const { job, answer } = await pick({ ...input, with: isStage ? rest.join(",").trim() : input.with }, { from: (all) => all.filter((item) => item.stage !== stage && (stage === "closed" || item.stage !== "closed")) });
      if (!job) return answer;
      if (job.stage === stage) return { say: `${nameOf(job)} is marked as that already.`, ideas: ["Show the next one"] };
      const after = stage === "closed" && !job.stage ? await nextAfter(job) : null;
      await jobs.setStage(job.id, stage);
      currentId = job.id;
      if (stage === "closed") {
        if (after) offer("next_job", job, { nextId: after.id });
        return { say: `OK, I don't show ${nameOf(job)} again.${after ? ` The next one is ${nameOf(after)}. Want to hear about it?` : ""}`, ideas: after ? ["Yes", "Save it for later"] : ["Read the list"] };
      }
      const said = { saved: `Saved ${nameOf(job)}.`, applied: `${nameOf(job)} is marked as applied. Good luck!`, interview: `An interview at ${job.company}, well done! I wrote it down.`, offer: `An offer from ${job.company}, congratulations! I wrote it down.`, filled: `${nameOf(job)} is marked as filled in.` }[stage];
      return { say: said, ideas: stage === "saved" ? ["Make my résumé for it", "Apply to it", "Show the next one"] : ["Show the next one", "Which did I apply to"] };
    },

    async applied_jobs({ with: about }) {
      const stage = stageIn(about) || "applied";
      const all = (await list()).filter((job) => job.stage && (stage === "applied" ? ["applied", "interview", "offer"].includes(job.stage) : job.stage === stage)).sort((a, b) => (b.since ?? 0) - (a.since ?? 0));
      const word = { saved: "You saved", filled: "Filled in, but not sent:", applied: "You applied to", interview: "You have an interview for", offer: "You have an offer for", closed: "Closed:" }[stage];
      if (all.length === 0) return { say: { saved: "You haven't saved a job yet.", filled: "No application is waiting to be sent.", applied: "You haven't applied to any job yet.", interview: "No interviews yet.", offer: "No offers yet.", closed: "No job is closed." }[stage], ideas: ["Read the list", "Find jobs"] };
      showList(all[0]);
      listed = all.map(({ id }) => id);
      const top = all.slice(0, LIMITS.said).map((job) => `${nameOf(job)}${stage === "applied" && job.since ? ` ${ago(job.since, now())}` : ""}${stage === "applied" && job.stage !== "applied" ? `, now ${STAGE_SAID[job.stage]}` : ""}`);
      const more = all.length - top.length;
      return { say: `${word} ${all.length > 1 ? `${all.length}: ` : ""}${and(top)}.${more > 0 ? ` The other ${more === 1 ? "one is" : `${more} are`} on the Jobs screen.` : ""}`, ideas: ["Tell me about the first one", "Do I have any interviews"] };
    },

    async job_status(input) {
      const { job, answer, isNamed } = await pick(input, { from: (all) => all.filter(({ stage }) => stage), isLoose: true });
      if (!job && answer) return answer;
      if (!job) return isNamed ? { say: `No, I have no application at ${cut(input.with, 50)} on your list.`, ideas: ["Which did I apply to"] } : work.applied_jobs({ with: "applied" });
      currentId = job.id;
      if (!job.stage) return { say: `Not yet. ${nameOf(job)} is on your list. Shall I fill in the application?`, ideas: ["Apply to it", "Tell me about it"], ...(offer("apply_job", job) && {}) };
      const when = job.since ? ` since ${ago(job.since, now())}` : "";
      return { say: job.stage === "applied" ? `Yes, you applied to ${nameOf(job)}${job.since ? ` ${ago(job.since, now())}` : ""}.` : `${nameOf(job)} is ${STAGE_SAID[job.stage]}${when}.`, ideas: ["Which did I apply to", "Show the next one"] };
    },

    async remember_me({ said }) {
      const note = said.trim().replace(/^(?:please\s+)?(?:remember|note|keep in mind|don'?t forget)(?:\s*[:,]|\s+that)?\s+/i, "").replace(/\s+/g, " ").replace(/[.\s]+$/, "").slice(0, 300);
      if (note.length < 4) return { say: "What should I remember about you?" };
      if (NEVER_KEPT.test(note)) return { say: "I don't keep passwords, card numbers or ID numbers. You type those yourself." };
      const fact = factIn(note);
      // "From 2027" is more than a yes.
      const isAll = fact && !["sponsorship", "authorized", "relocate", "visa"].includes(fact.id);
      const problem = await addFact(fact ?? {}, isAll ? "" : note.replace(/^my\b/i, "My").replace(/^i\b/, "I"));
      if (problem) return problem;
      const field = fact?.id === "sponsorship" ? `Forms get ${fact.value.toLowerCase()} for sponsorship.` : fact ? "I use it in your applications." : "I use it when it fits.";
      return { say: `I'll remember that. ${field} It stays on this laptop.`, ideas: ["What do you know about me", "Find jobs"] };
    },

    async forget_me({ with: about }) {
      const { person } = await jobs.get();
      const field = NAMES_OF_FIELDS.find(([pattern]) => pattern.test(about))?.[1];
      const lines = String(person.notes ?? "").split("\n").filter(Boolean);
      const isIt = (line) => (field ? NAMES_OF_FIELDS.find(([pattern]) => pattern.test(line))?.[1] === field : bestMatch([line], about.replace(/^(?:i|i'm|i am|my) /i, ""), String) !== null);
      const left = lines.filter((line) => !isIt(line));
      if ((!field || !person[field]) && left.length === lines.length) return { say: "I don't have that in your job details.", ideas: ["What do you know about me"] };
      await jobs.setAbout({ person: { ...(field && { [field]: "" }), notes: left.join("\n") } });
      return { say: `Done, I forgot ${SAID_AS[field] ?? "that"}. The next form asks you again.`, ideas: ["What do you know about me"] };
    },

    async about_me({ with: about }) {
      const { person, resumes, answers } = await jobs.get();
      const field = about && NAMES_OF_FIELDS.find(([pattern]) => pattern.test(about))?.[1];
      if (field) return person[field] ? { say: field === "sponsorship" ? (/^y/i.test(person[field]) ? "Yes, you need sponsorship." : "No, you don't need sponsorship.") : `It's ${person[field]}.`, ideas: ["What do you know about me"] } : { say: `I don't know ${SAID_AS[field]} yet. Tell me, and I remember it.` };
      const known = [
        person.name && `You are ${person.name}${person.city ? ` from ${person.city}` : ""}.`,
        person.degree && `${person.degree}${person.school ? ` from ${person.school}` : ""}.`,
        person.visa && `Your visa: ${person.visa}.`,
        /^y/i.test(person.sponsorship ?? "") ? "You need sponsorship." : /^n/i.test(person.sponsorship ?? "") ? "You don't need sponsorship." : "",
        person.start && `You can start ${person.start}.`,
      ].filter(Boolean);
      const notes = String(person.notes ?? "").split("\n").filter(Boolean);
      const rest = [resumes.length > 0 && count(resumes.length, "résumé"), answers.length > 0 && `${count(answers.length, "answer")} for forms`, notes.length > 0 && count(notes.length, "note")].filter(Boolean);
      if (known.length + rest.length === 0) return { say: "Nothing for jobs yet. Tell me things like \"I need sponsorship from 2027\", or add your résumé on the Jobs screen.", ideas: [] };
      return { say: `${known.join(" ")}${rest.length > 0 ? ` I also keep ${and(rest)}.` : ""}${notes.length > 0 ? ` The last note: ${cut(notes.at(-1), 90)}.` : ""} It's all on this laptop.`.trim(), ideas: ["Do I need sponsorship", "Find jobs"] };
    },

    async list_sources() {
      const { sources } = await jobs.get();
      const on = sources.filter((source) => source.on);
      const top = on.slice(0, 5).map(({ name }) => name);
      return { say: on.length === 0 ? "All sources are off. Say \"turn on Himalayas\", for example." : `I look at ${on.length > top.length ? `${on.length} places, such as ` : ""}${and(top)}. To add a company, open its careers page and say "add this company".`, ideas: ["Find jobs"] };
    },

    async add_source({ with: about, said }) {
      const wanted = about.trim();
      const { sources } = await jobs.get();
      const link = /(?:https?:\/\/\S+|[\w.-]*(?:greenhouse\.io|lever\.co|ashbyhq\.com)\/\S+)/i.exec(`${said} ${wanted}`)?.[0];
      if (!link) {
        const known = sources.find(({ name }) => sameName(name, wanted));
        if (known) {
          if (known.on) return { say: `I look at ${known.name} already.`, ideas: ["Find jobs"] };
          await jobs.setSource(known.key, true);
          return { say: `${known.name} is on now. Shall I look for jobs?`, ideas: ["Find jobs"], ...(offer("find_jobs", null) && {}) };
        }
      }
      const isThis = /^(?:this|it|that|here)\b|^$/i.test(wanted);
      const from = link ?? (isThis ? browser.front()?.url : wanted);
      if (!from) return { say: 'Tell me the name of the company, or open its careers page and say "add this company". You can also paste a link here.', ideas: ["Which sources do you use"] };
      const name = await jobs.addSource(from);
      offer("find_jobs", null);
      return { say: `I look at ${name} from now on. Shall I look for jobs?`, ideas: ["Find jobs", "Which sources do you use"] };
    },

    async add_job(input) {
      const link = /https:\/\/\S+/i.exec(input.said)?.[0] ?? browser.front()?.url;
      if (!link) {
        if ((await spot()).current) return this.mark_job({ ...input, with: "saved, it" });
        return { say: 'Open the page of the job and say "add this job". You can also paste its link here.', ideas: ["Find jobs"] };
      }
      const { id } = await jobs.addJob({ url: link });
      const job = (await jobs.list()).find((item) => item.id === id);
      talkAbout(job);
      offer("make_resume", job);
      return { say: `${job.title} at ${job.company} is on your list. Shall I fit your résumé to it?`, ideas: ["Why does it fit", "Fill in the application"] };
    },

    async remove_source({ with: about }) {
      const known = (await jobs.get()).sources.find(({ name }) => sameName(name, about));
      if (!known) return { say: `I don't see ${cut(about, 40)} in your sources.`, ideas: ["Which sources do you use"] };
      if (!known.on) return { say: `${known.name} is off already.` };
      await jobs.setSource(known.key, false);
      return { say: `I don't look at ${known.name} anymore. Say "turn on ${known.name}" to change that.`, ideas: ["Which sources do you use"] };
    },

    jobs_help: async () => ({ say: "I find jobs that fit you, tell you about each one, fit your résumé to it, fill in the application and keep track. Just say what you want. I always ask before something is sent.", ideas: ["Find jobs", "Read the list", "What do you know about me"] }),
  };

  const sameName = (name, words) => {
    const plain = (text) => text.toLowerCase().replace(/^the /, "").replace(/ (?:jobs|board|source)$/, "").replace(/[^\p{L}\p{N}]/gu, "");
    return plain(words) !== "" && (plain(name) === plain(words) || isTypoOf(plain(words), plain(name)));
  };

  /** The one after this on the list, or before it. */
  async function nextAfter(job, by = 1) {
    const { listed: shown } = await spot();
    const at = shown.findIndex(({ id }) => id === job?.id);
    return shown[at + by] ?? null;
  }
  async function step(by) {
    const { all, listed: shown, current } = await spot();
    if (all.length === 0) return NO_JOBS;
    listed = shown.map(({ id }) => id);
    // One that just left the list keeps no place in it, so it starts at the top.
    const at = current ? shown.findIndex(({ id }) => id === current.id) : -1;
    const job = shown[at < 0 ? 0 : at + by];
    if (!job) return { say: by > 0 ? "That was the last one. Shall I look for more?" : "This is the first one.", ideas: by > 0 ? ["Find jobs", "Clear the filters"] : ["Show the next one"], ...(by > 0 && offer("find_jobs", null) && {}) };
    return showOne(job);
  }
  async function showOne(job) {
    talkAbout(job);
    const next = nextStep(job, (await jobs.get()).resumes.length);
    return { say: `${tellAbout(job)}${next.ask}`, ideas: ["Why does it fit", ...next.ideas].slice(0, 3) };
  }

  /** The job whose résumé is meant: the one they talk about, or the only one that has one. */
  async function pickMade(input) {
    if (making.size > 0) return { answer: { say: "I'm still writing. I tell you when it's ready." } };
    const { all, current } = await spot();
    const made = all.filter((job) => job.resume);
    const isOpen = !input.id && (!input.with || /^(?:it|that)$/i.test(input.with));
    if (isOpen && !current?.resume) {
      const last = made.find(({ id }) => id === changes.jobId);
      if (last && !current) return { job: last };
      if (made.length === 1 && !current) return { job: made[0] };
    }
    if (made.length === 0 && !current) return { answer: { say: "I haven't made a résumé for a job yet. Tell me for which one.", ideas: ["Read the list"] } };
    const found = await pick(input, { from: () => made });
    if (found.job && !found.job.resume) {
      offer("make_resume", found.job);
      return { answer: { say: `There is no résumé for ${nameOf(found.job)} yet. Shall I make it?`, ideas: ["Yes", "Read the list"] } };
    }
    if (found.job) currentId = found.job.id;
    return found;
  }

  async function run(input) {
    wasJobs = true;
    turns++;
    let result;
    try {
      result = await work[input.command]({ with: "", said: "", ...input });
    } catch (error) {
      keep([error.message]);
      throw error;
    }
    if (!result) return null;
    keep([result.say, input.said ?? ""]);
    return { ideas: [], ...result };
  }

  /** The answer to a question from here. Undefined if it is something else. */
  async function answerTo(question, said) {
    const words = said.trim().replace(/[\s,]+(?:please|thanks|thank you)[.!]*$/i, "");
    const input = { command: question.command, with: question.about ?? "", said: question.said ?? "" };
    if (question.kind === "yes" && YES.test(words)) {
      if (question.nextId) return run({ ...input, command: "tell_job", id: question.nextId });
      return run({ ...input, id: question.id, isAgain: question.isAgain });
    }
    if (NO.test(words)) return { say: "OK.", ideas: ["Show the next one", "Read the list"] };
    if (question.kind === "job") {
      const all = await list();
      const options = question.ids.map((id) => all.find((job) => job.id === id)).filter(Boolean);
      const place = partsOf(words);
      const found = whichJobs(words, { all: options, listed: options, current: null });
      const inPlace = options.filter((job) => place.length > 0 && place.every((part) => `${job.title} ${job.company} ${job.place}`.toLowerCase().includes(part)));
      const [job] = found.jobs.length === 1 && !found.isNear ? found.jobs : inPlace.length === 1 ? inPlace : [];
      if (job) return run({ ...input, id: job.id });
      if (found.jobs.length > 1 && !found.isNear) return askWhich(found.jobs, input);
    }
    if (question.kind === "field") {
      const [field, , read] = NEEDED.find(([id]) => id === question.field);
      const value = read(words);
      keep([words]);
      if (value) {
        await jobs.setAbout({ person: { [field]: value } });
        return run({ command: "apply_job", id: question.id });
      }
      if (!question.isSecond) {
        waiting = { ...question, isSecond: true, at: now() };
        return { say: field === "email" ? "I didn't get a whole e-mail address. Can you type it?" : "I need your first and last name. Can you say or type it?", ideas: [] };
      }
    }
    return undefined;
  }

  return {
    /** What it can do itself. Null if the words are about something else. */
    async read(words, { busy = false } = {}) {
      const question = waiting && now() - waiting.at < OFFER_MS ? waiting : null;
      const wasAboutJobs = await isAboutJobs();
      waiting = null;
      wasJobs = false;
      if (busy) {
        if (/^(?:please )?remember\b/i.test(words.trim()) && isAboutThem(words)) return run({ command: "remember_me", said: words });
        const found = readJobWords(words);
        // The rest is for the agent, who works on a page right now.
        return found && ["applied_jobs", "about_me", "resume_changes"].includes(found.command) && found.isSure ? run({ ...found, said: words }) : null;
      }
      if (question?.kind === "field") {
        const answer = await answerTo(question, words);
        if (answer !== undefined) return answer;
      }
      if (making.size > 0 && /^(?:please )?(?:stop|cancel)(?: (?:it|that|making it|writing))?[.!]?$/i.test(words.trim())) {
        jobs.stop();
        return { say: "OK, I stopped.", ideas: ["Read the list"] };
      }
      if (isAboutThem(words) || (wasAboutJobs && !/\?\s*$/.test(words) && /^(?:my|i)\b/i.test(words.trim()) && factIn(words))) return run({ command: "remember_me", said: words });
      const all = await list();
      const found = readJobWords(words, all.flatMap(({ company }) => company.toLowerCase().split(/\s+/)));
      const isRef = found?.command === "tell_job" && !/\b(tell|what|show|read|more|how|details|describe)\b/i.test(found.said);
      if (question && (!found || isRef)) {
        const answer = await answerTo(question, words);
        if (answer !== undefined) return answer;
      }
      if (!found) return null;
      const { command, isSure } = found;
      // The browser has its own words for these, unless a job is in front.
      if (!isSure && !wasAboutJobs) {
        if (!(await isNamedOnly(found, all))) return null;
      }
      if (command === "find_jobs" && /^show\b/i.test(found.said) && filtersIn(found.said)) return run({ command: "filter_jobs", with: found.with, said: found.said });
      if (command === "filter_jobs") return run({ command, with: "", said: found.said, isLoose: true });
      // "Apply for a visa" and "tell me about Paris" are something else.
      if (["apply_job", "tell_job", "why_job", "open_job", "mark_job"].includes(command) && !/\b(?:jobs?|roles?|positions?|one)\b/i.test(found.said)) {
        const about = command === "mark_job" ? found.with.replace(/^\w*, ?/, "") : found.with;
        const where = await spot();
        if (!THIS.test(about) && !/^(?:all|both|every|the (?:first|top) )/i.test(about) && whichJobs(about, where).jobs.length === 0) return null;
      }
      if (command === "compare_jobs" && !(await areJobs(found.with))) return null;
      return run({ command, with: found.with, said: command === "find_jobs" || command === "undo_change" ? found.said : words });
    },

    /** One that a model picked. What it makes of the words only helps to find the job. */
    async chosen(command, about, said) {
      if (!JOB_COMMANDS.includes(command)) return null;
      const own = readJobWords(said);
      // An application needs their own clear words.
      if (command === "apply_job" && (!/\b(appl(y|ying|ication)|fill)\b/i.test(said) || /\b(don'?t|do not|not|never|stop|cancel|without)\b/i.test(said) || /^\W*(?:did|do|does|have|has|when|how|should|which|what|why|is|are|where)\b/i.test(said))) return null;
      if (command === "mark_job" && own?.command !== "mark_job" && !stageIn(said)) return null;
      if (["forget_me", "remove_source", "undo_change"].includes(command) && own?.command !== command && !/\b(forget|remove|delete|undo|back|revert|stop|off|no longer|drop|don'?t)\b/i.test(said)) return null;
      const isOwn = own?.command === command;
      // These are kept or changed, so only what they said themselves counts.
      if (command === "remember_me" || command === "add_source" || command === "add_job" || command === "forget_me") return run({ command, with: isOwn ? own.with : command === "forget_me" ? said : "", said });
      if (command === "filter_jobs") return run({ command, with: about, said });
      if (command === "mark_job") return run({ command, with: isOwn ? own.with : `${stageIn(said)}, ${about.replace(/^(?:saved|applied|interview|offer|closed|filled)\b,? ?/i, "")}`, said });
      return run({ command, with: isOwn && own.with ? own.with : about, said });
    },

    /** The UI says which job is open, so "this one" is that one. It says so again at each change. */
    lookAt(id) {
      if (id === openInUi) return;
      openInUi = id;
      if (id) currentId = id;
    },
  };

  /** "Compare PyTorch and TensorFlow" isn't about jobs. */
  async function areJobs(both) {
    const where = await spot();
    return both.split(" | ").some((about) => whichJobs(about, where).jobs.length > 0);
  }

  /** Clear without any talk about jobs before it, because it names a company on the list. */
  async function isNamedOnly({ command, with: about }, all) {
    if (!["mark_job", "make_resume", "save_pdf", "write_letter", "resume_changes"].includes(command)) return false;
    const parts = partsOf(command === "mark_job" ? about.replace(/^\w*, ?/, "") : about);
    return parts.length > 0 && all.some(({ company }) => parts.some((part) => company.toLowerCase().split(/\s+/)[0] === part));
  }
}

/** "Remember that I need sponsorship from 2027", and "my phone number is ...". */
function isAboutThem(words) {
  const said = String(words).trim();
  if (/\?$/.test(said) || said.length > 320) return false;
  if (/^(?:please\s+)?(?:remember|note|keep in mind|don'?t forget)\b/i.test(said)) return !/^(?:please\s+)?\w+ (?:when|what|where|who|how|me\b)/i.test(said) && (FOR_JOBS.test(said) || factIn(said) !== null && /\bmy\b/i.test(said));
  const fact = factIn(said);
  return fact !== null && /^(?:my|i|i'm|i'll)\b/i.test(said) && ["sponsorship", "visa", "authorized", "phone", "email", "linkedin", "github", "gpa", "pronouns", "pay"].includes(fact.id) && !readCommand(said);
}

module.exports = { createJobTalk, factIn, filtersIn, isAboutThem, searchIn, whichJobs };
