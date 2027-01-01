// The answers to what job forms ask. Common questions have their own field on the Jobs
// screen. Everything else is asked once and then remembered. Nothing here guesses.

const { STATES, SPONSOR_ALIAS, countryOfJob, hideCompany, isTheirs, plain, readQuestion, spellOut, tidy, visaKinds } = require("./questions.cjs");

const LIMITS = { saved: 300, question: 400, answer: 3_000 };
const YES_NO = ["Yes", "No"];

/** What the person can say about themselves on the Jobs screen. */
const FIELDS = [
  { id: "name", group: "you", label: "Full name" },
  { id: "email", group: "you", label: "E-mail" },
  { id: "phone", group: "you", label: "Phone" },
  { id: "address", group: "you", label: "Street address" },
  { id: "city", group: "you", label: "City" },
  { id: "state", group: "you", label: "State" },
  { id: "zip", group: "you", label: "ZIP code" },
  { id: "country", group: "you", label: "Country" },
  { id: "linkedin", group: "links", label: "LinkedIn" },
  { id: "github", group: "links", label: "GitHub" },
  { id: "website", group: "links", label: "Website or portfolio" },
  { id: "authorized", group: "work", label: "Are you allowed to work in the US?", options: YES_NO },
  { id: "sponsorship", group: "work", label: "Do you need visa sponsorship, now or later?", options: YES_NO },
  { id: "visa", group: "work", label: "Visa status, such as F-1 OPT" },
  { id: "start", group: "work", label: "When can you start?" },
  { id: "pay", group: "work", label: "Pay you expect" },
  { id: "relocate", group: "work", label: "Would you move for a job?", options: YES_NO },
  { id: "onsite", group: "work", label: "Can you come to the office?", options: YES_NO },
  { id: "heard", group: "work", label: "How do you usually hear about jobs?" },
  { id: "adult", group: "work", label: "Are you 18 or older?", options: YES_NO },
  { id: "degree", group: "study", label: "Highest degree" },
  { id: "school", group: "study", label: "School" },
  { id: "major", group: "study", label: "Field of study" },
  { id: "graduation", group: "study", label: "Graduation date" },
  { id: "gpa", group: "study", label: "GPA" },
  { id: "company", group: "study", label: "Current or last employer" },
  { id: "title", group: "study", label: "Current or last job title" },
  { id: "years", group: "study", label: "Years of experience, in total" },
  { id: "pronouns", group: "own", label: "Pronouns" },
];
/** Topics that only the person may answer, so a model never does. */
const THEIRS_ALONE = new Set("address zip authorized sponsorship freely visa visaIs start pay relocate onsite lives heard adult pronouns".split(" "));

/** These are about who someone is. They are only filled in if the person gave an answer before. */
const PERSONAL = /\b(gender|sex|race|racial|ethnic\w*|hispanic|latin[oax]|latine|veteran|military (status|service|spouse)|armed forces|disabilit\w*|disabled|sexual(ity)?|orientation|transgender|lgbt\w*|religio\w*|marital|date of birth|birth ?(date|day)|age (range|group)|your age|how old|nationality|neurodiver\w*|accommodations?|first[- ]generation|underrepresented|pregnan\w*|caregiver|identify as)\b/i;
/** Ticking these is a promise, so it is asked each time. */
const PROMISE = /\b(i (agree|accept|consent|certify|acknowledge|confirm|understand|have read|attest|authori[sz]e|declare)|agree to|consent to|terms|privacy (policy|notice)|certif(y|ication) that|by (checking|submitting|clicking)|acknowledge)\b/i;
/** The same in any kind of field, with words that mean nothing else. */
const AGREES = /\b(i (hereby )?(agree|accept|consent|certify|acknowledge|confirm that|have read|attest|authori[sz]e|declare)|do you (agree|consent|accept|acknowledge|certify|confirm|attest)|consent|gdpr|terms (and|&|of (use|service)) ?|privacy (policy|notice|statement)|by (checking|submitting|clicking|selecting|typing|signing)|opt[- ]?in|e-?signature|signature|sign here|(receive|send me) .{0,40}(texts?|sms|e-?mails?|updates|messages|newsletters?|alerts)|(talent|candidate) (community|pool|network)|future (opportunities|openings|roles))\b/i;
/** Only the person can know these, so a model doesn't answer them. */
const GUARDED = /\b(visa|sponsor\w*|authori[sz]\w*|legal|legally|right to work|eligible|citizen\w*|green card|permanent resident|immigration|f-?1|opt|cpt|h-?1-?b|salary|compensation|\bpay\b|wage|start date|notice|relocat\w*|travel|criminal|convict\w*|felon\w*|background check|drug|non-?compete|non-?solicit\w*|clearance|relatives?|family|previously (worked|employed|applied)|ever (worked|been|applied)|former employee|interview(ed)? (with|at|here)|referred|refer(ral|ence|rer)s?|commit|willing|able to|comfortable|available|export control|manager|supervisor|emergency|parent|friend|contact|driver\w*|passport|leaving|leave|left|gap|terminated|fired|laid off|looking for|currently (enrolled|employed|pursuing)|prefer\w*)\b/i;
/** What a résumé can tell. For anything else a model has nothing to go by. */
const IN_RESUME = /\b(experiences?|experienced|skills?|skilled|projects?|built|build|develop\w*|technolog\w*|programming|coding|languages?|frameworks?|tools?|librar\w*|proficien\w*|certif\w*|licen[sc]es?|degrees?|courses?|coursework|education|publi\w+|research|intern\w*|worked|trained|models?|main|studied|led|thesis|awards?|honou?rs|familiar\w*|used|minor|accomplish\w*|achieve\w*|proud\w*|why|describe|tell us|explain|what (excites|interests)|background|qualifi\w*|fit for|cover letter|summary|about yourself|patents?|hackathons?|open source|clouds?)\b/i;

/** The question without the name of the company, so that it is known at the next one too. */
const keyOf = (question, company = "") => plain(hideCompany(tidy(question), company)).slice(0, LIMITS.question);

const NUMBERS = Object.fromEntries("one two three four five six seven eight nine ten".split(" ").map((word, index) => [word, String(index + 1)]));
/** Words that a question can have or not and still mean the same. Never add one that could turn it around. */
const SMALL = new Set("a an the your you i my me us of for to in on at is are be am do does did can could and or please what which whats have has had any that this if how it as s with currently now provide enter list select choose indicate tell share describe following there status identify many about been".split(" "));
const ALIKE = [
  [/\b(previously|formerly|in the past|before|ever)\b/g, "past"],
  [/\b(employed|worked)\b/g, "worked"],
  [/\b(salary|compensation|remuneration|wages?)\b/g, "pay"],
  [/\bnon compete\b/g, "noncompete"],
  [/\b(require|required|requires)\b/g, "need"],
];
/** A question in a form that is the same for the same question in other words. Null if it means nothing by itself. */
function meaningOf(question, company = "") {
  const read = readQuestion(question, company);
  if (read.topic && ["authorized", "sponsorship", "freely"].includes(read.topic) && !read.hasFollowUp) return [read.topic, read.scope, read.time, SPONSOR_ALIAS.test(spellOut(read.text)) ? "opt" : ""].join("|");
  if (read.topic && !["authorized", "sponsorship", "freely", "relocate", "onsite", "lives", "visaIs", "link"].includes(read.topic)) return [read.topic, read.part, read.level, read.shape === "yesno" ? "?" : ""].join("|");
  // "If yes, please explain" depends on what came before it.
  if (/^if\b(?! (hired|offered|selected))/i.test(read.text)) return null;
  let words = spellOut(read.text);
  const isPast = /^(have|has|did|were|had) (you|any)\b/.test(words) && !/^have you got\b/.test(words);
  for (const [test, word] of ALIKE) words = words.replace(test, word);
  const kept = new Set(words.split(" ").map((word) => NUMBERS[word] ?? word).filter((word) => !SMALL.has(word)).map((word) => (word.length > 3 && /[^su]s$/.test(word) ? word.slice(0, -1) : word)));
  if (/\bhow many\b|\byears of\b/.test(words)) kept.add("howmany");
  if (isPast) kept.add("past");
  if ([...kept].every((word) => /^(explain|detail|specify|comment|other|yes|no|not|date|name|title|description|from|start|end|month|year|field|employer|company|location|type|additional|information|answer|past|question|\d+)$/.test(word))) return null;
  const asks = PERSONAL.test(question) ? "" : read.shape === "yesno" ? "?" : "=";
  return `${asks}|${[...kept].sort().join(" ")}`;
}

/** What the person said to this question before, at this company or in general. */
function savedFor(question, saved, company) {
  const key = keyOf(question, company);
  const meaning = meaningOf(question, company);
  if (!meaning) return null;
  // One about a company only counts there.
  const mayUse = saved.filter((item) => (!isTheirs(key) && !item.company && !isTheirs(item.key)) || plain(item.company) === plain(company));
  const exact = mayUse.find((item) => item.key === key);
  if (exact) return { item: exact, isExact: true };
  const same = mayUse.filter((item) => meaningOf(item.question || item.key, item.company) === meaning);
  // Two answers that don't agree are no answer.
  return same.length > 0 && same.every((item) => plain(item.answer) === plain(same[0].answer)) ? { item: same[0], isExact: false } : null;
}

const isYesText = (text = "") => YES.test(text.trim()) && !NO.test(text.trim());
const isNoText = (text = "") => NO.test(text.trim());

/** First and last name. Null for the part that isn't clear, such as in "Ana Maria Silva Costa". */
function splitName(name) {
  const [last, ahead] = name.includes(",") ? name.split(",").map((part) => part.trim()) : ["", ""];
  if (ahead && !/^(jr|sr|phd|md|i{2,3}|iv)\b/i.test(ahead)) return { first: /\s/.test(ahead) ? null : ahead, last };
  const words = name.replace(/[,\s]+(jr|sr|phd|md|i{2,3}|iv)\.?$/i, "").trim().split(/\s+/);
  // A middle initial belongs to neither.
  const parts = words.filter((word, index) => index === 0 || index === words.length - 1 || !/^\p{L}\.?$/u.test(word));
  if (parts.length < 2) return { first: parts[0] || null, last: null };
  const small = parts.findIndex((word, index) => index > 0 && /^(van|von|de|da|del|della|di|dos|du|la|le|el|al|bin|ibn|ter|ten|st\.?|san)$/i.test(word));
  if (parts.length === 2 || small === 1) return { first: parts[0], last: parts.slice(1).join(" ") };
  return { first: null, last: null };
}

const MONTHS = "january february march april may june july august september october november december".split(" ");
/** The month and year in "May 2027", "05/2027" or "2027-05-15". Null for what isn't there. */
function monthYear(value) {
  const year = /\b(19|20)\d\d\b/.exec(value)?.[0] ?? null;
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.exec(value)?.[1].toLowerCase();
  const digits = /\b\d{4}-(\d\d?)\b/.exec(value)?.[1] ?? /^\s*(\d\d?)\/(?:\d\d?\/)?\d{4}/.exec(value)?.[1];
  const month = named ? MONTHS.findIndex((item) => item.startsWith(named)) + 1 : Number(digits) || null;
  return { year, month: month >= 1 && month <= 12 ? month : null };
}
/** Is the graduation over? Null if that can't be told. */
function isGraduated(value, today) {
  const { year, month } = monthYear(value ?? "");
  if (!year) return value ? null : true;
  if (Number(year) !== today.getFullYear()) return Number(year) < today.getFullYear();
  return month === null || month === today.getMonth() + 1 ? null : month < today.getMonth() + 1;
}
const levelOf = (degree = "") => (/ph\.? ?d|doctor/i.test(degree) ? "phd" : /master|\bm\.?(s|a|sc|eng)\b/i.test(degree) ? "master" : /bachelor|\bb\.?(s|a|sc|eng)\b/i.test(degree) ? "bachelor" : "");
const stateName = (value) => STATES[plain(value)] ?? plain(value);
const isUsa = (value) => wide(value).has("united states");

/** Does the person live in the place that the question names? Only if that is certain. */
function livesThere({ text }, about) {
  const place = plain(text);
  const near = /\b(area|near|within|commut\w*|radius|metro\w*|miles|region|around|outside|time ?zone|coast)\b/.test(place);
  const home = stateName(about.state);
  const names = Object.values(STATES).filter((name) => name !== "washington" ? new RegExp(`(?<!west )\\b${name}\\b`).test(place) : /\bwashington\b(?! d ?c\b)/.test(place));
  const codes = [...text.matchAll(/,\s*([A-Z]{2})\b/g)].map(([, code]) => STATES[code.toLowerCase()]).filter(Boolean);
  if (/\bwashington d ?c\b/.test(place)) codes.push("district of columbia");
  const states = [...new Set([...names, ...codes])];
  const city = plain(about.city);
  if (city && new RegExp(`(?<!\\b(?:new|east|west|north|south|san|los|fort|port|saint|st|el) )\\b${city}\\b`, "u").test(place) && !/\boutside\b/.test(place)) return states.length === 0 || (home && states.includes(home)) || city === names[0] ? "Yes" : null;
  if (near) return null;
  if (states.length > 0) {
    if (!home) return null;
    if (!states.includes(home)) return isUsa(about.country) || STATES[plain(about.state)] || Object.values(STATES).includes(home) ? "No" : null;
    // "In Boston, MA?" and "New York" can mean the city.
    const only = states.every((name) => new RegExp(`\\b(state of )?${name}\\b`).test(place)) && !/new york(?! state)|washington/.test(place) && codes.length === 0;
    return only ? "Yes" : null;
  }
  const others = place.replace(/\busa\b/g, "").replace(/\b(are|do|you|currently|presently|now|physically|already|permanently|live|living|reside|residing|located|based|in|within|the|a|resident|of)\b/g, "").trim();
  if (/\busa\b/.test(place) && !others && about.country) return isUsa(about.country) ? "Yes" : "No";
  return null;
}

/** Is that their status? Only if both name one that is clear. */
function hasStatus({ words, notes, text }, visa) {
  const asked = visaKinds(`${words} ${notes}`);
  const mine = visaKinds(visa ?? "");
  if (asked.size === 0 || mine.size === 0 || /\bnot?\b/i.test(visa)) return null;
  // A citizen of another country is something else.
  if (asked.has("citizen") && !/\bUSA\b/.test(text)) return null;
  if ([...mine].every((kind) => asked.has(kind))) return "Yes";
  const student = ["f1", "opt", "cpt", "stem"];
  if ([...mine].some((kind) => asked.has(kind))) return null;
  if ([...mine].some((kind) => student.includes(kind)) && [...asked].some((kind) => student.includes(kind))) return asked.has("f1") ? "Yes" : null;
  return mine.has("ead") || asked.has("ead") ? null : "No";
}

/** Does it name a place, such as "our Austin office"? */
const namesPlace = (read) => (read.text.replace(/\b(USA|this company('s)?)\b/g, "").match(/(?<![?.!]\s)(?<!^)\b(?!I\b)[A-Z][a-z]+/g) ?? []).length > 0;

/** The answer to a common question from what the person says about themselves, or null. */
function fromAbout(read, about, { isAnyYesNo, today, place }) {
  const said = (id) => String(about[id] ?? "").trim();
  const [allowed, needs] = [said("authorized"), said("sponsorship")];
  const { topic, part, level } = read;
  const isOurs = read.scope === "usa" || place === "usa" ? read.scope !== "abroad" : read.scope === "" && place === "";
  // A form without choices wants more than a yes after "If yes, ...".
  const yesNo = (answer) => (!answer || (read.shape === "label" && !isAnyYesNo) || (read.hasFollowUp && !isAnyYesNo && !isNoText(answer)) ? null : answer);
  switch (topic) {
    case "authorized":
      return isOurs && !(read.noSponsor && !isNoText(needs)) ? yesNo(allowed) : null;
    case "sponsorship":
      if (!isOurs) return null;
      if (read.time === "now" && !isNoText(needs)) return null;
      // Some companies count the papers for OPT as sponsorship.
      if (SPONSOR_ALIAS.test(spellOut(read.text)) && isNoText(needs) && !["citizen", "green"].some((kind) => visaKinds(said("visa")).has(kind))) return null;
      return yesNo(needs);
    case "freely":
      if (!isOurs) return null;
      if (isNoText(allowed)) return "No";
      if (isYesText(needs)) return read.time === "now" ? null : yesNo("No");
      return isNoText(needs) && isYesText(allowed) ? yesNo("Yes") : null;
    case "adult":
      return yesNo(said("adult"));
    case "relocate": {
      if (part !== "orLives") return yesNo(said("relocate"));
      if (isYesText(said("relocate"))) return yesNo("Yes");
      const lives = livesThere(read, about);
      return lives === "Yes" || isNoText(said("relocate")) ? yesNo(lives) : null;
    }
    case "onsite": {
      const there = said("onsite");
      if (isNoText(there)) return /\bhybrid\b/.test(read.words) ? null : yesNo(there);
      if (!namesPlace(read)) return yesNo(there);
      return isYesText(there) && (isYesText(said("relocate")) || livesThere(read, about) === "Yes") ? yesNo("Yes") : null;
    }
    case "lives":
      return yesNo(livesThere(read, about));
    case "visaIs":
      return yesNo(hasStatus(read, said("visa")));
    case "visa":
      return read.scope === "abroad" || place === "abroad" ? null : said("visa");
    case "firstName":
    case "lastName": {
      const { first, last } = splitName(said("name"));
      return topic === "firstName" ? first : last;
    }
    case "link": {
      const found = read.links.map(said).find(Boolean) ?? null;
      return read.shape === "yesno" && isAnyYesNo ? null : found;
    }
    case "address":
      if (part !== "whole") return said("address");
      return said("address") && said("city") && said("state") && said("zip") ? `${said("address")}, ${said("city")}, ${said("state")} ${said("zip")}` : null;
    case "city":
      return part === "whole" && said("city") && said("state") ? `${said("city")}, ${said("state")}` : /\bstate\b/.test(read.words) ? null : said("city");
    case "phone": {
      const isPlainUs = /^\D*(\d\D*){10}$/.test(said("phone")) && !said("phone").includes("+");
      if (/\bwith(out)? (the )?country code|includ\w* (the )?country code/i.test(read.text)) {
        if (/without/i.test(read.text)) return said("phone").replace(/^\s*\+1[\s.-]*/, "").replace(/^\+.*/, "");
        return isPlainUs ? (isUsa(about.country) ? `+1 ${said("phone")}` : null) : said("phone");
      }
      return said("phone");
    }
    case "degree":
      return level || (part === "done" && isGraduated(said("graduation"), today) !== true) ? null : said("degree");
    case "gpa":
    case "major":
    case "school":
    case "graduation": {
      if (level && level !== levelOf(said("degree"))) return null;
      if (topic !== "graduation") return said(topic);
      const { year, month } = monthYear(said(topic));
      if (part === "year") return year;
      if (part === "month") return month ? MONTHS[month - 1].replace(/^./, (letter) => letter.toUpperCase()) : null;
      return year && month && /\bmm ?\/ ?yyyy\b/i.test(read.text) ? `${String(month).padStart(2, "0")}/${year}` : said(topic);
    }
    case "pay": {
      const pay = said("pay");
      const isHourly = /\bhour|\/ ?hr?\b/i.test(pay) || (/^\D*\d{1,3}(\.\d+)?\D*$/.test(pay) && !/k\b/i.test(pay));
      const isAbroad = /€|£|\b(eur|euros?|gbp|pounds?|cad|inr|chf|lpa|pln|monthly|per month)\b/i.test(read.text);
      if (isAbroad || read.scope === "abroad" || /\b(total|minimum|current)\b/.test(read.words)) return null;
      if (/\bhour/.test(read.words) ? !isHourly && /\d/.test(pay) : isHourly && /\b(annual|year|salary)/.test(read.words)) return null;
      return pay;
    }
    default:
      return topic ? said(topic) : null;
  }
}

/** The answer in a shape that this kind of field takes. Null if it doesn't fit. */
function fitTo(answer, topic, { kind = "", options = [] }) {
  if (kind === "check") return isYesText(answer) || isNoText(answer) ? answer : null;
  if (options.length > 0 && !kind.startsWith("several")) return pickOption(options, answer) >= 0 ? answer : null;
  if (kind === "number" && topic !== "phone") {
    const found = (topic === "gpa" ? answer.replace(/\/.*$/, "") : answer).match(/\d+(?:[.,]\d+)*\s*k?\b/gi) ?? [];
    if (found.length !== 1) return null;
    return String(Number(found[0].replace(/[,\sk]/gi, "")) * (/k/i.test(found[0]) ? 1_000 : 1));
  }
  if (kind === "email" && !/^\S+@\S+$/.test(answer)) return null;
  return answer;
}

/**
 * What the person said about themselves, for one question of a form. Null if they never did.
 * @param {string} question
 * @param {{ about: object, saved?: object[], company?: string, place?: string, kind?: string, options?: string[], today?: Date }} given
 * `place` is where the job is. `kind` and `options` are those of the field.
 */
function answerFor(question, { about, saved = [], company = "", place = "", kind = "", options = [], today = new Date() }) {
  if (whoAnswers(question, kind) === "promise") return null;
  const read = readQuestion(question, company);
  const field = { kind, options };
  const where = countryOfJob(place);
  const isLegal = ["authorized", "sponsorship", "freely"].includes(read.topic) || /sponsor|authori[sz]ed to work|right to work|\bvisa\b/i.test(question);
  // What was said about the US doesn't hold for a job somewhere else.
  const known = isLegal && read.scope !== "usa" && ["abroad", "mixed"].includes(where) ? null : savedFor(question, saved, company);
  const before = known && fitTo(known.item.answer, read.topic, field);
  if (before && known.isExact) return { answer: before, from: "What you said before" };

  const isAnyYesNo = kind === "check" || kind === "list" || (options.length > 0 && pickOption(options, "Yes") >= 0 && pickOption(options, "No") >= 0);
  const value = read.topic && fromAbout(read, about, { isAnyYesNo, today, place: where });
  const answer = value && fitTo(value, read.topic, field);
  if (answer) return { answer, from: "About you", id: read.topic === "link" ? read.links.find((id) => String(about[id] ?? "").trim() === value) : read.topic };
  return before ? { answer: before, from: "What you said before" } : null;
}

/** Who may answer this one: "personal", "promise", "person", or "model" with the résumé. */
function whoAnswers(question, kind) {
  const text = tidy(question);
  if (AGREES.test(text) || (kind === "check" && PROMISE.test(text))) return "promise";
  const { topic, level, words, text: whole, shape } = readQuestion(text);
  if (topic === "pronouns") return "person";
  if (PERSONAL.test(text)) return "personal";
  if (topic && !level) return THEIRS_ALONE.has(topic) ? "person" : "model";
  if (GUARDED.test(whole) || /^if\b/i.test(whole)) return "person";
  // A résumé rarely proves how long someone did something.
  if (/\b(how (many|long)|years?|months?)\b/.test(words) || (shape === "yesno" && /\d/.test(words))) return "person";
  return level || IN_RESUME.test(whole) ? "model" : "person";
}

/** Remembers an answer. Promises and questions about who someone is aren't kept by themselves. */
function remember(saved, { question, answer, company }) {
  const key = keyOf(question, company);
  if (!key || !String(answer).trim()) return saved;
  const isAboutThem = isTheirs(key);
  const kept = saved.filter((item) => item.key !== key || (isAboutThem && plain(item.company) !== plain(company)));
  return [{ key, question: question.replace(/\s+/g, " ").trim().slice(0, LIMITS.question), answer: String(answer).trim().slice(0, LIMITS.answer), company: isAboutThem ? (company ?? "") : "" }, ...kept].slice(0, LIMITS.saved);
}

const NO = /^(no|n|nope|false|i don'?t|i do not|i'?m not|i am not|i can'?t|i can ?not|i will not|i won'?t|i have not|i haven'?t)\b(?! (preference|answer))/i;
const YES = /^(yes|y|yeah|yep|sure|true|i do|i am|i'm|i can|i will|i have)\b(?!( not|n'?t)\b)/i;
/** Ways to not answer. */
const DECLINES = /\b(prefer not|rather not|decline|(do not|don'?t) (wish|want)|choose not|not to (say|answer|disclose|identify))\b/i;
const NOT_BEFORE = /\b(not|no|non|never|without|outside|except|other than)\b/;
/** A yes that says more than yes. */
const ADDS = /^(yes|no)\b\W*(but|with|if|only|unless|except|however|after|once|and)\b|\b(but|unless|only if|however)\b/i;

const SAME = [
  ["united states", "united states of america", "usa", "us", "u s", "u s a", "america"],
  ["united kingdom", "uk", "great britain"],
  ["masters degree", "masters", "master", "master of science", "ms", "msc", "m s", "graduate degree"],
  ["bachelors degree", "bachelors", "bachelor", "bachelor of science", "bachelor of engineering", "bs", "ba", "bsc", "be", "b s", "undergraduate degree"],
  ["phd", "doctorate", "ph d", "doctoral degree", "doctor of philosophy"],
  ["linkedin", "linked in"],
  ["company website", "careers page", "company careers page", "company career page", "website", "careers site", "your website"],
  ["job board", "online job board", "job site"],
  ["male", "man"],
  ["female", "woman"],
];
/** Other ways to say the same. "MS" is a state and a degree. */
function wide(text) {
  const key = plain(text);
  return new Set([key, STATES[key], ...SAME.filter((group) => group.includes(key)).map((group) => group[0])].filter(Boolean));
}
const isSame = (a, b) => [...wide(a)].some((item) => wide(b).has(item));

/** "Boston, Massachusetts" and "Boston, MA, USA" are the same place. */
function isPlace(option, said) {
  const [theirs, mine] = [option, said].map((text) => text.split(",").map((part) => part.trim()).filter(Boolean));
  if (mine.length < 2 || theirs.length < 2) return false;
  return mine.slice(0, theirs.length).every((part, index) => isSame(part, theirs[index]));
}

const amountOf = (digits, k) => Number(digits.replace(/,/g, "")) * (k ? 1_000 : 1);
const unitOf = (text) => /\b(year|yr|month|week|day|hour)s?\b/i.exec(text)?.[1].toLowerCase().replace("yr", "year") ?? "";
/** "4" fits in "3-5 years". */
function pickRange(options, answer) {
  const number = /^\s*\$?\s*(\d+(?:[.,]\d+)*)\s*(k)?\s*(\+)?\s*(?:usd|dollars)?\s*(?:(?:a|per|\/)?\s*(?:years?|yrs?|months?|weeks?|days?|hours?))?(?: of experience)?\.?\s*$/i.exec(answer);
  if (!number) return -1;
  const value = amountOf(number[1], number[2]);
  const fits = options.filter((option) => {
    const [mine, theirs] = [unitOf(answer), unitOf(option)];
    if (mine && theirs && mine !== theirs) return false;
    const found = [...option.matchAll(/(\d+(?:[.,]\d+)*)\s*(k)?/gi)].map((item) => amountOf(item[1], item[2]));
    // "$100-120k"
    if (found.length === 2 && /k\b/i.test(option) && found[0] < 1_000 && found[1] >= 1_000) found[0] *= 1_000;
    if (found.length === 2) return value >= found[0] && value <= found[1];
    if (found.length !== 1) return false;
    if (/less than|under|below|fewer than|</i.test(option)) return value < found[0];
    if (/up to|or (less|fewer)|at most/i.test(option)) return value <= found[0];
    if (/more than|over|above|>/i.test(option)) return value > found[0];
    if (/\+|or (more|higher|above)|at least/i.test(option)) return value >= found[0];
    return value === found[0] && /^\W*\d[\d.,]*\s*k?\W*(years?|yrs?|months?|weeks?|days?|hours?|of experience|\s)*$/i.test(option);
  });
  if (fits.length === 0) return -1;
  return options.indexOf(number[3] ? fits.at(-1) : fits[0]);
}

/** Which of the choices of a form means the answer. -1 if none clearly does. */
function pickOption(options, answer) {
  const said = plain(answer);
  if (!said) return -1;
  const only = (list) => (list.length === 1 ? options.indexOf(list[0]) : -1);
  const exact = options.findIndex((option) => plain(option) === said);
  if (exact >= 0) return exact;
  const text = String(answer).trim();
  if (DECLINES.test(text)) return only(options.filter((option) => DECLINES.test(option)));
  if (YES.test(text) || NO.test(text)) {
    const [side, isBare] = [NO.test(text) ? NO : YES, /^(yes|no|y|n)$/.test(said)];
    const found = options.filter((option) => side.test(option.trim()) && (side === NO || !NO.test(option.trim())) && !DECLINES.test(option));
    // "Yes, now" and "Yes, later" aren't the same, and "Yes, I'm a citizen" says more than yes.
    const adds = (option) => ADDS.test(option) || (side === YES && (visaKinds(option).size > 0 || /\bwithout\b/i.test(option)));
    return found.some((option) => isBare && adds(option)) ? -1 : only(found);
  }
  const same = options.filter((option) => isSame(option, answer));
  if (same.length > 0) return only(same);
  // "United States (+1)" and "Master's degree in Computer Science"
  const core = (option) => option.replace(/\([^)]*\)|\+\d+/g, " ").trim();
  const short = said.replace(/ (in|from|with|at) .*$/, "");
  const cores = options.filter((option) => core(option) && (isSame(core(option), answer) || (short.length > 3 && !NOT_BEFORE.test(short) && isSame(core(option), short))));
  if (cores.length > 0) return only(cores);
  const places = options.filter((option) => isPlace(option, text));
  if (places.length > 0) return only(places);
  const mine = visaKinds(answer);
  if (mine.size > 0) {
    const fits = options.filter((option) => !NOT_BEFORE.test(plain(option)) && [...mine].every((kind) => visaKinds(option).has(kind)));
    if (fits.length > 0) return only(fits);
    const isStudent = ["opt", "cpt", "stem"].some((kind) => mine.has(kind));
    return isStudent ? only(options.filter((option) => /\bf ?-?1\b/i.test(option) && visaKinds(option).has("f1") && !NOT_BEFORE.test(plain(option)))) : -1;
  }
  if (/^\W*\d/.test(text)) return pickRange(options, text);
  const holds = (test) => options.filter((option) => test(` ${plain(option)} `));
  const starts = holds((option) => option.startsWith(` ${said} `));
  if (starts.length > 0) return only(starts);
  return only(holds((option) => option.includes(` ${said} `) && !NOT_BEFORE.test(option.slice(0, option.indexOf(` ${said} `)))));
}

const STUDY = /\b(master'?s|master of|bachelor|ph\.? ?d|doctor of|doctorate)|\b[BM]\.?S\.? (in|,)/i;
/** What the résumé says about the person, as far as plain code can tell. Shown as a suggestion. */
function readAbout(resume) {
  const lines = resume.split("\n").map((item) => item.trim()).filter(Boolean);
  const first = lines[0]?.split(/\s[|•·]\s|\t/)[0] ?? "";
  const top = lines.slice(0, 6).join(" | ");
  const place = /(?:^|[\s|•·])((?:[A-Z][\p{L}.'-]+ ){0,2}[A-Z][\p{L}.'-]+),\s*([A-Z]{2})\b/u.exec(top);
  const state = place && STATES[place[2].toLowerCase()];
  const link = (site) => resume.match(new RegExp(`(?:https?://)?(?:www\\.)?${site}/[\\w.-]+`, "i"))?.[0] ?? "";
  const study = lines.find((line) => STUDY.test(line)) ?? "";
  return {
    name: /^[\p{L}][\p{L}'. -]{2,50}$/u.test(first) && !/resume|curriculum|résumé/i.test(first) ? first : "",
    email: resume.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] ?? "",
    phone: resume.match(/(?:\+?\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b/)?.[0] ?? "",
    linkedin: link("linkedin\\.com/in"),
    github: link("github\\.com"),
    city: state ? place[1].replace(/^.*\s{2,}/, "") : "",
    state: state ? state.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()).replace(" Of ", " of ") : "",
    country: state ? "United States" : "",
    degree: /\bph\.? ?d|doctor/i.test(study) ? "PhD" : /master|\bm\.?s\.?\b/i.test(study) ? "Master's degree" : /bachelor|\bb\.?[sa]\.?\b/i.test(study) ? "Bachelor's degree" : "",
    gpa: resume.match(/\bGPA:?\s*(\d(?:\.\d+)?)/i)?.[1] ?? "",
  };
}

module.exports = { answerFor, keyOf, pickOption, readAbout, remember, whoAnswers, FIELDS, LIMITS };
