// Where jobs come from: the public job lists of companies and a few boards for remote
// jobs, and lists that people keep on GitHub. This file knows how each one is asked, how its answer reads, and which jobs are
// the same one. All of them are open to anyone, and only hear what kind of job is wanted.

const { createHash } = require("crypto");
const { factsOf, payIn, payText } = require("./job-facts.cjs");
const { US_STATES, countriesOf, isRemoteJob, placeParts } = require("./job-fit.cjs");
const { feedName, postingIn, readFeed, readListings, readTables, rowsOf, valueOf } = require("./listings.cjs");
const { line, plain } = require("./plain-text.cjs");
const { isPrivateHost, parseUrl } = require("./policy.cjs");

const HOUR_MS = 3_600_000;
const LIMITS = { text: 14_000, answerBytes: 60_000_000, pageBytes: 3_000_000, timeoutMs: 20_000, atOnce: 3, details: 12, moves: 6 };

/** Companies with a public list of jobs, and their names. The user can add more. */
const COMPANY_NAMES = {
  "greenhouse:stripe": "Stripe", "greenhouse:anthropic": "Anthropic", "greenhouse:cloudflare": "Cloudflare", "greenhouse:databricks": "Databricks",
  "greenhouse:scaleai": "Scale AI", "greenhouse:togetherai": "Together AI", "greenhouse:snorkelai": "Snorkel AI", "greenhouse:gleanwork": "Glean",
  "greenhouse:xai": "xAI", "greenhouse:figureai": "Figure", "greenhouse:lilasciences": "Lila Sciences", "greenhouse:neuralink": "Neuralink",
  "greenhouse:figma": "Figma", "greenhouse:vercel": "Vercel", "greenhouse:airbnb": "Airbnb", "greenhouse:reddit": "Reddit", "greenhouse:discord": "Discord",
  "greenhouse:datadog": "Datadog", "greenhouse:mongodb": "MongoDB", "greenhouse:duolingo": "Duolingo", "greenhouse:pinterest": "Pinterest", "greenhouse:lyft": "Lyft",
  "greenhouse:instacart": "Instacart", "greenhouse:doordashusa": "DoorDash", "greenhouse:robinhood": "Robinhood", "greenhouse:coinbase": "Coinbase", "greenhouse:affirm": "Affirm",
  "greenhouse:mercury": "Mercury", "greenhouse:gusto": "Gusto", "greenhouse:verkada": "Verkada", "greenhouse:samsara": "Samsara", "greenhouse:intercom": "Intercom",
  "greenhouse:gitlab": "GitLab", "greenhouse:twitch": "Twitch", "greenhouse:imc": "IMC", "greenhouse:point72": "Point72", "greenhouse:janestreet": "Jane Street",
  "greenhouse:andurilindustries": "Anduril",
  "ashby:openai": "OpenAI", "ashby:notion": "Notion", "ashby:ramp": "Ramp", "ashby:linear": "Linear", "ashby:docker": "Docker", "ashby:supabase": "Supabase",
  "ashby:snowflake": "Snowflake", "ashby:cohere": "Cohere", "ashby:perplexity": "Perplexity", "ashby:mistral.ai": "Mistral AI", "ashby:cursor": "Cursor",
  "ashby:elevenlabs": "ElevenLabs", "ashby:harvey": "Harvey", "ashby:sierra": "Sierra", "ashby:replit": "Replit", "ashby:cerebras": "Cerebras", "ashby:abridge": "Abridge",
  "ashby:decagon": "Decagon", "ashby:mercor": "Mercor", "ashby:deepgram": "Deepgram", "ashby:baseten": "Baseten", "ashby:modal": "Modal", "ashby:lambda": "Lambda",
  "ashby:crusoe": "Crusoe", "ashby:whatnot": "Whatnot", "ashby:handshake": "Handshake", "ashby:skydio": "Skydio",
  "lever:plaid": "Plaid", "lever:palantir": "Palantir", "lever:zoox": "Zoox", "lever:tri": "Toyota Research Institute", "lever:spotify": "Spotify", "lever:field-ai": "Field AI", "lever:matchgroup": "Match Group",
  "smartrecruiters:ServiceNow": "ServiceNow",
};
const KNOWN_NAMES = new Map(Object.values(COMPANY_NAMES).map((name) => [name.toLowerCase(), name]));
/** "Openai" is OpenAI. */
const rightName = (name) => KNOWN_NAMES.get(name.toLowerCase()) ?? name;
const FIRST_COMPANIES = Object.keys(COMPANY_NAMES);
/** What the first version of the list had, for people who already have one. */
const OLD_COMPANIES = ["greenhouse:stripe", "greenhouse:anthropic", "greenhouse:cloudflare", "ashby:openai", "ashby:notion", "ashby:ramp", "ashby:linear", "ashby:vercel", "ashby:docker", "ashby:supabase", "lever:plaid"];

const day = (value) => {
  const time = typeof value === "number" ? value * (value < 1e11 ? 1000 : 1) : Date.parse(value);
  return Number.isFinite(time) ? time : 0;
};
const money = (min, max, currency) => (min ? `${currency || "USD"} ${Math.round(min).toLocaleString("en-US")}${max && max !== min ? ` to ${Math.round(max).toLocaleString("en-US")}` : ""}` : "");
/** Several places of one job, each once. */
const together = (places) => [...new Set(places.map((place) => line(place)).filter(Boolean))].join("; ");
const REGIONS = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (code) => (/^[a-z]{2}$/i.test(code ?? "") ? REGIONS.of(code.toUpperCase()) : code);

/** Personio has pages that end in .de and others in .com. "acme.com" is one of those. */
const personio = (slug) => (slug.endsWith(".com") ? `https://${slug.slice(0, -4)}.jobs.personio.com/` : `https://${slug}.jobs.personio.de/`);

/**
 * How the list of a company is asked, and how one job in the answer reads.
 * `check` is a small question that only tells whether the list is there.
 */
const BOARDS = {
  greenhouse: {
    name: "Greenhouse",
    site: (slug) => `https://boards.greenhouse.io/${slug}`,
    check: (slug) => `https://boards-api.greenhouse.io/v1/boards/${slug}`,
    url: (slug) => `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`,
    list: ({ jobs }) => jobs,
    title: (job) => job.title,
    read: (job, company) => ({ id: `greenhouse:${company}:${job.id}`, title: job.title, company: job.company_name, place: job.location?.name, url: job.absolute_url, text: job.content, time: job.first_published ?? job.updated_at }),
  },
  lever: {
    name: "Lever",
    site: (slug) => `https://jobs.lever.co/${slug}`,
    check: (slug) => `https://api.lever.co/v0/postings/${slug}?mode=json&limit=1`,
    url: (slug) => `https://api.lever.co/v0/postings/${slug}?mode=json`,
    list: (jobs) => jobs,
    title: (job) => job.text,
    read: (job) => {
      const { min, max, currency, interval } = job.salaryRange ?? {};
      return {
        id: `lever:${job.id}`, title: job.text, place: together([job.categories?.location, ...(job.categories?.allLocations ?? [])]), remote: job.workplaceType === "remote", url: job.hostedUrl,
        text: [job.descriptionPlain ?? job.description, ...(job.lists ?? []).map((list) => `${list.text}\n${list.content}`), job.additionalPlain ?? job.additional].filter(Boolean).join("\n"),
        pay: money(min, max, currency), time: job.createdAt,
        says: { mode: { onsite: "office", "on-site": "office" }[job.workplaceType] ?? job.workplaceType, kind: job.categories?.commitment, min, max, currency, period: /hour/.test(interval) ? "hour" : /month/.test(interval) ? "month" : "year" },
      };
    },
  },
  ashby: {
    name: "Ashby",
    site: (slug) => `https://jobs.ashbyhq.com/${slug}`,
    check: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
    url: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`,
    list: ({ jobs }) => jobs.filter((job) => job?.isListed !== false),
    title: (job) => job.title,
    read: (job) => ({
      id: `ashby:${job.id ?? job.jobUrl}`, title: job.title, place: together([job.location, ...(job.secondaryLocations ?? []).map((item) => item?.location)]), remote: job.isRemote === true, url: job.jobUrl,
      text: job.descriptionPlain ?? job.descriptionHtml, pay: job.compensation?.compensationTierSummary, time: job.publishedAt,
      says: { mode: { Remote: "remote", Hybrid: "hybrid", OnSite: "office" }[job.workplaceType], kind: String(job.employmentType ?? "").replace("Time", " time"), pay: job.compensation?.compensationTierSummary },
    }),
  },
  // Its list has no descriptions, so those are asked for one by one, only for jobs that fit.
  smartrecruiters: {
    name: "SmartRecruiters",
    site: (slug) => `https://jobs.smartrecruiters.com/${slug}`,
    check: (slug) => `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=1`,
    url: (slug, words) => `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=100&q=${encodeURIComponent(words)}`,
    list: ({ content }) => content,
    title: (job) => job.name,
    isPart: true,
    // It answers with an empty list for a company it doesn't know.
    isThere: ({ totalFound }) => totalFound > 0,
    more: (job, slug) => `https://api.smartrecruiters.com/v1/companies/${slug}/postings/${encodeURIComponent(job.id)}`,
    read: (job, company) => {
      const { city, region, country, remote, hybrid } = job.location ?? {};
      const level = String(job.experienceLevel?.id ?? "");
      const { companyDescription: _about, ...sections } = job.jobAd?.sections ?? {};
      return {
        id: `smartrecruiters:${job.id}`, title: job.name, company: job.company?.name, place: [city, region, countryName(country)].filter(Boolean).join(", "), remote: remote === true,
        url: `https://jobs.smartrecruiters.com/${company}/${job.id}`, time: job.releasedDate,
        text: Object.values(sections).map((section) => `${section?.title ?? ""}\n${section?.text ?? ""}`).join("\n"),
        // "Mid-Senior" can be either, so it says nothing.
        says: { mode: remote ? "remote" : hybrid ? "hybrid" : "", kind: job.typeOfEmployment?.label, level: { internship: "intern", entry_level: "entry", director: "director", executive: "executive" }[level] },
      };
    },
  },
  workable: {
    name: "Workable",
    site: (slug) => `https://apply.workable.com/${slug}/`,
    check: (slug) => `https://www.workable.com/api/accounts/${slug}`,
    url: (slug) => `https://www.workable.com/api/accounts/${slug}?details=true`,
    list: ({ jobs }) => jobs,
    title: (job) => job.title,
    read: (job, company) => {
      const placeOf = (item) => item?.location_str || [item?.city, item?.region ?? item?.state, item?.country_name ?? item?.country].filter(Boolean).join(", ");
      const isRemote = job.telecommuting === true || job.location?.telecommuting === true;
      const code = job.shortcode ?? job.id;
      return {
        id: `workable:${company}:${code}`, title: job.title, place: together([placeOf(job.location ?? job), ...(job.locations ?? []).map(placeOf)]), remote: isRemote,
        url: job.url ?? job.shortlink ?? `https://apply.workable.com/${company}/j/${code}/`, text: job.full_description ?? job.description, time: job.published_on ?? job.created_at,
        says: { mode: isRemote ? "remote" : { hybrid: "hybrid", on_site: "office" }[job.location?.workplace_type], kind: job.employment_type, level: /entry/i.test(job.experience) ? "entry" : /intern/i.test(job.experience) ? "intern" : /director|executive/i.test(job.experience) ? job.experience : "" },
      };
    },
  },
  recruitee: {
    name: "Recruitee",
    site: (slug) => `https://${slug}.recruitee.com/`,
    check: (slug) => `https://${slug}.recruitee.com/api/offers/`,
    url: (slug) => `https://${slug}.recruitee.com/api/offers/`,
    list: ({ offers }) => offers,
    title: (job) => job.title,
    read: (job, company) => ({
      id: `recruitee:${company}:${job.id}`, title: job.title, company: job.company_name, place: job.location || [job.city, job.country].filter(Boolean).join(", "), remote: job.remote === true, url: job.careers_url,
      text: [job.description, job.requirements].filter(Boolean).join("\n"), time: job.published_at ?? job.created_at,
      says: { mode: job.remote ? "remote" : job.hybrid ? "hybrid" : job.on_site ? "office" : "", kind: job.employment_type_code, level: job.experience_code, min: Number(job.salary?.min), max: Number(job.salary?.max), currency: job.salary?.currency, period: job.salary?.period },
    }),
  },
  personio: {
    name: "Personio",
    site: (slug) => personio(slug),
    check: (slug) => `${personio(slug)}xml?language=en`,
    url: (slug) => `${personio(slug)}xml?language=en`,
    parse: (xml) => ({ jobs: rowsOf(xml, "position") }),
    list: ({ jobs }) => jobs.map((xml) => ({ xml })),
    title: ({ xml }) => valueOf(xml, "name"),
    read: ({ xml }, company) => {
      const id = valueOf(xml, "id");
      return {
        id: `personio:${company}:${id}`, title: valueOf(xml, "name"), place: together([valueOf(xml, "office"), ...rowsOf(valueOf(xml, "additionalOffices"), "office")]), url: `${personio(company)}job/${encodeURIComponent(id)}`,
        text: rowsOf(xml, "jobDescription").map((part) => `${valueOf(part, "name")}\n${valueOf(part, "value")}`).join("\n"), time: valueOf(xml, "createdAt"),
        says: { kind: [valueOf(xml, "employmentType"), valueOf(xml, "schedule")].join(" "), level: valueOf(xml, "seniority") },
      };
    },
  },
  teamtailor: {
    name: "Teamtailor",
    site: (slug) => `https://${slug}.teamtailor.com/jobs`,
    check: (slug) => `https://${slug}.teamtailor.com/jobs.rss`,
    url: (slug) => `https://${slug}.teamtailor.com/jobs.rss`,
    parse: (xml) => ({ jobs: rowsOf(xml, "item") }),
    list: ({ jobs }) => jobs.map((xml) => ({ xml })),
    title: ({ xml }) => valueOf(xml, "title"),
    read: ({ xml }, company) => {
      const url = valueOf(xml, "link");
      const mode = valueOf(xml, "remoteStatus").toLowerCase();
      const places = rowsOf(xml, "tt:location").map((item) => [valueOf(item, "tt:city") || valueOf(item, "tt:name"), valueOf(item, "tt:country")].filter(Boolean).join(", "));
      return { id: `teamtailor:${company}:${valueOf(xml, "guid") || url}`, title: valueOf(xml, "title"), place: together(places), remote: mode === "fully", url, text: valueOf(xml, "description"), time: valueOf(xml, "pubDate"), says: { mode: { fully: "remote", hybrid: "hybrid", none: "office" }[mode] } };
    },
  },
  pinpoint: {
    name: "Pinpoint",
    site: (slug) => `https://${slug}.pinpointhq.com/`,
    check: (slug) => `https://${slug}.pinpointhq.com/postings.json`,
    url: (slug) => `https://${slug}.pinpointhq.com/postings.json`,
    list: ({ data }) => data,
    title: (job) => job.title,
    read: (job, company) => ({
      id: `pinpoint:${company}:${job.id}`, title: job.title, place: job.location?.name || [job.location?.city, job.location?.province].filter(Boolean).join(", "), remote: job.workplace_type === "remote", url: job.url,
      text: [job.description, job.key_responsibilities, job.skills_knowledge_expertise].filter(Boolean).join("\n"),
      says: { mode: { remote: "remote", hybrid: "hybrid", onsite: "office" }[job.workplace_type], kind: job.employment_type, ...(job.compensation_visible !== false && { min: Number(job.compensation_minimum), max: Number(job.compensation_maximum), currency: job.compensation_currency, period: job.compensation_frequency }) },
    }),
  },
  gem: {
    name: "Gem",
    site: (slug) => `https://jobs.gem.com/${slug}`,
    check: (slug) => `https://api.gem.com/job_board/v0/${slug}/`,
    url: (slug) => `https://api.gem.com/job_board/v0/${slug}/job_posts/`,
    list: (jobs) => jobs,
    title: (job) => job.title,
    read: (job, company) => ({ id: `gem:${company}:${job.id}`, title: job.title, place: job.location?.name, remote: job.location_type === "remote", url: job.absolute_url, text: job.content ?? job.content_plain, time: job.first_published_at, says: { mode: { remote: "remote", hybrid: "hybrid", in_office: "office" }[job.location_type], kind: job.employment_type } }),
  },
};
const PERIODS = { hourly: "hour", weekly: "week", fortnightly: "fortnight", monthly: "month" };
/** An address without the parts that only count visitors, so the same job is the same one. */
function shortUrl(value) {
  const url = parseUrl(value);
  if (!url) return "";
  for (const key of [...url.searchParams.keys()]) if (/^(utm_\w+|ref|s|src|source|gh_src|lever-source)$/i.test(key)) url.searchParams.delete(key);
  url.hash = "";
  return url.href;
}
const mark = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** A list or a feed that already reads as jobs. `ask` gets them. */
const listBoard = (key, about, ask) => ({
  ...about, ask, pause: about.pause ?? 6 * HOUR_MS, isWhole: true,
  // They write new ones at the end, and only the first ones are read.
  list: (jobs) => [...jobs].sort((a, b) => day(b.time) - day(a.time)),
  title: (job) => plain(job.title),
  read: (job) => ({ ...job, id: `${key}:${mark(shortUrl(job.url))}`, says: { ...about.says, ...job.says } }),
});
const onGitHub = (path) => `https://raw.githubusercontent.com/${path}`;
const LISTINGS = ".github/scripts/listings.json";
/** Reads a list that is a file on GitHub. */
const readList = (kind, text) => (kind === "listings" ? readListings(JSON.parse(text)) : readTables(text)) ?? [];
const gitHubList = (key, repo, file, about) => {
  const kind = file.endsWith(".json") ? "listings" : "table";
  return listBoard(key, { ...about, site: `https://github.com/${repo}` }, async (ask) => readList(kind, await ask.getText(onGitHub(`${repo}/HEAD/${file}`))));
};
const NEW_GRADS = { level: "entry", newGrad: true };
const INTERNS = { level: "intern", kind: "intern" };
/** Lists that many companies are on. Only the ones with `isRemote` are just for remote jobs. */
const OPEN_BOARDS = {
  "simplify-grads": gitHubList("simplify-grads", "SimplifyJobs/New-Grad-Positions", LISTINGS, { name: "Simplify, new grads", about: "New grad jobs in tech, kept on GitHub by Simplify and Coder Quad", says: NEW_GRADS }),
  "simplify-interns": gitHubList("simplify-interns", "SimplifyJobs/Summer2027-Internships", LISTINGS, { name: "Simplify, internships", about: "Tech internships, kept on GitHub by Simplify and Pitt CSC", says: INTERNS }),
  "vansh-grads": gitHubList("vansh-grads", "vanshb03/New-Grad-2027", LISTINGS, { name: "Vansh and Ouckah, new grads", about: "New grad jobs in tech, kept on GitHub. It often says who sponsors visas", says: NEW_GRADS }),
  "vansh-interns": gitHubList("vansh-interns", "vanshb03/Summer2027-Internships", LISTINGS, { name: "Vansh and Ouckah, internships", about: "Tech internships, kept on GitHub", says: INTERNS }),
  "speedyapply-grads": gitHubList("speedyapply-grads", "speedyapply/2027-AI-College-Jobs", "NEW_GRAD_USA.md", { name: "SpeedyApply, AI new grads", about: "New grad jobs in AI and data in the US, kept on GitHub", says: NEW_GRADS }),
  "zapply-grads": gitHubList("zapply-grads", "zapplyjobs/New-Grad-Jobs-2027", "README.md", { name: "Zapply, new grads", about: "New grad jobs, kept on GitHub", says: { level: "entry" } }),
  himalayas: {
    isRemote: true, name: "Himalayas", site: "https://himalayas.app/", about: "Remote jobs from everywhere", pause: 0,
    url: (words) => `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(words)}&sort=recent`,
    list: ({ jobs }) => jobs,
    title: (job) => job.title,
    read: (job) => ({ id: `himalayas:${job.guid}`, title: job.title, company: job.companyName, place: (job.locationRestrictions ?? []).map((item) => item?.name ?? item).join(", ") || "Anywhere", remote: true, url: job.applicationLink, text: job.description ?? job.excerpt, pay: money(job.minSalary, job.maxSalary, job.currency), time: job.pubDate, says: { mode: "remote", kind: job.employmentType, level: job.seniority, min: job.minSalary, max: job.maxSalary, currency: job.currency, period: PERIODS[job.salaryPeriod] ?? "year" } }),
  },
  // They ask apps to come by at most four times a day.
  remotive: {
    isRemote: true, name: "Remotive", site: "https://remotive.com/", about: "Remote jobs, mostly in tech. Asked at most four times a day", pause: 6 * HOUR_MS,
    url: (words) => `https://remotive.com/api/remote-jobs?limit=60&search=${encodeURIComponent(words)}`,
    list: ({ jobs }) => jobs,
    title: (job) => job.title,
    read: (job) => ({ id: `remotive:${job.id}`, title: job.title, company: job.company_name, place: job.candidate_required_location, remote: true, url: job.url, text: job.description, pay: job.salary, time: job.publication_date, says: { mode: "remote", kind: job.job_type, pay: job.salary } }),
  },
  jobicy: {
    isRemote: true, name: "Jobicy", site: "https://jobicy.com/", about: "Remote jobs. Asked at most once an hour", pause: HOUR_MS,
    url: (words) => `https://jobicy.com/api/jobs?count=100&tag=${encodeURIComponent(words.slice(0, 50))}`,
    list: ({ jobs }) => jobs ?? [],
    title: (job) => plain(job.jobTitle),
    read: (job) => {
      const period = PERIODS[String(job.salaryPeriod).toLowerCase()] ?? "year";
      const pay = money(job.salaryMin, job.salaryMax, job.salaryCurrency);
      return { id: `jobicy:${job.id}`, title: plain(job.jobTitle), company: plain(job.companyName), place: plain(job.jobGeo) || "Anywhere", remote: true, url: job.url, text: job.jobDescription ?? job.jobExcerpt, pay: pay && period !== "year" ? `${pay} a ${period}` : pay, time: job.pubDate, says: { mode: "remote", kind: job.jobType, level: job.jobLevel, min: job.salaryMin, max: job.salaryMax, currency: job.salaryCurrency, period } };
    },
  },
  // Gives its whole list at once, and the first item is its terms.
  remoteok: {
    isRemote: true, name: "Remote OK", site: "https://remoteok.com/", about: "Remote jobs, mostly in tech. Asked at most once an hour", pause: HOUR_MS,
    url: () => "https://remoteok.com/api",
    list: (list) => list.filter((job) => job?.position && job.url),
    title: (job) => plain(job.position),
    read: (job) => ({ id: `remoteok:${job.id}`, title: plain(job.position), company: plain(job.company), place: plain(job.location) || "Anywhere", remote: true, url: job.url, text: job.description, pay: money(job.salary_min, job.salary_max), time: job.date, says: { mode: "remote", min: job.salary_min, max: job.salary_max } }),
  },
  arbeitnow: {
    name: "Arbeitnow", site: "https://www.arbeitnow.com/", about: "Jobs in Europe, mostly Germany, in offices and remote", pause: HOUR_MS,
    url: () => "https://www.arbeitnow.com/api/job-board-api",
    list: ({ data }) => data,
    title: (job) => job.title,
    read: (job) => ({ id: `arbeitnow:${job.slug}`, title: job.title, company: job.company_name, place: job.location, remote: job.remote === true, url: job.url, text: job.description, time: job.created_at, says: { kind: job.job_types } }),
  },
};

/** "greenhouse:acme" as its board and its name there. Null if it is no board we know. */
function splitKey(key) {
  const [board, slug] = String(key).split(/:(.*)/);
  return Object.hasOwn(BOARDS, board) && slug ? { board, slug } : null;
}

const HOSTS = [
  [/^(boards|job-boards|boards-api)(\.eu)?\.greenhouse\.io$/, "greenhouse"],
  [/^(jobs|api)\.lever\.co$/, "lever"],
  [/^(jobs|api)\.ashbyhq\.com$/, "ashby"],
  [/^(jobs|careers|api|www)\.smartrecruiters\.com$/, "smartrecruiters"],
  [/^(apply|www|jobs)\.workable\.com$/, "workable"],
  [/^(jobs|api)\.gem\.com$/, "gem"],
];
/** Boards where each company has an address of its own. */
const OWN_HOSTS = [
  [/^([\w-]+)\.workable\.com$/, "workable"],
  [/^([\w-]+)\.recruitee\.com$/, "recruitee"],
  [/^([\w-]+)\.jobs\.personio\.(de|com)$/, "personio"],
  [/^([\w-]+)(?:\.[a-z]{2,3})?\.teamtailor\.com$/, "teamtailor"],
  [/^([\w-]+)\.pinpointhq\.com$/, "pinpoint"],
];
const NOT_AN_OWN_HOST = new Set("www help resources developers developer docs support api app careers career blog status get info".split(" "));
/** Parts of these sites that aren't companies. */
const NOT_A_COMPANY = new Set("embed v0 v1 api j js css static assets images favicon.ico robots.txt jobs view search postings boards accounts companies company oneclick-ui job_board posting-api signup login privacy terms".split(" "));
/** The board of a company, from a link to its list or to one of its jobs. */
function companyFrom(value) {
  const said = String(value).trim();
  const url = parseUrl(/^https?:/i.test(said) ? said : `https://${said}`);
  if (!url) return null;
  const kind = HOSTS.find(([host]) => host.test(url.hostname))?.[1];
  const parts = url.pathname.split("/").filter(Boolean);
  const after = (word) => parts[parts.indexOf(word) + 1];
  let slug = parts[0];
  if (!kind) {
    for (const [host, board] of OWN_HOSTS) {
      const own = host.exec(url.hostname);
      if (own) return NOT_AN_OWN_HOST.has(own[1]) ? null : `${board}:${own[1]}${own[2] === "com" ? ".com" : ""}`;
    }
    return null;
  }
  if (parts[0] === "embed") slug = url.searchParams.get("for");
  else if (/^(boards-)?api\./.test(url.hostname) || (kind === "workable" && parts[0] === "api")) slug = after({ greenhouse: "boards", lever: "postings", ashby: "job-board", smartrecruiters: "companies", workable: "accounts", gem: "v0" }[kind]);
  return slug && /^[\w.%-]{1,80}$/.test(slug) && !NOT_A_COMPANY.has(slug.toLowerCase()) ? `${kind}:${slug}` : null;
}

/** The board that a company's own careers page links to most. Null if there is none. */
function boardIn(html) {
  const text = html.replace(/\\u002f/gi, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");
  const count = new Map();
  for (const [link] of text.matchAll(/(?:https?:)?\/\/[\w.-]*\.(?:greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|gem\.com|recruitee\.com|personio\.(?:de|com)|teamtailor\.com|pinpointhq\.com)\/[^"'\s<>\\)]*/gi)) {
    const key = companyFrom(link.replace(/^\/\//, "https://"));
    if (key) count.set(key, (count.get(key) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const problemOf = (error) => (error.name === "TimeoutError" ? "It took too long." : error.isPlain ? error.message : "I couldn't read its list.");
const plainError = (message, status = 0) => Object.assign(new Error(message), { isPlain: true, status });

/** Reads an answer, but stops at `most` bytes. */
async function readBody(response, most) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > most) throw plainError("Its answer is too big.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Whether a name on the web leads to this laptop or the home network. */
function isPrivateAddress(address) {
  const ip = address.toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  return ip.includes(":") ? /^(::1?$|f[cd]|fe[89ab]|ff|::ffff:|64:ff9b:)/.test(ip) : isPrivateHost(ip);
}

/**
 * Asks boards politely: only a few questions at once for each site, and none after a
 * site said that it is busy. Make a new one for each look.
 * @param {typeof fetch} fetch
 * @param {object} [more] For pages that the user names, which can lead anywhere.
 * @param {typeof fetch} [more.openPage] Like `fetch`, but it never follows a redirect.
 * @param {(host: string) => Promise<string[]>} [more.resolve] The addresses of a host.
 */
function createAsker(fetch, { openPage = fetch, resolve = async () => [] } = {}) {
  const hosts = new Map();
  const hostOf = (url) => {
    const name = new URL(url).host;
    if (!hosts.has(name)) hosts.set(name, { working: 0, waiting: [], isBusy: false });
    return hosts.get(name);
  };
  async function getText(url, { accept = "application/json", most = LIMITS.answerBytes, open = fetch } = {}) {
    const host = hostOf(url);
    if (host.working >= LIMITS.atOnce) await new Promise((resolve) => host.waiting.push(resolve));
    else host.working += 1;
    try {
      if (host.isBusy) throw plainError("It is busy. I ask again next time.", 429);
      const response = await open(url, { headers: { accept }, credentials: "omit", signal: AbortSignal.timeout(LIMITS.timeoutMs) });
      if (response.status === 429 || response.status === 503) {
        host.isBusy = true;
        throw plainError("It is busy. I ask again next time.", response.status);
      }
      if (response.status >= 300 && response.status < 400) throw Object.assign(plainError("It moved."), { location: response.headers.get("location") ?? "" });
      if (!response.ok) throw plainError(response.status === 404 ? "There is no such list." : `It answered ${response.status}.`, response.status);
      const landed = response.url && parseUrl(response.url);
      if (landed && isPrivateHost(landed.hostname)) throw plainError("That page isn't on the web.");
      return await readBody(response, most);
    } finally {
      // The place goes straight to the next one in line.
      const next = host.waiting.shift();
      if (next) next();
      else host.working -= 1;
    }
  }
  /** Follows a page from address to address, and looks at each one before it asks there. */
  async function getPage(first, accept = "text/html, */*;q=0.5") {
    let url = first;
    for (let i = 0; i < LIMITS.moves; i++) {
      const page = parseUrl(url);
      const isOnWeb = page?.protocol === "https:" && !isPrivateHost(page.hostname) && !(await resolve(page.hostname).catch(() => [])).some(isPrivateAddress);
      if (!isOnWeb) throw plainError("That page isn't on the web.");
      try {
        return await getText(page.href, { accept, most: LIMITS.pageBytes, open: openPage });
      } catch (error) {
        if (!error.location || !URL.canParse(error.location, page.href)) throw error;
        url = new URL(error.location, page.href).href;
      }
    }
    throw plainError("It moved too often.");
  }
  const getJson = async (url) => JSON.parse(await getText(url));
  return {
    getPage, getJson,
    getText: (url) => getText(url, { accept: "*/*" }),
    /** What a board answers, whatever it writes in. */
    getFrom: async (board, url) => (board.parse ? board.parse(await getText(url, { accept: "application/xml, text/xml, */*" })) : getJson(url)),
  };
}

/** A source that the user added by its address: { name, site, url, kind }. */
const ownBoard = (key, { name, site, url, kind }) =>
  listBoard(key, { name, site, about: kind === "feed" ? "A feed that you added" : "A list on GitHub that you added", pause: HOUR_MS }, async (ask) =>
    kind === "feed" ? (readFeed(await ask.getPage(url), name) ?? []) : readList(kind, await ask.getText(url)),
  );

/** The list of jobs in a project on GitHub: { name, site, url, kind }. Null if the link is to something else. */
async function findOnGitHub(link, ask) {
  const url = parseUrl(link);
  if (!url || !/^(www\.)?(github\.com|raw\.githubusercontent\.com)$/.test(url.hostname)) return null;
  const isRaw = url.hostname.startsWith("raw");
  const parts = url.pathname.split("/").filter(Boolean);
  const [owner, repo] = [parts[0], parts[1]?.replace(/\.git$/, "")];
  if (!owner || !repo) throw plainError("Paste the link of one project on GitHub, the one with the list.");
  const rest = isRaw ? parts.slice(2) : parts[2] === "blob" ? parts.slice(3) : [];
  const [branch, ...file] = rest[0] === "refs" ? rest.slice(2) : rest;
  const files = file.length > 0 ? [`${branch}/${file.join("/")}`] : [`HEAD/${LISTINGS}`, "HEAD/README.md"];
  for (const path of files) {
    const kind = path.endsWith(".json") ? "listings" : "table";
    const from = onGitHub(`${owner}/${repo}/${path}`);
    try {
      if (readList(kind, await ask.getText(from)).length > 0) return { name: line(decodeURIComponent(repo).replace(/[-_]+/g, " "), 60), site: `https://github.com/${owner}/${repo}`, url: from, kind };
    } catch (error) {
      if (error.isPlain && error.status !== 404) throw error;
    }
  }
  throw plainError("I can't find a table of jobs in that project on GitHub.");
}

/** A feed at this text, or the address of a feed about jobs that the page names. */
function feedIn(text, url) {
  const jobs = readFeed(text);
  if (jobs) return { name: feedName(text) || new URL(url).hostname, jobs };
  for (const [tag] of text.slice(0, 300_000).matchAll(/<link\b[^<>]{0,800}>/gi)) {
    const href = /\bhref=["']?([^"'\s<>]+)/i.exec(tag)?.[1];
    if (/application\/(rss|atom)\+xml/i.test(tag) && /job|career|vacanc|opening|position/i.test(tag) && href && URL.canParse(href, url)) return { at: new URL(href.replace(/&amp;/g, "&"), url).href };
  }
  return null;
}

/** Keys where a company could be, by its name alone. */
function guessKeys(name) {
  const said = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\b(inc|llc|ltd|limited|corp|corporation|gmbh)\b\.?/g, "").replace(/&/g, " and ").trim();
  const words = said.split(/[^a-z\d]+/).filter(Boolean);
  const slugs = [...new Set([words.join(""), words.join("-")])].filter((slug) => slug.length > 1 && slug.length < 60);
  return ["greenhouse", "ashby", "lever", "workable", "smartrecruiters", "recruitee", "pinpoint", "gem"].flatMap((board) => slugs.map((slug) => `${board}:${slug}`));
}

/** What a posting says on its own page, or null. For a job that a list only names. */
async function readPosting(link, ask) {
  const url = parseUrl(link);
  const company = companyFrom(link);
  const number = url?.pathname.split("/").filter(Boolean);
  if (company) {
    const { board, slug } = splitKey(company);
    const { read } = BOARDS[board];
    const one = { greenhouse: () => /\/jobs\/(\d+)/.exec(url.pathname)?.[1] ?? url.searchParams.get("token"), lever: () => /^[\da-f-]{36}$/.exec(number[1] ?? "")?.[0] }[board]?.();
    try {
      if (one && board === "greenhouse") return read(await ask.getJson(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${one}`), slug);
      if (one) return { company: COMPANY_NAMES[company] ?? slug, ...read(await ask.getJson(`https://api.lever.co/v0/postings/${slug}/${one}?mode=json`), slug) };
      if (board === "ashby" && number[1]) {
        const job = BOARDS.ashby.list(await ask.getJson(BOARDS.ashby.url(slug))).find(({ id }) => id === number[1]);
        if (job) return { company: COMPANY_NAMES[company] ?? slug, ...read(job, slug) };
      }
    } catch {
      // Its page may still say it.
    }
  }
  return postingIn(await ask.getPage(link));
}

/**
 * The jobs of one source that `isWanted` by their title.
 * @returns {Promise<{ jobs: object[], ids: Set<string> | null }>} `ids` has every job on the list, or is null if that isn't known.
 */
async function askSource({ source, words, ask, isWanted, known, most, own = null }) {
  const company = splitKey(source);
  const board = company ? BOARDS[company.board] : (own ?? OPEN_BOARDS[source]);
  const slug = company?.slug;
  const read = (raw) => {
    try {
      return board.read(raw, slug);
    } catch {
      return null;
    }
  };
  const answer = board.ask ? await board.ask(ask) : await ask.getFrom(board, company ? board.url(slug, words) : board.url(words));
  const all = board.list(answer).filter((raw) => raw && typeof raw === "object");
  const wanted = all.filter((raw) => isWanted(line(board.title(raw))));
  const jobs = [];
  let left = LIMITS.details;
  for (const [index, raw] of wanted.slice(0, most).entries()) {
    // Reading hundreds of long texts must not freeze the browser.
    if (index % 8 === 7) await new Promise((resolve) => setImmediate(resolve));
    let full = raw;
    if (board.more) {
      const id = line(read(raw)?.id, 300);
      const old = known.get(id);
      const here = old?.seen.find((item) => item.id === id);
      if (here && old.text) {
        jobs.push({ ...old, ...here, seen: [here] });
        continue;
      }
      if (left-- <= 0) continue;
      // Without its description it is still a job.
      full = { ...raw, ...(await ask.getJson(board.more(raw, slug)).catch(() => ({}))) };
    }
    const job = read(full);
    const cleaned = job && clean({ ...job, company: job.company || COMPANY_NAMES[source] || slug, from: board.name }, source);
    if (cleaned) jobs.push(cleaned);
  }
  return { jobs, ids: company && !board.isPart ? new Set(all.map((raw) => line(read(raw)?.id, 300))) : null };
}

/** One job as it is kept, from what a board said. Null if it has no title or no safe address. */
function clean(raw, source) {
  const url = parseUrl(raw.url);
  const title = line(plain(raw.title));
  if (!url || url.protocol !== "https:" || !title) return null;
  const place = line(raw.place, 3_000) || (raw.remote ? "Remote" : "");
  const text = plain(raw.text);
  const company = rightName(line(plain(raw.company), 100).replace(/^[a-z](?=[a-z]*\b)/, (letter) => letter.toUpperCase()));
  const saidRemote = raw.remote === true || /\bremote|anywhere\b/i.test(place);
  const facts = factsOf({ title, company, place, remote: saidRemote, text, says: raw.says });
  const remote = isRemoteJob({ remote: saidRemote, place, facts });
  const id = line(raw.id, 300);
  return {
    source, facts, id, title, company, place, remote,
    url: url.href, text: text.slice(0, LIMITS.text), pay: payText(facts.pay, line(raw.pay, 80)), time: day(raw.time), from: raw.from,
    seen: [{ source, id, url: url.href, from: raw.from }],
  };
}

const companyKey = (name) => name.toLowerCase().replace(/\b(inc|llc|ltd|limited|corp|corporation|gmbh|co)\b\.?/g, "").replace(/[^\p{L}\d]/gu, "");
const titleKey = (title) => title.toLowerCase().replace(/\bsr\b\.?/g, "senior").replace(/\bjr\b\.?/g, "junior").replace(/\bremote\b/g, "").replace(/[^\p{L}\d+#]+/gu, " ").trim();
const nameKey = (job) => `${companyKey(job.company)}|${titleKey(job.title)}`;
const cityParts = (place) => placeParts(place).filter((part) => !US_STATES.has(part) && countriesOf(part)[0] !== part && part !== "anywhere" && !/^(us|usa|united states)$/.test(part));

/** Whether two jobs with the same title at the same company are one job. */
function isSamePlace(a, b) {
  const [left, right] = [cityParts(a.place), cityParts(b.place)];
  // One list has a job for each city, so only the very same places count there.
  if (a.source === b.source) return a.remote === b.remote && placeParts(a.place).sort().join() === placeParts(b.place).sort().join();
  if (left.some((city) => right.includes(city))) return true;
  if (left.length > 0 && right.length > 0) return false;
  if (!a.place || !b.place) return true;
  const [mine, theirs] = [countriesOf(a.place), countriesOf(b.place)];
  return a.remote === b.remote && (mine.length === 0 || theirs.length === 0 || mine.some((country) => theirs.includes(country)));
}
const isSame = (a, b) => a.id === b.id || (nameKey(a) === nameKey(b) && isSamePlace(a, b));

/** The same job from several places becomes one, with all of them in `seen`. The company's own list comes first. */
function mergeSame(jobs) {
  const byName = new Map();
  const isOwn = (job) => job.source.includes(":");
  const sorted = [...jobs].sort((a, b) => Number(isOwn(b)) - Number(isOwn(a)) || b.text.length - a.text.length);
  const kept = [];
  const ids = new Set();
  for (const job of sorted) {
    if (ids.has(job.id)) continue;
    ids.add(job.id);
    const key = nameKey(job);
    const group = byName.get(key) ?? [];
    byName.set(key, group);
    const twin = group.find((other) => isSamePlace(other, job));
    if (twin) {
      twin.seen = [...twin.seen, ...job.seen.filter((item) => !twin.seen.some((other) => other.id === item.id))].slice(0, 12);
      twin.pay ||= job.pay;
      twin.facts = { ...twin.facts, pay: twin.facts.pay ?? job.facts.pay, visa: twin.facts.visa || job.facts.visa, citizens: twin.facts.citizens || job.facts.citizens, citizenOnly: twin.facts.citizenOnly || job.facts.citizenOnly, opt: twin.facts.opt || job.facts.opt, verify: twin.facts.verify || job.facts.verify, newGrad: twin.facts.newGrad || job.facts.newGrad };
      twin.time ||= job.time;
      continue;
    }
    const own = { ...job, seen: [...job.seen] };
    group.push(own);
    kept.push(own);
  }
  return kept;
}

/** The job without the places that `isGone`. Null if it isn't anywhere else. */
function withoutPlaces(job, isGone) {
  const seen = job.seen.filter((item) => !isGone(item));
  if (seen.length === 0) return null;
  return { ...job, ...seen[0], seen };
}

/** Jobs that an earlier version kept don't say everything yet. */
function older(job) {
  const [kind, slug] = job.id.split(":");
  const source = job.source ?? (kind === "greenhouse" ? `${kind}:${slug}` : Object.hasOwn(OPEN_BOARDS, kind) ? kind : `${kind}:${job.company.toLowerCase().replace(/[^\w.-]/g, "")}`);
  const said = job.facts ?? {};
  // Its text may have been cut then, so what was known still counts.
  const more = { citizens: said.citizens === true, newGrad: said.newGrad === true, visa: said.visa ?? "" };
  const facts = typeof said.citizenOnly === "boolean" ? { ...said } : typeof said.newGrad === "boolean" ? { ...factsOf({ ...job, says: more }), ...said, citizenOnly: factsOf({ ...job, says: {} }).citizenOnly } : { ...factsOf({ ...job, says: { pay: job.pay } }), ...(job.facts && { mode: job.facts.mode, kind: job.facts.kind, pay: job.facts.pay }) };
  // Their pay had other styles, and hybrid jobs counted as remote.
  facts.pay ??= payIn(job.pay ?? "");
  if (facts.pay && !facts.pay.hourly && /\bhour|\/\s?hr?\b/i.test(job.pay ?? "")) facts.pay = payIn(job.pay) ?? facts.pay;
  if (facts.mode === "remote" && !job.from?.match(/Himalayas|Remotive|Jobicy/)) facts.mode = factsOf({ ...job, says: {} }).mode;
  return { ...job, source, facts, company: rightName(job.company), pay: payText(facts.pay, job.pay ?? ""), remote: isRemoteJob({ ...job, facts }), seen: job.seen ?? [{ source, id: job.id, url: job.url, from: job.from }] };
}

module.exports = { askSource, boardIn, clean, companyFrom, feedIn, findOnGitHub, guessKeys, isPrivateAddress, mark, ownBoard, readPosting, shortUrl, createAsker, isSame, line, mergeSame, older, plain, problemOf, splitKey, withoutPlaces, BOARDS, COMPANY_NAMES, FIRST_COMPANIES, OLD_COMPANIES, OPEN_BOARDS };
