// Works out what a question of a job form is really about. The same thing is asked in many
// words, and one small word can turn it around, so a question only counts as a common one
// if all of its words fit. Anything that isn't clear stays unknown, and the person is asked.

const STATES = Object.fromEntries("AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|DC District of Columbia".split("|").map((item) => [item.slice(0, 2).toLowerCase(), item.slice(3).toLowerCase()]));
/** Places outside the US that forms name. What the person said is about the US, so it doesn't count there. */
const ABROAD = /\b(canad\w+|united kingdom|u\.?k\.?|great britain|british|england|scotland|wales|german\w*|france|french|india|indian|ireland|irish|netherlands|dutch|belgium|luxembourg|spain|spanish|portugal|italy|austria|poland|polish|czech\w*|romania|bulgaria|hungary|greece|denmark|norway|finland|estonia|latvia|lithuania|ukraine|turkey|australia\w*|new zealand|singapore|japan\w*|china|hong kong|taiwan|korea|philippines|vietnam|indonesia|malaysia|thailand|pakistan|bangladesh|brazil|mexico|argentina|chile|colombia|costa rica|israel|uae|dubai|emirates|saudi arabia|egypt|nigeria|kenya|south africa|sweden|swedish|switzerland|swiss|europe\w*|e\.?u\.?|eea|schengen|emea|apac|latam|london|berlin|munich|hamburg|paris|amsterdam|dublin|toronto|vancouver|montreal|bangalore|bengaluru|hyderabad|mumbai|pune|tokyo|zurich|tel aviv|sydney|melbourne|warsaw|krakow|barcelona|madrid|lisbon|stockholm|(?:another|other|foreign) countr(?:y|ies)|iran|cuba|syria|russia)\b/i;

const plain = (text) => String(text ?? "").toLowerCase().replace(/['’]/g, "").replace(/\((required|optional)\)/g, " ").replace(/[^\p{L}\d+#]+/gu, " ").trim();

/** One way to write quotes, "USA" and short forms, so that the rules don't have to know them all. */
function tidy(raw) {
  let text = String(raw ?? "").replace(/[’‘`´]/g, "'").replace(/[*✱]|\((required|optional)\)/gi, " ").replace(/\s+/g, " ").trim();
  text = text.replace(/\b(the )?(united states( of america)?|u\.? ?s\.? ?a\.?(?![a-z])|u\. ?s\.?(?![a-z]))/gi, "USA").replace(/\b(in|within|the) (the )?us\b/gi, "$1 USA").replace(/\bthe USA\b/gi, "USA");
  if (/[a-z]/.test(text)) text = text.replace(/\bUS\b/g, "USA");
  return text.replace(/\be\.g\./gi, "eg").replace(/\bi\.e\./gi, "ie").replace(/\bph\.d\.?/gi, "PhD").replace(/\b([BM])\.([SA])\.?(?=\W|$)/g, "$1$2").trim();
}

/** Puts "this company" where the name of the company is. */
function hideCompany(text, company) {
  const name = String(company ?? "").replace(/[\s,]+(inc|llc|ltd|corp|corporation|gmbh|co|plc)\.?$/i, "").trim();
  if (name.length < 2 || (/^(linkedin|github)$/i.test(name) && text.length < 40)) return text;
  const safe = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(?<![\\p{L}\\d])${safe}(?:'s)?(?![\\p{L}\\d])`, "giu"), (found) => (/^[\p{Ll}]/u.test(found) ? found : "this company"));
}

const spellOut = (text) => plain(text.replace(/\bwon't\b/gi, "will not").replace(/\bcan(?:'t|not)\b/gi, "can not").replace(/n't\b/gi, " not"));

/** Is this about one company? Such answers never go to another one. */
const isTheirs = (text) => {
  const words = ` ${plain(text)} `.replace(/ (tell|let|give|show|send|help) us /g, " ");
  return (
    / (this|the|our|that) (company|organi[sz]ation|firm|employer|role|position|job|team|opportunity|opening|vacancy|posting|office|internship|program|location|site|mission|product|products) /.test(words) ||
    / (us|our|ours|we|here) /.test(words) ||
    / (why (do|are|would|did) you|what (excites|interests|attracts|motivates|draws)|interested in|cover letter|motivation letter|how did you (hear|find|learn)|referred|referral|referrer|refer you|former employee|current employee|(previously|ever|already) (applied|interviewed|worked for)|applying|applied|interviewed|relatives?|family members?) /.test(words)
  );
};

/** What goes in front of a question and behind it without changing it. */
const LEAD = /^(?:please|kindly|and|also|enter|provide|list|share|type|add|give|state(?= (?:your|the|what|when|how) )|specify|include|indicate|select|choose|tell|let|know|confirm|verify|what|which|whats|is|are(?! you\b)|was|were(?! you\b)|your|the|a|an|us|with|link to|(?:the )?(?:url|link) (?:to|of|for)|my|if (?:hired|offered|selected|accepted|you are (?:hired|selected))(?: (?:for|by|this|the|role|position|job|company|a))*|for this (?:role|position|job)) /;
const TAIL = / (?:if (?:any|applicable|available|known|you have (?:one|any)|relevant)|here|below|as (?:it|they|shown|listed|written) .*|please|in full|right now|at (?:this time|the moment|present))$/;
function strip(words) {
  let text = words;
  for (let next = ""; next !== text; ) {
    next = text;
    text = text.replace(LEAD, "").replace(TAIL, "");
  }
  return text;
}

const FOR_JOB = "(?: (?:with|at|for|in|on|us|this|the|our|a|new|company|role|position|job|if|hired|here|work|working|team|opportunity|usd|usa|dollars|per|year|annual|annually))*";
const LIVE = "(?:live|living|reside|residing|located|based)";
const NOW = "(?:currently |presently |now )?";
const WHERE = `(?:do|are) you ${NOW}${LIVE}(?: in| at)?(?: currently| now)?`;
const HEAR = "(?:first )?(?:hear|heard|learn|learned|find|found|come across|came across|discover|discovered)(?: out)?";
const all = (part) => new RegExp(`^(?:${part})$`);
/** A question made only of these words, with at least one of the main ones. */
const madeOf = (main, words) => {
  const known = new Set(`${main} ${words}`.split(" "));
  const needed = new Set(main.split(" "));
  return { test: (core) => core.split(" ").every((word) => known.has(word)) && core.split(" ").some((word) => needed.has(word)) };
};

/** Fields of a form. Every word has to fit, so "manager's e-mail" isn't "e-mail". */
const LABELS = [
  ["firstName", all("(?:legal |official )?(?:first|given|fore) ?(?:legal )?names?|first|forename|vorname")],
  ["firstName", all("(?:preferred|chosen) (?:first |given )?name|nickname|preferred name or nickname|name (?:do )?you (?:go by|prefer)|(?:first )?name do you prefer to be called"), "preferred"],
  ["lastName", all("(?:legal |official )?(?:last|family) ?(?:legal )?names?|last|surname|(?:last|family) name surname|surname (?:last|family) name|nachname")],
  ["lastName", all("preferred (?:last|family) name"), "preferred"],
  ["name", madeOf("name", "full legal complete candidate applicant candidates applicants first last and of")],
  ["email", all("(?:(?:primary|personal|preferred|contact|confirm|re enter|reenter|verify|candidate|applicant|best|valid) )*e ?mail(?: address| id)?")],
  ["phone", all("(?:(?:mobile|cell|cellular|home|primary|personal|contact|preferred|daytime|best|candidate) )*(?:tele)?(?:phone|mobile|cell)(?: phone)?(?: number| no)?|(?:primary )?contact number|(?:best )?(?:phone )?number to reach you(?: at)?")],
  ["address", all("(?:full|complete)(?: (?:home|current|mailing|street|postal|residential))* address|(?:street )?address city state(?: and)?(?: zip| zip code)?"), "whole"],
  ["address", all("(?:(?:home|current|mailing|residential|physical|postal|street) )*address(?: line)?(?: 1| one)?|street(?: name)?(?: and (?:house )?number)?|address street")],
  ["zip", all("(?:home |current )?(?:zip|postal|post) ?code|postcode|zip|zip (?:code )?(?:or )?postal(?: code)?|postal(?: code)? zip(?: code)?")],
  ["city", all("city (?:and |or |)?(?:state|state province|state of residence|state and country)|(?:current |present )?(?:location|place of residence)(?: city state)?|where (?:do|are) you (?:do|are)|(?:city and state|city state) " + WHERE + `|where ${WHERE}`), "whole"],
  ["city", all(`(?:(?:current|home) )*(?:city|town|city town|city or town)(?: of residence)?|(?:city|town) ${WHERE}`)],
  ["state", all(`(?:(?:current|home|usa) )*(?:state|province|region)(?: (?:or |)(?:state|province|region|territory|county))*(?: of residence)?|(?:usa )?state(?: or province| province)? ${WHERE}`)],
  ["country", all(`(?:(?:current|home) )*country(?: region| or region)?(?: of (?:current )?residence)?|country ${WHERE}`)],
  ["pronouns", all("(?:(?:preferred|personal|gender) )*pronouns?(?: (?:do|should) (?:you|we) use.*)?")],
  ["visa", all(`(?:(?:current|present|usa|immigration|work|employment) )*(?:visa|immigration|work authori[sz]ation|employment authori[sz]ation)(?: (?:status|type|category|classification))+(?: in usa)?|(?:type|kind) of (?:work |usa )*(?:visa|work authori[sz]ation) (?:do|are) you ${NOW}(?:have|hold|holding|on)(?: in usa)?|(?:current )?(?:visa|immigration|work authori[sz]ation) status(?: do you have| are you on)?|visa (?:do|are) you ${NOW}(?:have|hold|holding|on)(?: in usa)?|current visa`)],
  ["start", all(`(?:(?:desired|preferred|earliest|available|expected|anticipated|possible|potential|target|ideal|proposed|soonest|tentative|availability) )+(?:possible |available )?(?:start|starting|joining)(?: date)?(?: of availability)?${FOR_JOB}|(?:available start date|earliest availability|availability to start|available to start|date available(?: to start| for work)?|available from|earliest date of availability)${FOR_JOB}|(?:when|how soon|(?:the )?(?:earliest|soonest)(?: possible)? date(?: that)?) (?:(?:can|could|would|will|are|you) )+(?:(?:be|able|available|ready|free|to) )*(?:start|begin|join)(?: work| working| employment)?${FOR_JOB}`)],
  ["pay", all(`(?=.*\\b(?:expect\\w*|desired|target|require\\w*|preferred|anticipated|ask)\\b)(?:(?:desired|expected|target|anticipated|preferred|required|annual|yearly|base|hourly|gross|salary|compensation|pay|wage|asking) )*(?:salary|compensation|pay|wage|remuneration|rate)(?: (?:or|and|hourly|base|range|rate|expectations?|requirements?|desired|expected|target|per|hour|year|annually|annum|amount|usd|in|compensation|salary))*${FOR_JOB}|(?:annual |base |hourly )?(?:salary|compensation|pay|rate)(?: range| rate)? (?:are|do|would) you (?:expect|expecting|looking|seeking|hoping|require|like|want|targeting)(?: for| to earn| to make| to be paid)?${FOR_JOB}|how much (?:do|would) you (?:expect|like|want) to (?:earn|make|be paid)${FOR_JOB}`)],
  ["heard", all(`(?:how|where) (?:did |have )?you ${HEAR}(?: (?:about|of))? (?:us|this|our|the|usa).*|how did you hear(?: about)?|how you heard|(?:(?:referral|application|job|candidate|applicant) )?source`)],
  ["degree", madeOf("degree education", "highest level of educational academic attained attainment completed obtained earned achieved received you have ve that type held do hold s completed name formal")],
  ["major", all("(?:(?:primary|college|university|academic|degree) )*(?:major|field of study|area of study|course of study|discipline)(?: (?:or )?(?:field of study|area of study|discipline|major|s))*|(?:did|do) you (?:study|major in)|what (?:did|do) you (?:study|major in)")],
  ["graduation", all("(?:(?:expected|anticipated|projected|estimated|actual|college|university|your) )*graduation(?: (?:date|year|month|and|or))*|(?:expected |anticipated )?(?:date|year|month|month and year) of graduation|(?:when|(?:what |which )?(?:month and year|year|month)) (?:do|did|will|are|would) you (?:(?:expect|plan|anticipate|expecting|planning|to|be) )*graduat(?:e|ing)(?: from (?:your )?(?:college|university|school|current program|program))?")],
  ["gpa", madeOf("gpa grade", "point average cumulative overall current college university final on a out of 4 0 00 scale")],
  ["school", madeOf("school university college institution", "name of current currently most recent recently or and last latest attended attending attend you do did are have go to educational academic")],
  ["company", madeOf("company employer", "name of current currently most recent latest present last or the")],
  ["title", all("(?:(?:current|most recent|latest|present|last|or) )+(?:job |position )?(?:title|role|position)|(?:job|position) title")],
  ["years", madeOf("years", "how many total number of professional work working overall experience do you have in currently")],
];
const LINKS = { linkedin: "linkedin", github: "github", website: "website", portfolio: "website", blog: "website", homepage: "website" };
const LINK_WORDS = new Set("profile profiles url urls link links page address account public personal professional online own other site or your any relevant to the a an gitlab bitbucket https www com web".split(" "));

/** The links that a question asks for, in its order. Null if it asks for more than that. */
function linksIn(core) {
  const words = core.replace(/^do you have (a|an|any) /, "").replace(/linked in\b/g, "linkedin").replace(/git hub\b/g, "github").replace(/web ?(site|page)\b/g, "website").replace(/personal site\b/g, "website").split(" ");
  const found = [...new Set(words.map((word) => LINKS[word]).filter(Boolean))];
  const isAll = words.includes("and") && found.length > 1;
  return found.length > 0 && !isAll && words.every((word) => LINKS[word] || LINK_WORDS.has(word) || word === "and") ? found : null;
}

const LEVELS = [
  ["school", /\b(high school|secondary school|ged|diploma)\b/],
  ["bachelor", /\b(undergrad(uate)?|bachelor'?s?)( degree| level| school| university| college)?\b/],
  ["phd", /\b(phd|doctoral|doctorate)( degree| program)?\b/],
  ["master", /\b(master'?s?|graduate|postgraduate|grad)( degree| level| school| program)?\b/],
];

const CAN_WORK = /\b(?:are|is|be) you [\w ]{0,40}?\b(?:authori[sz]ed|eligible|permitted|entitled|legally (?:able|allowed|authori[sz]ed|permitted)|allowed)\b[\w ]{0,20}?\bwork\b|\b(?:have|hold|possess)\b[\w ]{0,40}?\b(?:right|authori[sz]ation|permission|permit|eligibility)\b(?: to (?:legally |lawfully )?work\b)?|\bcan you (?:legally|lawfully) (?:be employed|work)\b/;
const NEEDS_SPONSOR = /\b(?:requir|need|request|seek)\w*\b.{0,120}?\bsponsor\w*|\bsponsor\w*\b.{0,60}?\b(?:requir|need|necessary)\w*/;
/** All that may follow "authorized to work" without changing what is asked. */
const WORK_PLACE = /^(?: (?:in|within|the|usa|this|country(?! (?:where|in|for|to|that|you))|for|company|us|our|legally|lawfully|here|as|at|of|today))*(?: (?:country|location|state|region|place|jurisdiction)s?(?: (?:where|in which|for which|to which|that|you|are|applying|this|the|job|role|position|is|located|based|to|for|in))+)?$/;
const NEGATED = /\b(not|no|never|unable|neither|nor|outside|unless|except|refuse\w*|decline|other than|unwilling|prevent\w*|prohibit\w*|restrict\w*|oppos\w+|object\w*|problem|issues?|concerns?|avoid|exempt|barriers?|difficult\w*|hesita\w+|reluctant|lack|only|that requires?|ended)\b/;
/** Any other start, such as "Is it a problem" or "Have you ever", asks something else. */
const ASKS_NOW = /^(?:are|do|does|will|would|can|could|may|should) (?:you|this company|we|our company)\b/;
const SPONSOR_ALIAS = /\b(opt|cpt|i ?983|stem)\b/;

/** Now, later, or both. "Do you need it now?" isn't "will you ever need it?" */
function timeIn(words) {
  const later = /\b(future|later|ever|eventually|any (time|point))\b/.test(words);
  const now = /\b(now|current(ly)?|today|at this time|present(ly)?|immediately)\b/.test(words);
  return later && now ? "both" : later ? "later" : now ? "now" : "";
}

function scopeIn(text) {
  if (ABROAD.test(text.replace(/new mexico/gi, ""))) return "abroad";
  if (/\bUSA\b/.test(text)) return "usa";
  return /\b(country|location|region|jurisdiction|place)\b/i.test(text) ? "job" : "";
}
/** Where a job is: "usa", "abroad" or "" if it doesn't say. */
function countryOfJob(place) {
  const text = tidy(place);
  if (!text) return "";
  const isHere = /\bUSA\b/i.test(text) || [...text.matchAll(/,\s*([A-Z]{2})\b/g)].some(([, code]) => STATES[code.toLowerCase()] && code !== "IN" && code !== "DE" && code !== "CA") || Object.values(STATES).some((name) => name !== "georgia" && new RegExp(`\\b${name}\\b`, "i").test(text)) || /\b(san francisco|new york|los angeles|seattle|boston|chicago|austin), /i.test(`${text}, `);
  const isAway = ABROAD.test(text.replace(/new mexico/gi, ""));
  return isHere && isAway ? "mixed" : isHere ? "usa" : isAway ? "abroad" : "";
}

/** A question that can be answered with yes or no. */
function shapeOf(words) {
  if (/^(are|is|do|does|did|have|has|had|can|could|will|would|were|was|may|should|whether|if)\b/.test(words)) return "yesno";
  if (/^(what|which|when|where|who|whom|whose|why|how)\b/.test(words)) return "open";
  return /\b(are|do|have|will|can|would|did) you\b/.test(words) && !/\b(what|which|when|where|who|why|how)\b/.test(words) ? "yesno" : "label";
}

const isFollowUp = (sentence) => /^(if (yes|so|no|not|other|applicable|you (answered|selected|chose|said))|please (explain|specify|describe|elaborate|provide (more |further )?(details?|an explanation|information)))\b/i.test(sentence);

/**
 * @returns {{ topic: string | null, part: string, links?: string[], level: string, scope: string, time: string, shape: "yesno" | "open" | "label", words: string, text: string, notes: string, isTheirs: boolean, isUnclear: boolean, hasFollowUp: boolean, noSponsor: boolean }}
 */
function readQuestion(raw, company = "") {
  const text = hideCompany(tidy(raw), company);
  const notes = [...text.matchAll(/\(([^)]*)\)/g)].map((item) => item[1]).join(" ");
  const body = text.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").replace(/ ([?.,:;!])/g, "$1").trim();
  const sentences = body.split(/(?<=[?!.:;])\s+(?=["'A-Z\d])/).filter(Boolean);
  const asked = sentences.filter((item) => /\?["')\s]*$/.test(item));
  const main = asked.find((item) => !isFollowUp(item)) ?? sentences.find((item) => !isFollowUp(item)) ?? "";
  const rest = sentences.filter((item) => item !== main);
  const words = spellOut(main)
    .replace(/^(?:(?:please|kindly) )?(?:confirm|indicate|specify|state|select|tell us|let us know|advise)(?: (?:if|whether|that))? you\b/, "whether you")
    .replace(/^whether you (are|have|will|can|do|would) /, "$1 you ")
    .replace(/^whether you /, "do you ")
    .replace(/^i (am|will|can|would) /, (_all, verb) => `${verb === "am" ? "are" : verb} you `)
    .replace(/^i (?=have|require|need|live|reside|hold)/, "do you ")
    .replace(/^(?:if (?:hired|offered|selected|accepted)(?: (?:for|by|this|the|role|position|job|company|a))*|for this (?:role|position|job)|upon hire|at the time of hire|as of today) /, "")
    // Two times in one question are still one question.
    .replace(/\b(do|are|will|would) you (now |currently |presently |)?(?:and )?or (?:will|would|do) you\b/g, "$1 you $2or")
    .trim();
  const shape = shapeOf(words);
  const read = {
    topic: null, part: "", level: "", shape, words, text, notes,
    scope: scopeIn(text), time: timeIn(spellOut(text)),
    isTheirs: isTheirs(text),
    hasFollowUp: rest.some(isFollowUp) || /\bif (yes|so|no|not)\b/.test(`${words} ${plain(notes)}`),
    noSponsor: rest.some((item) => /sponsor/i.test(item)),
    // Two questions in one, or one that says itself what to pick.
    isUnclear:
      asked.filter((item) => !isFollowUp(item)).length > 1 ||
      (words.match(/\b(are|do|will|can|have|would|did|could) you\b/g) ?? []).length > 1 ||
      /\b(select|choose|answer|check|mark|put|enter)\b.{0,15}\b["']?(yes|no)\b/i.test(text) ||
      /^if\b/.test(words) ||
      !main,
  };
  if (read.isUnclear) return read;
  return Object.assign(read, shape === "yesno" ? yesNoTopic(read) : labelTopic(read));
}

/** The common yes-or-no questions. */
function yesNoTopic({ words, notes, text }) {
  const links = linksIn(words);
  if (links) return { topic: "link", links };
  if (!ASKS_NOW.test(words)) return {};
  const full = `${words} ${spellOut(notes)}`;
  if (/sponsor/.test(words)) {
    const without = /\bwithout\b.{0,100}?\bsponsor\w*(?: visa| support)?/.exec(words);
    if (without) {
      const others = words.replace(without[0], " ");
      const isPlain = /\b(work\w*|employ\w*|authori[sz]ed)\b/.test(others) && !NEGATED.test(others) && !/sponsor|\bor\b/.test(others.replace(/\b(now|current|currently|future) or\b/g, " "));
      return isPlain ? { topic: "freely" } : {};
    }
    if (NEGATED.test(words)) return {};
    const need = NEEDS_SPONSOR.exec(words);
    const right = CAN_WORK.exec(words);
    return need && !(right && right.index <= need.index) ? { topic: "sponsorship" } : {};
  }
  if (NEGATED.test(words)) return {};
  const right = CAN_WORK.exec(words);
  if (right) {
    const tail = words.slice(right.index + right[0].length);
    return right.index < 12 && !new RegExp(`\\b${LIVE}\\b`).test(words.slice(0, right.index + right[0].length)) && WORK_PLACE.test(tail) && !/\b(any|unrestricted|permanent|permanently|indefinitely|proof|provide|remotely)\b/.test(words) ? { topic: "authorized" } : {};
  }
  if (/\b(18|eighteen)\b/.test(words)) {
    return /\b(years?|age|older|over)\b/.test(words) && !/\b(under|younger|less|if|experience|permit|months?)\b/.test(full) && (words.match(/\d+/g) ?? ["18"]).every((item) => item === "18") ? { topic: "adult" } : {};
  }
  if (/\brelocat/.test(words)) {
    if (/\b(assist\w*|expenses?|costs?|cost|support|package|paid|own|require|need|ever|days|weeks|months|and|abroad|international\w*)\b/.test(full)) return {};
    if (ABROAD.test(text.replace(/new mexico/gi, ""))) return {};
    return { topic: "relocate", part: new RegExp(`\\b(${LIVE}|local|commut\\w*|already)\\b`).test(words) ? "orLives" : "" };
  }
  if (new RegExp(`^(are|do) you ${NOW}(?:(?:physically|already|permanently) )?${LIVE}\\b`).test(words) && !/\b(willing|able|authori[sz]\w+|eligible|plan\w*|open|commut\w*)\b/.test(words)) return { topic: "lives" };
  const isAble = /\b(able|willing|comfortable|available|open|can|could|would|will|commit|happy|ok|okay|fine)\b/.test(words);
  if (isAble && /\b(on ?site|in (?:the |our |an |this |company )*(?:[\w]+ ){0,2}?offices?|to (?:the|our) (?:[\w]+ ){0,3}?office|in person|hybrid|commut\w*)\b/.test(words)) {
    return /\b(interviews?|prefer|travel|client|customer|weekends?|nights?|overtime|shifts?|remote|remotely|or|experience|drive|license)\b/.test(words) ? {} : { topic: "onsite" };
  }
  if (/^(are you |do you (?:currently )?(?:hold|have) )/.test(words) && words.split(" ").length <= 16 && visaKinds(words).size > 0 && !/\b(eligible|ever|previous\w*|will|plan\w*|need|require\w*|apply\w*|applied|future|extension|experience|transfer|dual)\b/.test(full)) return { topic: "visaIs" };
  return {};
}

/** The common fields of a form. */
function labelTopic({ words, notes, shape }) {
  const bare = strip(words);
  const links = linksIn(bare);
  if (links) return { topic: "link", links };
  const level = LEVELS.find(([, test]) => test.test(bare) && !/\bgraduate from\b/.test(bare))?.[0] ?? "";
  const cores = [bare, ...(level ? [bare.replace(LEVELS.find(([name]) => name === level)[1], " ").replace(/\s+/g, " ").trim()] : [])];
  for (const [index, core] of cores.entries()) {
    const found = LABELS.find(([, test]) => test.test(core));
    if (!found) continue;
    let [topic, , part = ""] = found;
    // "High school name" isn't "name".
    if (index > 0 && !["degree", "gpa", "major", "school", "graduation"].includes(topic)) return {};
    // "Education" is a heading, "years" alone could be anything, and "grade" isn't a GPA.
    if (topic === "degree" && !/\b(highest|level|degree)\b/.test(core)) return {};
    if (topic === "years" && !/experience/.test(core)) return {};
    if (topic === "gpa" && (/^gpa scale$/.test(core) || !/gpa|point average/.test(core) || /\b(out of|scale)\b.*\b(5|10|100)\b|\b(5|10|100)\b.*\bscale\b/.test(plain(notes)))) return {};
    if (topic === "address" && /city|zip/i.test(notes)) part = "whole";
    if (topic === "city" && part === "whole" && /^city(?! state)(\W|$)/i.test(notes)) part = "";
    if (part === "preferred" && /different|differs|other than/i.test(notes)) return {};
    if (topic === "name" && /last\W.*first/i.test(notes)) return {};
    if (topic === "degree" && /\b(completed|obtained|attained|attainment|earned|achieved|received|have|hold|held)\b/.test(`${core} ${plain(notes)}`)) part = "done";
    if (topic === "graduation") part = /year/.test(core) && !/month|date/.test(core) ? "year" : /month/.test(core) && !/year|date/.test(core) ? "month" : "";
    return { topic, part, level: index > 0 ? level : "" };
  }
  if (shape === "label" && !NEGATED.test(words)) {
    if (/^(?:(?:legal|usa) )*(?:work|employment) (?:authori[sz]ation|eligibility)(?: in usa)?$/.test(bare)) return { topic: "authorized" };
    if (/^(?:(?:visa|immigration|employment|work) )*sponsorship(?: (?:required|needed|requirements?))?$/.test(bare)) return { topic: "sponsorship" };
  }
  return {};
}

const VISAS = [
  ["stem", /\bstem\b/], ["opt", /\bopt\b/], ["cpt", /\bcpt\b/], ["f1", /\bf ?1\b/], ["h1b", /\bh ?1 ?b1?\b/], ["h4", /\bh ?4\b/], ["tn", /\btn\b/], ["j1", /\bj ?1\b/], ["l1", /\bl ?1[ab]?\b/],
  ["l2", /\bl ?2\b/], ["o1", /\bo ?1\b/], ["e3", /\be ?3\b/], ["ead", /\bead\b/], ["green", /\bgreen ?card\b|\bpermanent resident\b|\blpr\b/], ["citizen", /\bcitizens?\b/], ["refugee", /\b(refugee|asylee|asylum)\b/],
];
/** The kinds of status that a text names. OPT is a part of F-1. */
function visaKinds(text) {
  const found = new Set(VISAS.filter(([, test]) => test.test(plain(text))).map(([name]) => name));
  if (found.has("stem") || found.has("opt") || found.has("cpt")) found.delete("f1");
  if (found.has("stem")) found.delete("opt");
  return found;
}

module.exports = { ABROAD, STATES, SPONSOR_ALIAS, countryOfJob, hideCompany, isTheirs, plain, readQuestion, spellOut, tidy, visaKinds };
