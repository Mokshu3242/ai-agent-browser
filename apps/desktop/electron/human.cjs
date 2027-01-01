// Keeps what is written for the person in their own voice, and true. It knows the words
// that models overuse, compares a new text with the person's own lines, and says in
// plain words what is off, so that a model can try once more. It never hides anything
// in a text and never adds mistakes.

/** Words and phrases that people hardly write, and models do all the time. Everyday meanings such as "test harness" are left out. */
const STIFF = new RegExp(
  `\\b(${[
    "leverag(?:e|es|ed|ing)(?! ratio)", "spearhead\\w*", "utili[sz](?:e|es|ed|ing)", "seamless\\w*", "cutting-edge", "state-of-the-art(?! (?:baselines?|results?|benchmarks?|accuracy|scores?))",
    "showcas(?:ed|ing)", "showcases? (?:my|our|the|how|a)", "delv(?:e|es|ed|ing)", "pivotal(?! (?:cloud|tracker))", "synerg\\w*", "innovative", "passionate(?:ly)?", "comprehensive(?:ly)?(?! exam)",
    "streamlin(?:e|es|ed|ing)", "harness(?:ed|ing)", "harness the", "foster(?:s|ed|ing)", "foster (?!care|famil|home|child|parent)\\w+", "underscor(?:es|ed|ing)", "underscore the", "meticulous\\w*", "holistic\\w*", "transformative", "groundbreaking",
    "empower(?:s|ed|ing)?(?= )", "elevat(?:e|es|ed|ing)(?! (?:privileg|permission|access|risk|level|temperature))", "testament to", "tapestry", "(?:ever|rapidly)[- ](?:evolving|changing)", "fast-paced", "resonat(?:e|es|ed|ing)", "align(?:s|ed)? (?:perfectly|closely|seamlessly)",
    "(?:proven )?track record", "dynamic (?:environments?|teams?|workplaces?|settings?|professionals?|individuals?|compan(?:y|ies)|landscapes?|fields?)",
    "orchestrat(?:ed|ing) (?:cross|initiative|effort|the (?:development|delivery))\\w*", "champion(?:ed|ing)", "cross-functional initiatives", "invaluable", "a wealth of", "unique blend", "unique combination", "results-driven", "highly motivated", "self-starter",
    "in today's (?:\\S+ ){0,4}(?:world|landscape|age|era|market)", "at the forefront of", "at the intersection of", "the intersection of", "the intricacies of", "navigat(?:e|ed|ing) (?:the )?complex\\w*", "tackl(?:e|ed|ing) complex", "complex challenges",
    "honed? my", "moreover", "furthermore", "well-equipped", "ideal candidate", "perfect (?:fit|match|opportunity)", "valuable (?:asset|insights|addition)", "(?:meaningful|lasting|impactful|tangible) (?:impact|results|difference|contributions?)", "make a difference",
    "exceed(?:s|ed|ing)? expectations", "commitment to (?:excellence|innovation|quality|\\w+ing)", "writing to express", "deep(?:ly)? understanding", "strong foundation", "drive (?:innovation|impact|growth|results|success)", "driving (?:innovation|efficiency|impact|growth|results|success)",
    "data-driven (?:decision|insight|solution|culture)\\w*", "robust(?:,| and) scalable", "scalable(?:,| and) robust", "problem-solving (?:skills|abilities)", "continued success", "unlock(?:s|ed|ing)? (?:the|new|valuable|potential)\\b", "played an? (?:\\w+ )?role", "with ease", "thriv(?:e|es|ed|ing) (?:in|on)", "stands as", "motivated by", "a privilege", "journey into", "strengthened my", "common goal", "my (?:\\w+ )?abilit(?:y|ies) to",
    "impactful", "user-centric", "revolutioni[sz]\\w*", "actionable insights", "equipped me with", "proven ability", "hit the ground running", "(?:my|your|our) (?:career )?(?:goals|values|aspirations|mission) (?:deeply )?align\\w*", "align(?:s|ed)? (?:\\w+ )?with (?:my|your)", "keen interest", "strive to",
    "push(?:es|ing)? (?:the )?boundaries", "esteemed", "renowned", "rewarding experience", "shaped my", "sharpened my", "look forward to (?:discussing how|contributing|the (?:possibility|opportunity))", "power (?:to transform|of (?:ai|technology|data))", "add value", "brilliant minds", "best-in-class", "forward-thinking", "sets me apart", "bridg(?:e|es|ed|ing) the gap", "learn from the best", "truly remarkable", "immediate impact", "excellent addition", "drive outcomes", "embrace new", "collaborative (?:mindset|culture)", "top choice",
  ].join("|")})(?!\\w)`,
  "gi",
);
/** Feelings that only the person can claim. */
const FEELING = /\bI(?:'m| am| was| have been| feel)? (?:\w+ ){0,2}?(excited|thrilled|eager|honou?red|delighted|fascinated|inspired|impressed|captivated|enthusiastic|passionate|love|adore|admire|enjoy|drawn to|proud)\b|\b(my (?:passion|love|enthusiasm|fascination|dream)|dream (?:job|company|role)|excites me|inspires me|truly inspiring|pride myself|excitement)\b/gi;
/** Says something nice that could be about anybody. */
const GENERIC = /\b((?:strong|excellent|exceptional|outstanding|great) (?:\w+ )?(?:communication|interpersonal|analytical|organi[sz]ational|leadership|teamwork|people) (?:skills|abilities)|work ethic|an? (?:quick|fast) learner(?! when)|team player|great fit|good fit|strong fit|attention to detail|detail-oriented|hard[- ]working|(?:my|our) (?:\w+ )?(?:skill ?set|versatility|adaptability|dedication)|technical expertise|commitment|contribut\w+ to (?:your|the) (?:\w+(?:'s)? ){0,2}(?:team|success|mission|growth)|best practices|continuous improvement|high-quality|user-friendly|industry leader|importance of|complex problems|the skills (?:needed|necessary)|(?:grow|learn) and (?:grow|learn)|confident (?:that|in)|always been|scalable solutions|solid foundation|take pride|reputation|user satisfaction|optimal \w+|(?:significant|substantial|notable) improvements?|operational efficiency|clean, maintainable|new challenges|positive change|cross-functionally|intuitive (?:interfaces?|experiences?|solutions?)|overall (?:performance|efficiency|quality|success))\b/gi;
const VAGUE = "scalab\\w*|reliab\\w*|performance|efficien\\w*|accura\\w*|quality|productivity|collaborat\\w*|teamwork|communication|innovation|growth|success|engagement|satisfaction|experiences?|creativity|adaptability|flexibility|usability|maintainability|robustness|perseverance|dedication|resilience|problem-solving|leadership|integrity|excellence|versatility|decision-making|impact|insights|outcomes|operations|understanding|security";
const VAGUE_WORD = new RegExp(`\\b(?:${VAGUE})\\b`, "i");
/** Words that say little by themselves. Three in a sentence without one fact, and it says nothing. */
const AIRY = /\b(?:strong|advanced|efficient|effective(?:ly)?|valuable|talented|brilliant|challeng(?:es?|ing)|excellent|exceptional|meaningful|real-world|complex|intelligent|diverse|deep(?:ly)?|truly|constantly|successfully|closely|significant(?:ly)?|skills?|abilit(?:y|ies)|opportunit(?:y|ies)|contributions?|contribute|solutions?|outcomes?|alignment|stakeholders?|proficiency|expertise|knowledge|passion|growth|grow|excellence|innovation|quality|value|professionals?|background|qualifications|experiences?|prepared|focus|standards?|curious|curiosity|embrace|drive|seek|possess|expand|optimal|scalab\w+|performance|success|impact|journey|vision|dedicat\w+|ideal|addition|keen|mindset|techniques|leadership|collaboration|transparency|continuous(?:ly)?|determination|resilience|creativity|(?:technical )?foundation|genuine(?:ly)?|enthusiasm|exciting|incredible|remarkable|robust|productivity|enhanced|critical|(?:business )?needs|objectives|sensitive|approach|maximi[sz]e|accelerate|prospect|career)\b/gi;
/** ", enhancing the user experience" at the end of a sentence. */
const TAIL = /,\s+(?:(?:and|thereby|thus|ultimately|significantly|further|greatly)\s+)*(enhanc|ensur|enabl|improv|optimi[sz]|boost|driv|foster|facilitat|empower|highlight|demonstrat|showcas|underscor|strengthen|reinforc|provid|promot|contribut|support|allow|increas|maximi[sz]|elevat)ing\b([^,.;]*(?:, [^,.;]*)*)/gi;
/** "X, Y, and Z", with one to four words each. */
const TRIPLET = /((?:[\w'+#./-]+ ){0,3}[\w'+#./-]+), ((?:[\w'+#./-]+ ){0,3}[\w'+#./-]+),? (?:and|or) ((?:[\w'+#./-]+ ?){1,3})/gi;
const CONTRAST = /\bnot (?:only|just|merely|simply)\b[^.?!]{3,120}?(?:\bbut\b|\balso\b|[,;] (?:it|they|I|we|this)\b)|\bmore than just\b/i;
const GAP = /\[[^\]\n]{2,40}\]|<(?:your|company|name|role)[^>\n]{0,30}>|\bas an ai\b|\blanguage model\b/i;
const SHORT_FORM = /\b(?:I'(?:m|ve|d|ll)|(?:do|does|did|is|are|was|were|have|has|had|ca|wo|could|would|should)n't|(?:it|that|there|what)'s|(?:we|you|they)'(?:re|ve|ll|d))\b/gi;
const LONG_FORM = /\b(?:I (?:am|have (?:been|built|worked|used|written|made|led|never|not)|would|will)|(?:do|does|did|is|are|was|were|could|would|should|have|has|had) not|cannot|it is|that is)\b/gi;
const LONG_DASH = /—|(?<=\p{L}) – (?=\p{L})/u;
const PAST = /^(?:[A-Z][a-z]+ed|Built|Led|Wrote|Made|Ran|Won|Set|Cut|Taught|Found|Kept|Drove|Began|Put|Gave|Rewrote|Rebuilt|Beat|Sped|Shipped)$/;

const NO_MORE = { line: 34, prose: 32, reasons: 6 };
const straight = (text) => String(text ?? "").replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"');
const wordsOf = (text) => straight(text).match(/[\p{L}\d][\p{L}\d'+#./%-]*/gu) ?? [];
const sentencesOf = (text) => straight(text).split(/\n+|(?<=[.!?]["')]?)(?<!\b(?:e\.g|i\.e|etc|vs|Dr|Mr|Ms|St|U\.S|approx)\.)\s+(?=["'(]?[\p{Lu}\d])/u).map((line) => line.trim()).filter(Boolean);
const count = (text, pattern) => (text.match(pattern) ?? []).length;
const rootOf = (word) => word.toLowerCase().replace(/(?:ing|ed|es|e|s)$/, "");
const isProse = (text) => /\b(?:I|my|me|I'm|I've)\b/.test(straight(text));
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
const hasFact = (text) => /\d/.test(text) || /(?<=[\p{L}\d,;:)] )(?!I\b)[\p{L}\d]*\p{Lu}/u.test(text);

/** Whether the person uses this word themselves, in any form. */
function isTheirs(phrase, own) {
  const text = straight(own).toLowerCase();
  const root = rootOf(straight(phrase));
  return root.length > 2 && new RegExp(`(?<![\\p{L}\\d])${root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(text);
}

/** The stiff words in a new text that weren't in the old one. */
const stiffIn = (text, before = "") => [...new Set((straight(text).match(STIFF) ?? []).map((word) => word.toLowerCase()))].filter((word) => !isTheirs(word, before));

/** The lines a person wrote, out of whole texts. Headings, addresses and lists of tools say nothing about how they write. */
function ownLines(...texts) {
  const lines = [];
  for (const raw of texts.flat().join("\n").split("\n")) {
    const isNew = /^\s*[-•*▪◦–]\s/.test(raw);
    const line = straight(raw).replace(/^\s*[-•*▪◦–]\s+/, "").replace(/\s+/g, " ").trim();
    // Text from a PDF breaks in the middle of a line.
    if (!isNew && /^[\p{Ll}\d(]/u.test(line) && wordsOf(lines.at(-1)).length > 4 && !/[.!?]$/.test(lines.at(-1))) lines.push(`${lines.pop()} ${line}`);
    else lines.push(line);
  }
  return [...new Set(lines)].filter((line) => wordsOf(line).length >= 5 && !/@|\||https?:|^[\p{L} /&]{2,30}:/u.test(line));
}

/**
 * What sets a new text apart from the person's own lines, in plain words. Empty if it could be theirs.
 * What they do themselves is never held against it.
 * @param {string} text One line of a résumé, or a few sentences.
 * @param {string | string[]} [own] Their own lines.
 * @param {{ isLine?: boolean }} [kind] Whether it is one line of a résumé.
 * @returns {string[]}
 */
function soundsUnlike(text, own = [], { isLine = false } = {}) {
  const line = straight(text).trim();
  if (!line) return [];
  const mine = (Array.isArray(own) ? own : ownLines(own)).map(straight);
  if (mine.includes(line)) return [];
  const all = mine.join("\n");
  const prose = mine.filter(isProse).join("\n");
  const sentences = sentencesOf(line).filter((sentence) => wordsOf(sentence).length > 3);
  const isInFirst = isProse(line);
  const why = [];
  const quote = (words) => `"${words.replace(/\s+/g, " ").trim()}"`;

  const gap = GAP.exec(line);
  if (gap) why.push(`It isn't finished: ${quote(gap[0])}`);
  const stiff = stiffIn(line, all);
  if (stiff.length > 0) why.push(`It uses words such as ${stiff.slice(0, 4).map(quote).join(", ")}`);
  const feelings = [...line.matchAll(FEELING)].map((match) => match[1] ?? match[2]).filter((word) => !isTheirs(word, all));
  if (feelings.length > 0) why.push(`It claims a feeling they never mentioned: ${quote(feelings[0])}`);
  if (CONTRAST.test(line) && !CONTRAST.test(all)) why.push(`It uses "not only this, but that"`);

  for (const sentence of sentences) {
    const empty = (sentence.match(GENERIC) ?? []).filter((words) => !isTheirs(words, all));
    const airy = new Set((sentence.match(AIRY) ?? []).map((word) => word.toLowerCase()).filter((word) => !isTheirs(word, isLine ? all : prose)));
    if (hasFact(sentence)) continue;
    if (empty.length === 0 && airy.size >= 3) why.push(`It has big words and no fact: ${quote([...airy].slice(0, 3).join(", "))}`);
    if (empty.length > 0) why.push(`${quote(empty[0])} could be about anyone. Say what they did, or leave it out`);
  }
  for (const [, verb, rest] of line.matchAll(TAIL)) {
    // "improving the performance of the search page" says something. "improving performance" doesn't.
    const isEmpty = verb.toLowerCase() === "enhanc" || (VAGUE_WORD.test(rest) && !/ (?:of|for|on) (?:the|a|our) (?!team|organi|system|project|company|business)/i.test(rest));
    if (isEmpty && !/\d/.test(rest) && ![...all.matchAll(TAIL)].some((match) => VAGUE_WORD.test(match[2]) && !/\d/.test(match[2]))) why.push(`It ends with an empty extra: ${quote(`${verb}ing${rest}`.slice(0, 60))}`);
  }
  const triplets = sentences.flatMap((sentence) => [...sentence.matchAll(TRIPLET)]);
  const emptyOne = triplets.find((parts) => parts.slice(1).every((part) => VAGUE_WORD.test(part)) && !/\d/.test(parts[0]));
  if (emptyOne && !all.includes(emptyOne[0].trim())) why.push(`It lists three big words: ${quote(emptyOne[0])}`);
  // Lists of tools are facts. Three of everything is a habit of models.
  const loose = triplets.filter(([words]) => !/[\p{Lu}\d]/u.test(words.slice(1)));
  const usual = count(all, TRIPLET) / Math.max(1, sentencesOf(all).length);
  if (loose.length >= 3 && loose.length / sentences.length > Math.max(0.3, usual * 1.5)) why.push("It puts things in threes again and again");

  // Letters are measured with sentences, and lines of a résumé with lines.
  const alike = mine.filter((other) => isProse(other) === isInFirst).flatMap(sentencesOf).map((sentence) => wordsOf(sentence).length);
  const lengths = sentences.map((sentence) => wordsOf(sentence).length);
  const most = Math.max(isInFirst ? NO_MORE.prose : NO_MORE.line, ...alike.map((length) => Math.ceil(length * 1.1)));
  if (Math.max(0, ...lengths) > most) why.push(`One sentence has ${Math.max(...lengths)} words. Keep it under ${most > 40 ? most : 25}`);
  if (lengths.length >= 5) {
    const mean = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
    const spread = Math.sqrt(lengths.reduce((sum, length) => sum + (length - mean) ** 2, 0) / lengths.length) / mean;
    if (spread < 0.13 && mean > 9) why.push("All sentences are the same length. Mix short and longer ones");
  }
  const openings = sentences.map((sentence) => wordsOf(sentence).slice(0, 2).join(" ").toLowerCase());
  const again = openings.find((opening, index) => index > 1 && opening === openings[index - 1] && opening === openings[index - 2]);
  if (again) why.push(`Three sentences in a row start with ${quote(again)}`);

  if (LONG_DASH.test(line) && !LONG_DASH.test(all)) why.push("It has a long dash");
  if (line.includes("!") && !all.includes("!")) why.push("It has an exclamation mark");
  if (count(line, /;/g) > 1 && !all.includes(";")) why.push("It has several semicolons");
  if (count(prose, SHORT_FORM) >= 2 && count(prose, SHORT_FORM) > count(prose, LONG_FORM) * 2 && count(line, LONG_FORM) >= 3 && count(line, SHORT_FORM) === 0) why.push(`It says "I am" and "do not" where they write "I'm" and "don't"`);
  if (isLine && isInFirst && !mine.some((other) => /^(?:I|My)\b/.test(other))) why.push(`It says "I" or "my", and their lines don't`);
  return [...new Set(why)].slice(0, NO_MORE.reasons);
}

/**
 * Safe small repairs: straight quotes, plain dashes, single spaces, nothing invisible. No word changes.
 * @param {string} own What the person wrote. If they use long dashes, those stay.
 */
function plain(text, own = "") {
  let done = straight(text)
    .replace(/[\u200b\u2060\ufeff\u00ad]/g, "")
    .replace(/[\u00a0\u2000-\u200a\u202f]/g, " ")
    .replace(/…/g, "...")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/(\d)\s*[–—]\s*(?=\d)/g, "$1-")
    .replace(/(\d)\s*[–—]\s*(?=(?:Present|Now|Current)\b|[A-Z][a-z]{2,8}\.? \d{4})/g, "$1 - ");
  if (!LONG_DASH.test(own)) done = done.replace(/[ \t]*—[ \t]*(?=\S)|(?<=\S)[ \t]+–[ \t]+(?=\S)/g, ", ").replace(/(?<=\p{L})–(?=\p{L})/gu, "-").replace(/^, /gm, "").replace(/([,;:.!?]), /g, "$1 ");
  return done.replace(/(?<=\S)[ \t]{2,}/g, " ").replace(/[ \t]+(?=[,;!?](?:\s|$)|\.(?:\s|$))/g, "").replace(/[ \t]+$/gm, "").trim();
}

/** How the person writes, in a few honest sentences for a model. Empty if there is too little to tell. */
function voiceOf(own) {
  const mine = Array.isArray(own) ? own.map(straight) : ownLines(own);
  if (mine.length < 4) return "";
  const lines = mine.filter((line) => !isProse(line));
  const prose = mine.filter(isProse).join("\n");
  const said = [];
  if (lines.length >= 4) {
    const verbs = new Map();
    for (const [first] of lines.map(wordsOf)) if (PAST.test(first ?? "")) verbs.set(first, (verbs.get(first) ?? 0) + 1);
    const top = [...verbs].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([verb]) => verb);
    said.push(`Their résumé lines have about ${middle(lines.map((line) => wordsOf(line).length))} words.`);
    if (top.length > 2) said.push(`They often start with ${top.join(", ")}.`);
    const share = lines.filter((line) => /\d/.test(line)).length / lines.length;
    said.push(share > 0.6 ? "Most lines have a number." : share < 0.25 ? "They seldom give numbers." : "Some lines have a number.");
  }
  const lengths = sentencesOf(prose).map((sentence) => wordsOf(sentence).length);
  if (lengths.length >= 3) {
    said.push(`Their own sentences have about ${middle(lengths)} words.`);
    const [short, long] = [count(prose, SHORT_FORM), count(prose, LONG_FORM)];
    if (short >= 2 && short > long) said.push(`They write "I'm" and "don't".`);
    else if (long >= 2 && short === 0) said.push(`They write "I am" and "do not".`);
  }
  const never = [!LONG_DASH.test(mine.join("\n")) && "long dashes", !mine.some((line) => line.includes("!")) && "exclamation marks"].filter(Boolean);
  if (never.length > 0) said.push(`They use no ${never.join(" and no ")}.`);
  return said.join(" ");
}

const ALWAYS = new Set("i i'm i've i'd i'll january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday english dear hiring team manager best regards sincerely thanks thank kind".split(" "));
/** "You use Kafka" and "I haven't used Kafka" claim nothing. "I used Kafka" does. */
const isClaim = (sentence) => isProse(sentence) && !/\b(?:you|your|not|\w+n't|never|without|want|hope|learn|role|position|apply(?:ing)?)\b/i.test(sentence);
/** Names are only looked at in English. In German every noun looks like one. */
const isEnglish = (text) => wordsOf(text).length < 8 || count(text, /\b(?:the|and|to|of|an?|in|I|for|with|my|is|was)\b/g) / wordsOf(text).length > 0.12;

/**
 * Numbers and names in a new text that aren't from the person.
 * @param {object} from
 * @param {string} from.known All they wrote about themselves.
 * @param {string} [from.around] The job and the questions. Fine to mention, but not as something they did.
 * @param {string} [from.named] What may always be named, such as the company.
 * @returns {string[]}
 */
function fromElsewhere(text, { known, around = "", named = "" }) {
  const digits = (words) => (words.match(/\d+(?:[.,]\d+)*/g) ?? []).map((number) => number.replace(/,/g, ""));
  const read = (words) => ({ numbers: new Set(digits(words)), names: new Set(wordsOf(words).flatMap((word) => word.toLowerCase().split(/[/-]/)).map((word) => word.replace(/'s$|[.%]+$/g, ""))) });
  const theirs = read(`${known}\n${named}`);
  const all = read(`${known}\n${named}\n${around}`);
  const withNames = isEnglish(text);
  const found = [];
  for (const sentence of sentencesOf(text)) {
    const { numbers, names } = isClaim(sentence) ? theirs : all;
    found.push(...digits(sentence).filter((number) => !numbers.has(number)));
    if (!withNames) continue;
    for (const word of wordsOf(sentence).slice(1)) {
      const name = word.replace(/'s$|[./'-]+$/g, "");
      if (!/\p{Lu}/u.test(name) || /\d/.test(name) || ALWAYS.has(name.toLowerCase())) continue;
      if (!name.toLowerCase().split(/[/-]/).every((part) => names.has(part))) found.push(name);
    }
  }
  return [...new Set(found)];
}

/** Everything that is wrong with a text for a form or a letter, in plain words. Empty if it can stay. */
function wrongWith(text, { own, ...from }) {
  const strange = fromElsewhere(text, from);
  return [...(strange.length > 0 ? [`Their résumé doesn't say this about them: ${strange.slice(0, 5).join(", ")}`] : []), ...soundsUnlike(text, own)];
}

/** The text without the sentences that `isBad` finds, and without what only pointed back at them. */
function withoutBad(text, isBad) {
  return text
    .split("\n")
    .map((part) => {
      let isGone = false;
      return sentencesOf(part).filter((sentence) => {
        isGone = isBad(sentence) || (isGone && /^(?:This|That|These|Those|It|Such|There|Both)\b/.test(sentence));
        return !isGone;
      }).join(" ");
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A short letter that is made of the person's own lines, for when no model gets it right. */
function ownLetter({ title, company, name, lines }) {
  const done = lines.filter((line) => PAST.test(wordsOf(line)[0] ?? ""));
  const list = (done.length > 1 ? done : lines).slice(0, 4).map((line) => `- ${line}`).join("\n");
  return ["Dear hiring team,", `I'm applying for the ${title} role at ${company}. This is the work I've done that is closest to it:`, list, "I'd be happy to tell you more about any of it.", `Thank you for reading,${name ? `\n${name}` : ""}`].join("\n\n");
}

/** Keeps the good part of a letter. If too little of it is left, it's made of their own lines. */
function mendLetter(letter, { title, company, name, lines, ...from }) {
  if (wrongWith(letter, from).length === 0) return letter;
  let good = withoutBad(letter, (sentence) => wrongWith(sentence, from).length > 0);
  if (wordsOf(good).length < 50 || (isEnglish(letter) && wrongWith(good, from).length > 1)) return ownLetter({ title, company, name, lines });
  if (isEnglish(letter) && !/^(?:Dear|Hello|Hi)\b/.test(good)) good = `Dear hiring team,\n\n${good}`;
  return name && !good.slice(-name.length - 40).includes(name) ? `${good}\n\n${name}` : good;
}

module.exports = { fromElsewhere, mendLetter, ownLetter, ownLines, plain, soundsUnlike, stiffIn, voiceOf, withoutBad, wrongWith, STIFF };
