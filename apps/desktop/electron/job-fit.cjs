// How well a job fits a person, with the reasons. Plain rules, so it is quick, the same
// every time, and it can say why. A model can look closer at the best ones.

const { countriesOf, isIn, nearTo, isNowhere, isSlip, placeParts, readPlaces, shortPlace, US_STATES } = require("./places.cjs");
const { saidVisa } = require("./situation.cjs");

const DAY_MS = 86_400_000;
const listOf = (text) => String(text).split(/[,;\n]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
const COMMON = new Set("a an the and or of for to in on at with by from as is are be was were you your we our us will this that it its have has had not all any can who what how more than their they work working team teams experience years year role job company including across within strong ability skills using use used new help also other into about up well highly plus etc new york united states inc remote full time part university present january february march april may june july august september october november december".split(" "));
const wordsOf = (text) => String(text).toLowerCase().match(/[\p{L}][\p{L}\d+#.]*[\p{L}\d+#]|c\b/gu) ?? [];

/** Words that mean the same in a job title. */
const SAME_WORDS = [
  [/\bmachine[- ]learning\b/g, "ml"], [/\bartificial intelligence\b|\bgen(erative)?[- ]?ai\b|\bllms?\b/g, "ai"], [/\bnatural language processing\b/g, "nlp"],
  [/\b(software )?(development )?engineer in test\b/g, "test engineer"],
  [/\bsoftware development engineer\b|\bsoftware engineering\b|\b(swe|sde)\b/g, "software engineer"], [/\bsw\b/g, "software"], [/\bmember of (the )?technical staff\b|\bmts\b/g, "software engineer"],
  [/\bprogrammer\b|\bdeveloper\b/g, "engineer"], [/\bmlops\b/g, "ml ops"], [/\bmle\b/g, "ml engineer"], [/\bback[- ]end\b/g, "backend"], [/\bfront[- ]end\b/g, "frontend"], [/\bfull[- ]stack\b/g, "fullstack"], [/\bdata science\b/g, "data scientist"], [/\binternship\b/g, "intern"],
];
const sameWords = (title) => SAME_WORDS.reduce((text, [pattern, word]) => text.replace(pattern, word), title.toLowerCase());
/** These say how far someone is, not what they do. */
const LEVEL_WORDS = new Set("new grad graduate university campus early career entry level junior jr mid senior sr staff principal lead associate i ii iii recent".split(" "));
/** Nearly every title has one of these, so they count for less. */
const ROLES = new Set("engineer scientist analyst manager researcher designer specialist consultant architect intern".split(" "));
const OTHER_WORK = /\b(sales|account|recruit\w*|marketing|counsel|legal|attorney|lawyer|clerk|technician|solicitor|bookkeep\w*|payroll|procurement|partnerships?|customer success|tutors?|trainers?|annotators?|writers?|editors?|evangelist|policy|designer|(product|program|project) manager)\b/;
/** Work that is nearly the same, by the word that someone asks for. */
const COUSINS = {
  ai: /\bml\b|\bdeep learning\b|\bnlp\b/, ml: /\bai\b|\bdeep learning\b|\bcomputer vision\b|\bnlp\b|\breinforcement learning\b/,
  software: /\b(backend|frontend|fullstack|web|mobile|ios|android|cloud|platform|infrastructure|devops|site reliability)\b.*\bengineer\b/,
};
/** Other names for work with models, and how close they are to it. */
const MODEL_WORK = /\b(ml|ai|deep learning|nlp|computer vision|reinforcement learning)\b|\bapplied scientist\b|\bapplied (ml |ai )?research/;
const NEAR_MODEL_WORK = [[/\bapplied (\w+ )?(scientist|research\w*)\b/, 0.85], [/\bresearch engineer\b/, 0.8], [/\b(deep learning|nlp|computer vision|reinforcement learning|speech recognition|(pre|post)-?training|inference)\b/, 0.8], [/\bml\b/, 0.8], [/\bai (engineer|scientist)\b/, 0.8], [/\bresearch scientist\b|\bdata scientist\b/, 0.65]];
const OTHER_SCIENCE = /\b(chem\w*|bio\w*|materials?|clinical|medical|physic\w*|pharma\w*|optic\w*|mechanical|hardware|genom\w*|protein|social|behaviou?ral|ux|economi\w*)\b/;
const nearModelWork = (title) => (OTHER_SCIENCE.test(title) ? 0 : Math.max(0, ...NEAR_MODEL_WORK.filter(([pattern]) => pattern.test(title)).map(([, share]) => share)));

/** Words that kinds of job are made of, for when one has a slip in it. */
const TITLE_WORDS = "machine learning engineer engineering software scientist science developer research researcher applied artificial intelligence backend frontend fullstack analyst language computer vision designer manager platform infrastructure".split(" ");
/** The kind of job someone types, without slips: "machine learing enginer". */
const readTitle = (said) => said.replace(/\b(ml|ai)(?=engineer)/g, "$1 ").replace(/[a-z]{6,}/g, (word) => (TITLE_WORDS.includes(word) ? word : (TITLE_WORDS.find((known) => known.length > 5 && isSlip(word, known)) ?? word)));

const inTitle = (word, title) => new RegExp(`(^|[^\\p{L}\\d])${word.replace(/[.+#*?()[\]\\^$|{}]/g, "\\$&")}($|[^\\p{L}\\d+#])`, "u").test(title);

/** How much of the kind of job that someone wants is in a title, from 0 to 1. */
function titleFit(title, titles) {
  const text = sameWords(title);
  const fits = titles.map((wish) => {
    const wished = sameWords(readTitle(wish.toLowerCase()));
    const words = wordsOf(wished);
    const kind = words.filter((word) => !LEVEL_WORDS.has(word));
    const wanted = [...new Set(kind.length > 0 ? kind : words)];
    if (wanted.length === 0) return 0;
    let all = 0;
    let found = 0;
    for (const word of wanted) {
      const weight = ROLES.has(word) ? 0.4 : 1;
      // "AI/ML engineer" asks for either.
      const hasBoth = (word === "ai" && wanted.includes("ml")) || (word === "ml" && wanted.includes("ai"));
      all += weight;
      if (inTitle(word, text)) found += weight;
      else if (COUSINS[word]?.test(text)) found += hasBoth ? weight : weight * 0.8;
    }
    const share = Math.max(found / all, MODEL_WORK.test(wished) ? nearModelWork(text) : 0);
    return share < 1 && OTHER_WORK.test(text) && !OTHER_WORK.test(wish) ? share * 0.5 : share;
  });
  return Math.max(0, ...fits);
}

/** What to ask a board for. "New grad" and the like find little, so they are left out. */
const searchWords = (title) => readTitle(title.toLowerCase()).split(/\s+/).filter((word) => !LEVEL_WORDS.has(word.toLowerCase())).join(" ") || title;
/** Whether a text has a word that the user leaves out. "intern" is also "interns" and "internship", but not "internal". */
const hasWord = (text, word) => new RegExp(`(^|[^\\p{L}\\d])${word.replace(/[.+*?()[\]\\^$|{}]/g, "\\$&")}(s|ship|ships)?($|[^\\p{L}\\d])`, "iu").test(text);

const NEW_GRAD = /\b(new[- ]?grad\w*|entry[- ]level|junior|jr|early career|recent graduate|graduate|intern(ship)?)\b/i;
/** The year that the study ends or ended, or 0. */
function graduationIn(resume) {
  const lines = String(resume).split("\n");
  const years = [];
  lines.forEach((words, index) => {
    if (!/\b(university|college|institute of technology|bachelor|master|b\.?s\.?c?|m\.?s\.?c?|ph\.?d|expected|graduat\w+)\b/i.test(words)) return;
    for (const [year] of `${words} ${lines[index + 1] ?? ""}`.matchAll(/\b20\d\d\b/g)) years.push(Number(year));
  });
  return Math.max(0, ...years);
}

/** What counts about the person: how far they are, and what they may not apply for. */
function aimOf({ resume = "", person = {}, wishes }, now = Date.now()) {
  const titles = String(wishes.titles);
  const thisYear = new Date(now).getFullYear();
  const given = /\d+(\.\d+)?/.exec(person.years ?? "");
  const graduates = Number(/\b20\d\d\b/.exec(person.graduation ?? "")?.[0] ?? graduationIn(resume));
  const said = /\b(\d{1,2})\+? years? of\b/i.exec(resume);
  const isNew = NEW_GRAD.test(titles) || graduates >= thisYear - 1;
  const years = given ? Number(given[0]) : isNew ? 0 : said ? Number(said[1]) : null;
  const places = readPlaces(wishes.places);
  return {
    titles: listOf(titles), years, isStarter: years !== null && years < 3 && !/\b(senior|staff|principal|lead|manager)\b/i.test(titles),
    isStudent: graduates > thisYear, wantsIntern: /\bintern/i.test(titles),
    needsVisa: saidVisa({ person, wishes }) === "needs",
    hasPhd: /ph\.?\s?d|doctor/i.test(person.degree || resume),
    places,
    // Where someone lives only counts if they named no places.
    countries: countriesOf(places.join(", ")).length > 0 ? countriesOf(places.join(", ")) : countriesOf(person.country ?? ""),
    words: new Set(wordsOf(resume).filter((word) => !COMMON.has(word) && word.length > 1)),
  };
}

const SKILLS = { python: "Python", pytorch: "PyTorch", tensorflow: "TensorFlow", jax: "JAX", sql: "SQL", java: "Java", "c++": "C++", "c#": "C#", rust: "Rust", golang: "Go", typescript: "TypeScript", javascript: "JavaScript", react: "React", "node.js": "Node.js", docker: "Docker", kubernetes: "Kubernetes", aws: "AWS", gcp: "GCP", azure: "Azure", spark: "Spark", airflow: "Airflow", kafka: "Kafka", postgres: "Postgres", postgresql: "PostgreSQL", mongodb: "MongoDB", redis: "Redis", pandas: "pandas", numpy: "NumPy", "scikit-learn": "scikit-learn", langchain: "LangChain", transformers: "transformers", rag: "RAG", llm: "LLMs", llms: "LLMs", nlp: "NLP", cuda: "CUDA", mlflow: "MLflow", terraform: "Terraform", graphql: "GraphQL", django: "Django", flask: "Flask", fastapi: "FastAPI", swift: "Swift", kotlin: "Kotlin", php: "PHP", ruby: "Ruby", scala: "Scala" };
const joined = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** What speaks against a job for this person: how many points it costs, and the most it can still get. */
function hurdles(facts, aim) {
  const found = [];
  const add = (why, less, limit = 100) => found.push({ why, less, limit });
  if (aim.needsVisa && facts.citizens) add(facts.citizenOnly ? "Only for US citizens" : "Only for US citizens or green card holders", 40, 20);
  else if (aim.needsVisa && facts.visa === "no") add("Doesn't sponsor visas", 35, 30);
  if (facts.clearance) add("Needs a security clearance", aim.needsVisa ? 40 : 10, aim.needsVisa ? 20 : 100);
  const gap = aim.years !== null && facts.years !== null && facts.years !== undefined ? facts.years - aim.years : 0;
  if (gap >= 2) add(aim.years > 0 ? `Asks for ${facts.years}+ years, and you have ${aim.years}` : `Asks for ${facts.years}+ years of experience`, Math.min(30, 8 * (gap - 1)), gap >= 5 ? 45 : gap >= 3 ? 60 : 100);
  if (aim.isStarter && facts.level === "lead") add("A lead role", 30, 40);
  else if (aim.isStarter && facts.level === "senior" && gap < 2) add("A senior role", 25, 50);
  if (facts.level === "intern" && !aim.wantsIntern && !aim.isStudent) add("An internship", 12);
  if (aim.needsVisa && facts.opt === "no") add("Doesn't take OPT or CPT", 35, 30);
  if (facts.phd && !aim.hasPhd) add("Asks for a PhD", 15, 55);
  return found;
}

/** Hybrid and office jobs are at a place, whatever else a board says. Unless one of the places is "Remote". */
const isRemoteJob = ({ remote, place, facts }) => remote === true && (!["hybrid", "office"].includes(facts?.mode) || /\b(remote|anywhere)\b/i.test(place));

/**
 * How well a job fits, from 0 to 100, with the reasons. What speaks against it comes first.
 * @returns {{ points: number, why: string[], against: string[], byTitle: number, far: boolean, limit: number }} `against` is the part of `why` that speaks against it. `limit` is the most that anyone may give it.
 */
function score(job, { resume, wishes, person, aim = aimOf({ resume, wishes, person }) }, now = Date.now()) {
  const facts = job.facts ?? {};
  const good = [];
  /** Smaller things that don't fit. They stay with the others in `why`. */
  const doubts = [];
  const doubt = (why) => {
    good.push(why);
    doubts.push(why);
  };
  const byTitle = aim.titles.length > 0 ? titleFit(job.title, aim.titles) : 0.5;
  if (aim.titles.length > 0 && byTitle === 1) good.push("The kind of job you want");
  if (aim.isStarter && facts.newGrad) good.push("Open to new graduates");
  else if (aim.isStarter && facts.level === "entry") good.push("Entry level");
  if (aim.needsVisa && facts.visa === "yes" && !facts.citizens) good.push("Sponsors visas");

  const wanted = new Set(wordsOf(job.text).filter((word) => !COMMON.has(word)));
  const shared = [...wanted].filter((word) => aim.words.has(word));
  // Most words in a job text are filler, so a quarter of them is a lot.
  const byWords = aim.words.size === 0 ? 0.5 : Math.min(1, shared.length / Math.max(12, Math.min(wanted.size, 160) * 0.3));
  const skills = [...new Set(shared.filter((word) => Object.hasOwn(SKILLS, word)).map((word) => SKILLS[word]))].slice(0, 4);
  if (skills.length > 1) good.push(`Asks for ${joined(skills)}, which you have`);

  const remote = isRemoteJob(job);
  const fitsPlace = isIn(job.place, aim.places);
  // A city they named comes before the rest of its country.
  const cities = aim.places.filter((name) => !countriesOf(name).includes(name));
  const isNamed = cities.length === 0 || isIn(job.place, cities);
  const near = !remote && !(fitsPlace && isNamed) ? nearTo(job.place, cities) : "";
  // "Remote" often means only from some countries.
  const theirs = countriesOf(job.place);
  const isAbroad = !fitsPlace && aim.countries.length > 0 && theirs.length > 0 && !theirs.some((country) => aim.countries.includes(country));
  const tooFar = remote && isAbroad;
  const isRemote = wishes.remote && remote;
  const byPlace = near ? 0.95 : isAbroad ? 0 : fitsPlace || isRemote ? (isNamed || isRemote ? 1 : 0.85) : aim.places.length === 0 ? 0.7 : isNowhere(job.place) ? 0.5 : 0;
  const bad = hurdles(facts, aim);
  if (near) good.push(`Near ${near}`);
  else if (fitsPlace) good.push(remote ? "Remote, and open to where you are" : isNamed && cities.length > 0 ? "In a place you named" : "In a country you named");
  else if (isRemote && tooFar) doubt("Remote, but not from where you are");
  else if (isRemote) good.push("Remote");
  else if (isNowhere(job.place)) doubt("Doesn't say where it is");
  else if (aim.places.length > 0) doubt("Not in a place you named");
  else if (isAbroad) doubt("In another country");

  const days = job.time ? (now - job.time) / DAY_MS : 60;
  const byAge = days < 7 ? 1 : days < 30 ? 0.6 : 0.2;
  if (days < 7) good.push("New this week");
  else if (days > 60 && job.time) doubt(`Posted ${Math.floor(days)} days ago, may be filled`);
  const byWait = !job.time || days <= 60 ? 0 : days <= 120 ? 6 : 18;

  const extra = (aim.isStarter && (facts.newGrad || facts.level === "entry") ? 8 : 0) + (aim.needsVisa && facts.visa === "yes" ? 6 : 0);
  const limit = Math.min(100, ...bad.map((item) => item.limit));
  const less = Math.min(60, bad.reduce((all, item) => all + item.less, 0));
  const points = 100 * (0.45 * byTitle + 0.3 * byWords + 0.18 * byPlace + 0.07 * byAge) + extra - less - byWait;
  return { points: Math.round(Math.max(0, Math.min(limit, points))), why: [...bad.map((item) => item.why), ...good], against: [...bad.map((item) => item.why), ...doubts], byTitle, far: tooFar, abroad: isAbroad, limit };
}

module.exports = { aimOf, countriesOf, hasWord, isRemoteJob, listOf, placeParts, score, searchWords, shortPlace, titleFit, wordsOf, US_STATES };
