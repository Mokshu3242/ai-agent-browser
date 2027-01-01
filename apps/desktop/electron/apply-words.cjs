// What a person means when they talk while a form is filled in, such as "skip that" or
// "no wait, change my phone to ...". Plain rules, so it is quick and never makes things up.

const { answerFor, keyOf, whoAnswers, FIELDS } = require("./answers.cjs");

const plain = (value) => String(value ?? "").toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\d]+/gu, " ").trim();

const LEAD = /^(?:(?:no|oh|oops|wait|sorry|actually|hold on|hey|ok(?:ay)?|um+|please|can you|could you|and|but)\b[,.!]?\s+)+/i;
/** One wish each. They have to be all that was said, so that an answer isn't taken for one. */
const WISHES = [
  ["wait", /^(please )?(wait|hold on|(one|just a|give me a) (moment|minute|second|sec))( please)?$/],
  ["stop", /^(please )?(stop|cancel|quit|never ?mind|dont (apply|send)( it| this)?)( (it|this|here|now|please|applying|(the|this) (task|job|application|form)))*$/],
  ["rest", /^(skip|leave) ((all|the|of|them) )*(rest|others?|optional|everything else)( (of|them|it|ones|questions|empty|blank|out))*$/],
  ["skip", /^((skip|pass|ignore)( (it|that|this|one|the|question|for|now|please))*|(leave|keep) ((it|this|that|one) )*(empty|blank|out)|leave (it|this|that)|no answer|next( question| one)?)$/],
  ["decline", /^(id|i would|i|ill) (rather|prefer) not( to)?( (say|answer|tell|disclose))?$|^prefer not( to)?( (say|answer|tell|disclose))?$/],
  ["same", /^((use|put|take) )?((the|my) )?same( (answer|one|thing))?( (as|like))?( (last time|before|always|the last (one|time)|usual))?$|^(as|like) (last time|before|always|usual)$|^(use|put|take) (my|the) (last|old|previous|saved)( (one|answer))?$|^what i said (last time|before)$/],
  ["back", /^(go )?back( one)?$|^undo( that| it)?$|^(that|the (last|previous) (one|answer)) (was|is) wrong$|^change (my|the) (last|previous) (one|answer)$/],
  ["unsure", /^(i )?(dont know|have no idea|no idea|idk|dunno)$|^((im|i am) )?not sure$/],
  ["help", /^(what|huh|why|help|explain)( me)?( (this|that|it))?( please)?$|^(what|why) (does|do|is|are|did) (this|that|it|they|you|the question)( question)?( (mean|for|about|asking|ask|want|need|need to know|know))*( (this|that|it))*$|^i (dont|do not) (understand|get)( (it|this|that|the question))?$|^can you explain( (it|this|that))?$|^what should i (say|put|write|answer|pick)( here)?$/],
];
const ASKS = /^(what|why|how|who|which|should|do i|does|is (this|that|it)|can)\b.{0,90}\?$/i;
const CHANGE = /^(?:change|set|make|correct|fix|update|switch|put)\s+(?:my |the )?(.{2,80}?)\s+(?:to|into|as|=)\s+(.+)$/i;
const REDO = /^(?:change|correct|fix|edit|update)\s+(?:my |the )?(.{2,80})$/i;
const TELL = /^(?:my|the) (.{2,60}?) (?:is|should be|should say) (?:actually |now |really |wrong,? (?:it'?s |use )?)?(.+)$/i;

/**
 * @returns {{ is: string, what?: string, to?: string, isSoft?: boolean } | null} Null for a plain answer.
 * `isSoft` means that it could be an answer just as well.
 */
function readWords(said) {
  const whole = said.trim().replace(/[.!]+$/, "");
  const wait = WISHES[0][1].test(plain(whole));
  const bare = wait ? whole : whole.replace(LEAD, "");
  const words = plain(bare);
  const wish = WISHES.find(([, test]) => test.test(words));
  if (wish) return { is: wish[0] };
  const hasLead = bare !== whole;
  const to = CHANGE.exec(bare);
  if (to) return { is: "change", what: to[1], to: tidy(to[2]), isSoft: !hasLead };
  const tell = TELL.exec(bare);
  if (tell) return { is: "change", what: tell[1], to: tidy(tell[2]), isSoft: true };
  const redo = REDO.exec(bare);
  if (redo) return { is: "change", what: redo[1], to: "", isSoft: !hasLead };
  if (ASKS.test(whole)) return { is: "help", question: whole };
  return null;
}

const tidy = (value) => value.trim().replace(/,? please$/i, "").replace(/^["“](.*)["”]$/, "$1").trim();
/** "Put Boston" and "it's Boston" both mean Boston. */
const bareAnswer = (said) => tidy(said.trim().replace(/^(?:(?:um+|well|just|i'?d say|i think|let'?s say|it'?s|that'?s|put|type|enter|pick|choose|select)\b[,:]?\s+)+/i, ""));

const isYes = (said) => /^(yes|y|yep|yeah|sure|ok|okay|right|correct|good|fine|perfect|looks good|sounds good|go ahead|use (this|it|that)|thats (right|fine|good|correct)|yes (please|use (it|this|that)|thats (right|fine|correct)|it is))$/.test(plain(said));
const isNo = (said) => /^(no|n|nope|nah|no thanks|not right|thats (wrong|not right)|no (thats|its) (wrong|not right))$/.test(plain(said));

const ALL = { ...Object.fromEntries(FIELDS.map(({ id }) => [id, "x"])), name: "x x" };
/** The common question that this is, such as "phone" for "Mobile number". */
const topicOf = (label) => answerFor(label, { about: ALL })?.id ?? null;

const SMALL = new Set("what which all a an the my your of for to is are do does did you i in on at and or number answer question field one".split(" "));
const mainWords = (value) => plain(value).split(" ").filter((word) => word && !SMALL.has(word));

/** The questions that someone means with a few words. More than one if it isn't clear. */
function findQuestions(what, questions) {
  const exact = questions.filter(({ label }) => plain(label) === plain(what));
  if (exact.length > 0) return exact;
  const topic = topicOf(what);
  const same = topic ? questions.filter(({ label }) => topicOf(label) === topic) : [];
  if (same.length > 0) return same;
  const words = mainWords(what);
  if (words.length === 0) return [];
  return questions.filter(({ label }) => {
    const known = mainWords(label);
    return words.every((word) => known.some((other) => other === word || (word.length > 3 && other.startsWith(word)) || (other.length > 3 && word.startsWith(other))));
  });
}

/** What the person said to almost the same question before. */
function lastTime(label, saved, company) {
  const words = new Set(mainWords(keyOf(label, company)));
  const digits = (set) => [...set].filter((word) => /\d/.test(word)).join();
  let best = null;
  for (const item of saved) {
    const other = new Set(mainWords(item.key));
    if (digits(words) !== digits(other) || ["not", "without", "never"].some((word) => words.has(word) !== other.has(word))) continue;
    const near = [...words].filter((word) => other.has(word)).length / Math.max(words.size, other.size, 1);
    if (near >= 0.6 && near > (best?.near ?? 0)) best = { near, item };
  }
  // What was said to one company can name it, so it never goes to another one unseen.
  return best && { ...best.item, near: best.near, isElsewhere: Boolean(best.item.company) && plain(best.item.company) !== plain(company) };
}

const MEANINGS = [
  [/sponsor/i, "They want to know if the company would have to apply for a work visa for you, now or later, such as an H-1B. Time on OPT or CPT doesn't need that, but what comes after it may."],
  [/export control|\bitar\b|u\.?s\.? person/i, "Some technology may only be shared with citizens, green card holders and a few others. They ask if that is you."],
  [/visa|immigration/i, "They want to know which visa or status you have now, such as F-1 OPT, H-1B or green card."],
  [/authori[sz]|eligible to work|right to work|work permit/i, "They ask if you may legally work in that country now. That is so for citizens, green card holders, and people with a valid work permit."],
  [/clearance/i, "A security clearance is a permission from the government to do secret work. Most people don't have one."],
  [/non-?compete|restrictive/i, "They ask if you signed something with another employer that keeps you from working here."],
  [/convict|felon|criminal/i, "They ask about your criminal record. Read the words in the page closely, because some things don't have to be told."],
  [/background check|drug/i, "They may check your past or ask for a test after an offer, and want to know if that is fine with you."],
  [/salary|compensation|\bpay\b|wage/i, "They want to know what you hope to earn. A range is fine, and so is \"open\" if the field takes words."],
  [/notice period/i, "How long you still have to work at your current job after you quit."],
  [/start date|available|earliest|when can you/i, "The first day you could work there."],
  [/relocat/i, "They ask if you would move to live near the office."],
  [/refer/i, "They ask if someone who works there told you about the job."],
  [/veteran|disabilit|gender|race|ethnic|hispanic|orientation/i, "Companies count this for their reports. You don't have to answer, and it shouldn't change your chances."],
  [/hear about|find (this|us)|source/i, "They want to know where you saw this job."],
];
/** What a question means, for the ones that come up all the time. */
function meaningOf(label, kind) {
  const found = MEANINGS.find(([test]) => test.test(label));
  if (found) return found[1];
  return whoAnswers(label, kind) === "promise" ? "It is a promise. A tick says that you agree, so read the words next to it in the page first." : "";
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const two = (value) => String(value).padStart(2, "0");
/** "January 15, 2027" the way a date field wants it. "" if it isn't clear. */
function readDate(value, kind) {
  const iso = /^(\d{4})-(\d\d?)(?:-(\d\d?))?$/.exec(value.trim());
  const us = /^(\d\d?)\/(?:(\d\d?)\/)?(\d{4})$/.exec(value.trim());
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?/i.exec(value);
  const year = /\b(19|20)\d\d\b/.exec(value)?.[0];
  let parts = null;
  if (iso) parts = [iso[1], iso[2], iso[3]];
  else if (us) parts = [us[3], us[1], us[2]];
  else if (named && year) parts = [year, MONTHS.indexOf(named[1].toLowerCase()) + 1, /\b(\d\d?)(?:st|nd|rd|th)?\b/.exec(value)?.[1]];
  if (!parts || (kind === "date" && !parts[2]) || parts[1] < 1 || parts[1] > 12) return "";
  if (kind === "month") return `${parts[0]}-${two(parts[1])}`;
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCDate() === Number(parts[2]) ? date.toISOString().slice(0, 10) : "";
}

/** An answer in the shape that the field takes. Throws words for the person if it can't be. */
function shapeFor({ kind, most, label = "" }, answer) {
  const again = (message) => Object.assign(new Error(message), { isAgain: true });
  let value = answer.trim();
  if (kind === "number") {
    // A phone number is one number, with or without its dashes.
    if (/^[+\d\s().-]+$/.test(value) && /phone|mobile|\bcell\b/i.test(label)) return value.replace(/\D/g, "");
    const found = [...value.matchAll(/((?<![\w.])-)?\d+(?:[.,]\d+)*(\s*k\b)?/gi)].map(([part]) => part);
    if (found.length === 0) throw again("This field only takes a number.");
    // "2 years and 6 months" or "3 to 5" would lose a part of it.
    if (found.length > 1) throw again("This field only takes one number.");
    const [mine, theirs] = [value, label].map((words) => /\b(year|month|week|day|hour)s?\b/i.exec(words)?.[1].toLowerCase());
    if (mine && theirs && mine !== theirs) throw again(`This field wants the number of ${theirs}s.`);
    const isThousand = /k$/i.test(found[0]);
    const digits = found[0].replace(/\s*k$/i, "").replace(/,(?=\d{3}(?!\d))/g, "").replace(",", ".");
    if (!Number.isFinite(Number(digits))) throw again("This field only takes a number.");
    value = isThousand ? String(Number(digits) * 1_000) : digits;
  } else if (kind === "url" && value && !/^https?:/i.test(value)) value = `https://${value}`;
  else if (kind === "email" && !/^\S+@\S+\.\S+$/.test(value)) throw again("This field takes an e-mail address.");
  else if (kind === "date" || kind === "month") {
    value = readDate(value, kind);
    if (!value) throw again(kind === "date" ? "I need a whole date, such as January 15, 2027." : "I need a month and a year, such as May 2027.");
  }
  if (most > 0 && value.length > most) {
    const digits = value.replace(/\D/g, "");
    // A phone number still fits without its dashes.
    if (/^[+\d\s().-]+$/.test(value) && digits.length <= most) return digits;
    if (/^[+\d\s().-]+$/.test(value) && digits.length === 11 && digits.startsWith("1") && most === 10) return digits.slice(1);
    throw again(`There is only room for ${most} letters, and this has ${value.length}.`);
  }
  return value;
}

module.exports = { bareAnswer, findQuestions, isNo, isYes, lastTime, meaningOf, plain, readWords, shapeFor, topicOf };
