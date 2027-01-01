// Checks the job helper with stand-in job boards and a stand-in model.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { companyFrom, createJobs, madeUp, plain, score } = require("../apps/desktop/electron/jobs.cjs");
const { readDocument } = require("../apps/desktop/electron/document.cjs");

const RESUME = `Sam Carter
sam@example.com | (555) 123-4567 | github.com/samcarter
Web developer with 4 years of React, TypeScript and Node.js.
Built a design system used by 12 teams. Wrote tests with Playwright.`;
const NOW = Date.parse("2026-12-31T12:00:00Z");

const GREENHOUSE = {
  jobs: [
    { id: 1, title: "Web Developer", location: { name: "Boston, MA" }, absolute_url: "https://boards.greenhouse.io/acme/jobs/1", content: "&lt;p&gt;React, TypeScript &amp;amp; Node.js&lt;/p&gt;", first_published: "2026-12-29T00:00:00Z" },
    { id: 2, title: "Web Developer", location: { name: "Berlin" }, absolute_url: "https://boards.greenhouse.io/acme/jobs/2", content: "PHP", first_published: "2026-01-01T00:00:00Z" },
    { id: 3, title: "Chef", location: { name: "Boston, MA" }, absolute_url: "https://boards.greenhouse.io/acme/jobs/3", content: "Cook", first_published: "2026-12-29T00:00:00Z" },
    { id: 4, title: "Senior Web Developer", location: { name: "Boston, MA" }, absolute_url: "https://boards.greenhouse.io/acme/jobs/4", content: "React", first_published: "2026-12-29T00:00:00Z" },
    { id: 5, title: "Web Developer", location: { name: "Boston, MA" }, absolute_url: "javascript:alert(1)", content: "React" },
  ],
};

async function setUp({ chat = async () => "{}", answer = () => GREENHOUSE, ...more } = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jobs-")), "jobs.json");
  const asked = [];
  let time = NOW;
  const options = {
    file,
    lock: async (text) => Buffer.from(text).toString("base64"),
    unlock: async (text) => Buffer.from(text, "base64").toString(),
    fetch: async (url) => (asked.push(url), Response.json(answer(url))),
    chat,
    now: () => time,
    ...more,
  };
  const jobs = createJobs(options);
  for (const company of (await jobs.get()).companies) await jobs.removeCompany(company);
  await jobs.addSource("https://boards.greenhouse.io/acme/jobs/1");
  await jobs.addResume({ name: "web.pdf", text: RESUME });
  await jobs.setAbout({ wishes: { titles: "Web developer", places: "Boston", remote: false, skip: "senior" } });
  await jobs.setFilters({ forMe: false });
  return { jobs, asked, file, options, later: (ms) => (time += ms) };
}

test("the best match is in the right place, and what is left out stays out", async () => {
  const { jobs } = await setUp();
  assert.equal(await jobs.look(), 2);
  const { found } = await jobs.get();
  assert.deepEqual(found.map(({ place }) => place), ["Boston", "Berlin"]);
  assert.ok(found[0].points > found[1].points + 20);
  assert.equal(found[0].text, "React, TypeScript & Node.js");
  assert.ok(found[1].why.some((why) => why.includes("Not in a place")));
});

test("job boards get the kind of job and nothing about the person", async () => {
  const { jobs, asked } = await setUp({ answer: (url) => (url.includes("greenhouse") ? GREENHOUSE : { jobs: [] }) });
  await jobs.setAbout({ wishes: { remote: true } });
  await jobs.look();
  assert.ok(asked.length >= 3);
  for (const url of asked) assert.doesNotMatch(url, /sam|555|example\.com|Playwright/i);
  // Remotive wants at most four visits a day.
  await jobs.look();
  assert.equal(asked.filter((url) => url.includes("remotive")).length, 1);
});

test("the résumé fills in the details, and is kept locked", async () => {
  const { jobs, file, options } = await setUp();
  const { person } = await jobs.get();
  assert.equal(person.name, "Sam Carter");
  assert.equal(person.email, "sam@example.com");
  assert.match(person.phone, /555/);
  await jobs.whenSaved();
  assert.doesNotMatch(fs.readFileSync(file, "utf8"), /Sam Carter/);
  assert.equal((await createJobs(options).get()).person.name, "Sam Carter");
});

test("numbers that a model made up don't stay in a letter", async () => {
  const chat = async ({ messages }) => {
    assert.match(messages[1].content, /Sam Carter/);
    return JSON.stringify({ letter: "Dear hiring team, I led 40 people for 4 years.", points: ["Design system for 12 teams"] });
  };
  const { jobs } = await setUp({ chat });
  await jobs.look();
  const { id } = (await jobs.get()).found[0];
  await jobs.write(id);
  const item = (await jobs.get()).tracked[0];
  assert.doesNotMatch(item.letter, /40/);
  assert.deepEqual(item.check, []);
  assert.deepEqual(item.tips, ["Design system for 12 teams"]);
  assert.equal(typeof item.points, "number");
});

test("the application has the address, and only what the person gave", async () => {
  const { jobs } = await setUp();
  await jobs.look();
  const { id, url } = (await jobs.get()).found[0];
  const { goal, details } = await jobs.application(id);
  assert.ok(goal.includes(url));
  assert.ok(goal.length < 2_000);
  assert.doesNotMatch(goal, /Sam|555/);
  assert.match(details, /E-mail: sam@example\.com/);
  await jobs.setStage(id, "applied");
  assert.equal((await jobs.summary()).applied, 1);
  // It doesn't come back as a new one.
  await jobs.look();
  assert.ok(!(await jobs.get()).found.some((job) => job.id === id));
});

test("it looks by itself once a day, but only after the user did", async () => {
  const { jobs, later } = await setUp();
  assert.equal(await jobs.isDue(), false);
  await jobs.look();
  assert.equal(await jobs.isDue(), false);
  later(25 * 3_600_000);
  assert.equal(await jobs.isDue(), true);
  await jobs.setAbout({ wishes: { daily: false } });
  assert.equal(await jobs.isDue(), false);
});

test("one board that fails doesn't stop the others", async () => {
  const { jobs, options } = await setUp();
  await jobs.addSource("jobs.lever.co/broken");
  const { fetch } = options;
  options.fetch = fetch;
  const failing = createJobs({ ...options, fetch: async (url) => (url.includes("lever") ? new Response("", { status: 404 }) : fetch(url)) });
  assert.equal(await failing.look(), 2);
  assert.equal((await failing.get()).problems.length, 1);
});

test("links to jobs give the board of the company", () => {
  assert.equal(companyFrom("https://jobs.lever.co/plaid/123"), "lever:plaid");
  assert.equal(companyFrom("jobs.ashbyhq.com/linear"), "ashby:linear");
  assert.equal(companyFrom("https://boards.greenhouse.io/embed/job_board?for=acme"), "greenhouse:acme");
  assert.equal(companyFrom("https://evil.example/greenhouse.io/x"), null);
});

test("small helpers", () => {
  assert.equal(plain("<p>One</p><script>x()</script><ul><li>Two</li></ul>"), "One\n- Two");
  assert.deepEqual(madeUp("5 years and 30%", "I have 5 years"), ["30"]);
  const job = { title: "Cook", place: "", remote: false, text: "", time: 0 };
  assert.ok(score(job, { resume: "", wishes: { titles: "web developer", places: "", remote: true } }, NOW).points < 50);
});

test("a résumé is read from PDF and Word", async () => {
  for (const name of ["resume.pdf", "resume.docx"]) {
    const text = await readDocument(fs.readFileSync(path.join(__dirname, "site", name)), name);
    assert.match(text, /@/, name);
    assert.ok(text.length > 100, name);
  }
  await assert.rejects(async () => readDocument(Buffer.from("MZ"), "resume.exe"));
});

test("a remote job for other countries doesn't fit", () => {
  const wants = { resume: "", wishes: { titles: "cook", places: "New York", remote: true } };
  const job = (place) => score({ title: "Cook", place, remote: true, text: "", time: 0 }, wants, NOW);
  assert.ok(job("Albania, Croatia").points < job("United States, Canada").points);
  assert.equal(job("Anywhere").points, job("United States").points);
  assert.ok(job("Albania").why.includes("Remote, but not from where you are"));
});

const CODE = String.raw`\documentclass{article}
\newcommand{\resumeItem}[1]{\item{#1}}
\begin{document}
\section{Experience}
\begin{itemize}
\item Built a design system in React that 12 teams use every day.
\item Wrote browser tests with Playwright and TypeScript for the web shop.
\end{itemize}
\end{document}`;
const standIns = () => {
  const kept = new Map();
  const printed = [];
  return {
    kept, printed,
    files: { write: async (key, pdf) => kept.set(key, pdf), read: async (key) => kept.get(key) ?? null, remove: (key) => kept.delete(key), place: async (key, name) => ({ path: `/tmp/${key}`, name }) },
    print: async (tex) => (printed.push(tex), { pdf: Buffer.from("%PDF"), pages: 1, picture: "" }),
  };
};
const readKept = (file) => JSON.parse(Buffer.from(fs.readFileSync(file, "utf8"), "base64").toString());
const keep = (file, data) => fs.writeFileSync(file, Buffer.from(JSON.stringify(data)).toString("base64"));

test("résumés are added, changed and removed, with their PDFs", async () => {
  const fakes = standIns();
  const { jobs } = await setUp(fakes);
  await assert.rejects(jobs.addResume({ text: "Too short" }), /very short/);
  // The PDF belongs to the words that are there already.
  await jobs.addResume({ name: "web.pdf", text: RESUME, pdf: Buffer.from("%PDF") });
  let { resumes } = await jobs.get();
  assert.equal(resumes.length, 1);
  assert.equal(resumes[0].name, "web");
  assert.ok(resumes[0].hasPdf && fakes.kept.has(resumes[0].id));
  await assert.rejects(jobs.addResume({ text: RESUME, pdf: Buffer.from("%PDF") }), /already have/);
  await jobs.changeResume(resumes[0].id, { name: "Front end", text: `${RESUME}\nAlso knows CSS.` });
  ({ resumes } = await jobs.get());
  assert.equal(resumes[0].name, "Front end");
  assert.match(resumes[0].text, /CSS/);
  assert.ok(!resumes[0].hasPdf && fakes.kept.size === 0);
  await jobs.addResume({ name: "main.tex", text: CODE });
  assert.match((await jobs.get()).resumes[1].tex, /documentclass/);
  await jobs.removeResume(resumes[0].id);
  assert.deepEqual((await jobs.get()).resumes.map(({ name }) => name), ["main"]);
  await assert.rejects(jobs.changeResume(resumes[0].id, { name: "x" }), /isn't there/);
});

test("the résumé for a job is printed, changed by hand, and put back", async () => {
  const fakes = standIns();
  const chat = async () => {
    throw new Error("No model.");
  };
  const { jobs, file } = await setUp({ ...fakes, chat });
  await jobs.addResume({ name: "main.tex", text: CODE });
  await jobs.look();
  const { id } = (await jobs.get()).found[0];
  const main = (await jobs.get()).resumes[1];
  await assert.rejects(jobs.saveTex(id, CODE), /Make the résumé/);
  await jobs.prepare(id, main.id);
  assert.ok(fakes.kept.has(`job-${id}`));
  await jobs.saveTex(id, CODE.replace("12 teams", "12 product teams"));
  assert.match(fakes.printed.at(-1), /12 product teams/);
  assert.equal((await jobs.pdfOf(id)).name, "Sam_Carter_Resume.pdf");
  await assert.rejects(jobs.saveTex(id, "x"), /whole LaTeX/);
  await assert.rejects(jobs.undoChange(id, "nothing"), /isn't there/);

  // One line that a model reworded goes back to how it was.
  await jobs.whenSaved();
  const data = readKept(file);
  const before = "Built a design system in React that 12 teams use every day.";
  const after = "Made a React design system that 12 teams use every day.";
  Object.assign(data.tracked[0].resume, { tex: CODE.replace(before, after), changes: [{ kind: "line", id: "c1", where: "", before, after }] });
  keep(file, data);
  const again = createJobs({ file, lock: async (text) => Buffer.from(text).toString("base64"), unlock: async (text) => Buffer.from(text, "base64").toString(), fetch: null, chat, ...fakes });
  await again.undoChange(id, "c1");
  assert.ok(fakes.printed.at(-1).includes(before) && !fakes.printed.at(-1).includes(after));
  assert.deepEqual((await again.get(id)).tracked[0].resume.changes, []);
  const { file: pdf, person } = await again.application(id);
  assert.equal(pdf.path, `/tmp/job-${id}`);
  assert.match(person.resume, /design system/);
});

test("answers are kept, replaced and forgotten", async () => {
  const { jobs, options } = await setUp();
  await jobs.saveAnswer("Do you have a driver's license?", "Yes");
  await jobs.remember("Do you like Acme tea?", "Yes", "Acme");
  let { answers } = await createJobs(options).get();
  assert.equal(answers.length, 2);
  const { key } = answers.find(({ question }) => question.includes("license"));
  await jobs.saveAnswer("Do you have a driver's license?", "No", key);
  ({ answers } = await jobs.get());
  assert.deepEqual(answers.filter((item) => item.key === key).map(({ answer }) => answer), ["No"]);
  await jobs.saveAnswer("", "", key);
  assert.equal((await jobs.get()).answers.length, 1);
});

test("what an earlier version kept is still there", async () => {
  const { options, file } = await setUp();
  keep(file, { resume: RESUME, person: { name: "Sam Carter", links: "https://linkedin.com/in/sam, github.com/samcarter sam.example.com" }, companies: ["lever:acme"], found: [{ id: "greenhouse:acme:1", title: "Web Developer", company: "Acme", place: "Boston, MA", url: "https://a.example/1", text: "React", pay: "", time: 0, points: 50, why: [], from: "Greenhouse" }] });
  const kept = await createJobs(options).get();
  assert.equal(kept.resumes[0].text, RESUME);
  assert.deepEqual([kept.person.linkedin, kept.person.github, kept.person.website], ["https://linkedin.com/in/sam", "github.com/samcarter", "sam.example.com"]);
  assert.equal(kept.found[0].source, "greenhouse:acme");
  // New companies come along, but not the old ones that the user had removed.
  assert.ok(kept.companies.includes("lever:acme") && kept.companies.includes("greenhouse:databricks") && !kept.companies.includes("greenhouse:stripe"));
});

test("broken data never stops the start", async () => {
  const { options, file } = await setUp();
  const good = { id: "ashby:1", title: "Cook", company: "Acme", place: "", url: "https://a.example/1", text: "x".repeat(50_000), stage: "applied" };
  keep(file, { found: "no", tracked: [null, 5, { id: 1 }, { ...good, url: "javascript:1" }, good], resumes: [null, { id: "a" }], wishes: null, person: [], answers: [{}], filters: 3, companies: ["evil:x", "lever:acme", 7], asked: { x: null }, off: {} });
  const kept = await createJobs(options).get();
  assert.deepEqual(kept.tracked.map(({ id, stage }) => [id, stage]), [["ashby:1", "applied"]]);
  assert.ok(kept.companies.includes("lever:acme") && !kept.companies.includes("evil:x"));

  for (const broken of ["not json", ""]) {
    fs.writeFileSync(file, Buffer.from(broken).toString("base64"));
    const fresh = await createJobs(options).get();
    assert.equal(fresh.tracked.length, 0);
    assert.match(fresh.problems[0], /old file is still there/);
  }
  assert.equal(fs.readdirSync(path.dirname(file)).filter((name) => name.endsWith(".broken")).length, 2);
});

const job = (id, title, place = "Boston, MA") => ({ id, title, location: { name: place }, absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}`, content: "React", first_published: "2026-12-29T00:00:00Z" });
const remotive = (id, title, company, place) => ({ id, title, company_name: company, candidate_required_location: place, url: `https://remotive.com/${id}`, description: "React", publication_date: "2026-12-30T00:00:00" });

test("the same job on two boards is there once, and stays when one of them is switched off", async () => {
  const answer = (url) => (url.includes("greenhouse") ? { jobs: [job(1, "Web Developer", "Remote - US"), job(2, "Web Developer", "Berlin")] } : url.includes("remotive") ? { jobs: [remotive(7, "Web Developer (Remote)", "Acme, Inc.", "USA"), remotive(8, "Web Developer", "Other", "USA")] } : { jobs: [] });
  const { jobs } = await setUp({ answer });
  await jobs.setAbout({ wishes: { remote: true } });
  await jobs.look();
  const { found, sources } = await jobs.get();
  assert.equal(found.length, 3);
  const both = found.find(({ id }) => id === "greenhouse:acme:1");
  assert.deepEqual(both.seen.map(({ from }) => from), ["Greenhouse", "Remotive"]);
  assert.equal(sources.find(({ key }) => key === "remotive").found, 2);
  assert.equal(await jobs.setFilters({ from: ["remotive"] }), 2);
  await jobs.setFilters({ from: [] });
  await jobs.setSource("greenhouse:acme", false);
  const left = (await jobs.get()).found;
  assert.deepEqual(left.map(({ id }) => id).sort(), ["remotive:7", "remotive:8"]);
  assert.equal(left.find(({ id }) => id === "remotive:7").url, "https://remotive.com/7");
});

test("a job that was taken down goes away, and is marked if the user saved it", async () => {
  let list = [job(1, "Web Developer"), job(2, "Web Developer", "New York"), job(3, "Web Developer", "Austin, TX")];
  const { jobs, later } = await setUp({ answer: () => ({ jobs: list }) });
  await jobs.look();
  await jobs.setStage("greenhouse:acme:1", "saved");
  await jobs.remove("greenhouse:acme:3");
  list = [job(3, "Web Developer", "Austin, TX")];
  later(3_600_000);
  assert.equal(await jobs.look(), 0);
  assert.equal((await jobs.get()).tracked[0].isGone, true);
});

test("a board that fails keeps its jobs for some days", async () => {
  let isDown = false;
  const { jobs, later, options } = await setUp();
  const flaky = createJobs({ ...options, fetch: async (url) => (isDown && !url.includes("lever") ? new Response("busy", { status: 429 }) : Response.json(url.includes("lever") ? [] : GREENHOUSE)) });
  await flaky.addSource("https://jobs.lever.co/other");
  assert.equal(await flaky.look(), 2);
  isDown = true;
  later(3_600_000);
  assert.equal(await flaky.look(), 2);
  assert.match((await flaky.get()).problems[0], /busy/);
  later(8 * 86_400_000);
  assert.equal(await flaky.look(), 0);
  await jobs.whenSaved();
});

test("companies that the app came with go away quietly when their list is gone", async () => {
  const { options, later } = await setUp();
  fs.rmSync(options.file);
  const fetch = async (url) => (url.includes("/cohere") ? new Response("", { status: 404 }) : Response.json(url.includes("lever") ? [] : { jobs: [], content: [] }));
  const jobs = createJobs({ ...options, fetch });
  await jobs.setAbout({ wishes: { titles: "Web developer", remote: false } });
  await jobs.look();
  assert.deepEqual((await jobs.get()).problems, []);
  later(3_600_000);
  await jobs.look();
  assert.ok(!(await jobs.get()).companies.includes("ashby:cohere"));
});

test("a company is added from its own careers page", async () => {
  const pages = { "https://acme.example/careers": '<script src="https:\\/\\/boards.greenhouse.io\\/embed\\/job_board\\/js?for=acmelabs"></script>', "https://empty.example/": "<p>Hi</p>", "https://boards-api.greenhouse.io/v1/boards/acmelabs": '{"name":"Acme Labs"}' };
  const { options } = await setUp();
  const jobs = createJobs({ ...options, fetch: async (url) => (pages[url] ? new Response(pages[url]) : new Response("", { status: 404 })) });
  assert.equal(await jobs.addSource("acme.example/careers"), "Acme Labs");
  assert.ok((await jobs.get()).sources.some(({ key, name }) => key === "greenhouse:acmelabs" && name === "Acme Labs"));
  await assert.rejects(jobs.addSource("https://empty.example/"), /can't read the jobs/);
  await assert.rejects(jobs.addSource("jobs.lever.co/typo"), /no list of jobs/);
  for (const link of ["http://192.168.1.1/x", "https://localhost/", ""]) await assert.rejects(jobs.addSource(link), /[Pp]aste a link/);
  await assert.rejects(jobs.addSource("Nonsense Company"), /can't find a list/);
});

test("a résumé with code and one without, with nearly the same words, are one", async () => {
  const fakes = standIns();
  const { jobs, file, options } = await setUp(fakes);
  const words = CODE.replace(/\\\w+(\{\w*\})?|[{}]/g, " ").replace("every day", "daily");
  await jobs.addResume({ name: "cv.pdf", text: words, pdf: Buffer.from("%PDF") });
  await jobs.addResume({ name: "main.tex", text: CODE });
  const own = async (from) => (await from.get()).resumes.filter(({ text }) => /12 teams use/.test(text));
  let [one, ...rest] = await own(jobs);
  assert.ok(rest.length === 0 && one.tex && one.hasPdf && fakes.kept.has(one.id));
  // The same words once more don't make another one.
  await jobs.addResume({ text: words });
  assert.equal((await own(jobs)).length, 1);
  await jobs.whenSaved();
  // Doubles from an earlier version go too, and the PDF stays.
  const data = readKept(file);
  data.resumes = [{ id: "a", name: "cv", text: words, tex: "", hasPdf: true, addedAt: 1 }, { id: "b", name: "main", text: one.text, tex: CODE, hasPdf: false, addedAt: 2 }];
  fakes.kept.set("a", Buffer.from("%PDF"));
  keep(file, data);
  [one, ...rest] = (await createJobs(options).get()).resumes;
  assert.deepEqual([rest.length, one.id, one.hasPdf, fakes.kept.has("b"), fakes.kept.has("a")], [0, "b", true, true, false]);
});

test("old kept jobs get the right name, pay and way of working", async () => {
  const { jobs, file, options } = await setUp();
  await jobs.look();
  await jobs.whenSaved();
  const data = readKept(file);
  const old = { id: "ashby:9", source: "ashby:openai", title: "Web Developer", company: "Openai", place: "SF Office; NYC Office", url: "https://jobs.ashbyhq.com/openai/9", text: "React. We use a hybrid work model.", remote: true, time: NOW, pay: "$205K \u2013 $300K \u2022 Offers Equity", facts: { newGrad: false, mode: "remote", years: null, pay: null } };
  data.found.push(old);
  keep(file, data);
  const job = (await createJobs(options).get()).found.find(({ id }) => id === "ashby:9");
  assert.deepEqual([job.company, job.place, job.pay, job.facts.mode, job.remote], ["OpenAI", "San Francisco or New York", "$205K to $300K, equity", "hybrid", false]);
});

test("a job that left the list while its résumé was made is kept, but not one that the user removed", async () => {
  let during = async () => {};
  let list = GREENHOUSE.jobs;
  const chat = async () => {
    await during();
    throw new Error("No model.");
  };
  const { jobs, later } = await setUp({ ...standIns(), chat, answer: () => ({ jobs: list }) });
  await jobs.addResume({ name: "main.tex", text: CODE });
  const main = (await jobs.get()).resumes.find(({ tex }) => tex).id;
  const lookAt = async (jobsNow) => {
    list = jobsNow;
    later(3_600_000);
    await jobs.look();
  };
  await lookAt(GREENHOUSE.jobs);
  const [first, second] = (await jobs.get()).found;
  let isDone = false;
  during = async () => {
    if (!isDone) await lookAt([]);
    isDone = true;
  };
  await jobs.prepare(first.id, main);
  assert.ok(isDone);
  assert.deepEqual((await jobs.get()).tracked.map(({ id }) => id), [first.id]);
  await lookAt(GREENHOUSE.jobs);
  during = () => jobs.remove(second.id);
  await assert.rejects(jobs.prepare(second.id, main), /isn't there anymore/);
  // Cleared data doesn't come back either.
  await lookAt(GREENHOUSE.jobs.map((job) => ({ ...job, id: job.id + 10 })));
  const { found } = await jobs.get();
  during = () => jobs.clear();
  assert.equal(await jobs.prepare(found[0].id, main), null);
  assert.deepEqual((await jobs.get()).tracked, []);
});

test("after a print that failed, no form gets the old PDF", async () => {
  const fakes = standIns();
  const { jobs } = await setUp({ ...fakes, print: async (tex) => {
    if (/broken/.test(tex)) throw new Error("No room on the disk");
    return { pdf: Buffer.from("%PDF"), pages: 1, picture: "" };
  } });
  await jobs.addResume({ name: "main.tex", text: CODE });
  await jobs.look();
  const { found: [{ id }], resumes } = await jobs.get();
  await jobs.prepare(id, resumes.find(({ tex: code }) => code).id);
  const { tex, hasPdf } = (await jobs.get(id)).tracked[0].resume;
  assert.equal(hasPdf, true);
  await assert.rejects(jobs.saveTex(id, `${tex}\n% broken`), /No room/);
  assert.equal((await jobs.get(id)).tracked[0].resume.hasPdf, false);
});
