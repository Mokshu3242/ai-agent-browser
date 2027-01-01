// Checks how lists on GitHub, feeds and the facts on a page are read, and adding by hand.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { askSource, companyFrom, createAsker, guessKeys } = require("../apps/desktop/electron/boards.cjs");
const { createJobs } = require("../apps/desktop/electron/jobs.cjs");
const { postingIn, readFeed, readListings, readTables } = require("../apps/desktop/electron/listings.cjs");

const NOW = Date.parse("2027-01-02T12:00:00Z");
const DAY = 86_400_000;
const TABLE = `# Jobs
| Company | Role | Location | Salary | Posting | Age |
|---|---|:---|---|---|---|
| <a href="https://acme.example"><strong>Acme</strong></a> | Web Developer 🇺🇸 | Boston, MA</br>Austin, TX | $52/hr | <a href="https://jobs.acme.example/1?utm_source=x"><img src="https://i.example/a.png"/></a> | 3d |
| ↳ | Data \\| ML Engineer 🛂 | Remote | | [![Apply](a.svg)](https://simplify.jobs/p/1) [![See](b.svg)](https://jobs.acme.example/2) | Dec 31 |
| **Beta** | Old one | Berlin | | 🔒 | 1mo |

| Name | Stars |
|---|---|
| Company | [x](https://x.example) |
`;
const POSTING = `<script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"Web Developer","hiringOrganization":{"name":"Acme &amp; Sons"},"jobLocation":[{"address":{"addressLocality":"Boston","addressRegion":"MA","addressCountry":"US"}}],"description":"<p>React and Node.js.</p>
<p>We can sponsor visas.</p>","datePosted":"2026-12-30","employmentType":"FULL_TIME","baseSalary":{"currency":"USD","value":{"minValue":50,"maxValue":60,"unitText":"HOUR"}}}]}</script>`;
const FEED = `<?xml version="1.0"?><rss><channel><title>Tiny Board</title><item><title><![CDATA[Web Developer at Acme]]></title><link>https://tiny.example/1</link><description>&lt;p&gt;React&lt;/p&gt;</description><pubDate>Thu, 31 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;

test("a table on GitHub gives its jobs", () => {
  const jobs = readTables(TABLE, NOW);
  assert.deepEqual(jobs.map(({ title, company, place, url }) => [title, company, place, url]), [
    ["Web Developer", "Acme", "Boston, MA; Austin, TX", "https://jobs.acme.example/1?utm_source=x"],
    ["Data | ML Engineer", "Acme", "Remote", "https://jobs.acme.example/2"],
  ]);
  assert.deepEqual([jobs[0].says.citizens, jobs[0].says.min, jobs[0].says.period, jobs[1].says.visa], [true, 52, "hour", "no"]);
  assert.equal(jobs[0].time, NOW - 3 * DAY);
  // Last year's December, not the next one.
  assert.equal(new Date(jobs[1].time).getFullYear(), 2026);
  const html = readTables(`<table><thead><tr><th>Company</th><th>Role</th><th>Location</th><th>Application</th></tr></thead><tbody><tr><td>Acme</td><td>Dev</td><td>NYC</td><td><a href="https://a.example/1">Apply</a></td></tr></tbody></table>`);
  assert.deepEqual([html.length, html[0].title], [1, "Dev"]);
});

test("a listings file leaves out what is closed", () => {
  const item = { company_name: "Acme", title: "Dev", url: "https://a.example/1", locations: ["Boston, MA"], active: true, is_visible: true, date_posted: 1, sponsorship: "Does Not Offer Sponsorship", degrees: ["PhD"] };
  const jobs = readListings([item, { ...item, active: false }, { ...item, is_visible: false }, null]);
  assert.deepEqual([jobs.length, jobs[0].says.visa, jobs[0].says.phd, jobs[0].place], [1, "no", true, "Boston, MA"]);
  assert.equal(readListings({ a: 1 }), null);
});

test("only the newest ones of a long list are read", async () => {
  const list = Array.from({ length: 30 }, (_, index) => ({ company_name: "Acme", title: `Dev ${index}`, url: `https://a.example/${index}`, date_posted: NOW / 1000 + index }));
  const { jobs } = await askSource({ source: "simplify-grads", words: "", ask: createAsker(async () => Response.json(list)), isWanted: () => true, known: new Map(), most: 2 });
  assert.deepEqual(jobs.map(({ title, facts }) => [title, facts.newGrad]), [["Dev 29", true], ["Dev 28", true]]);
});

test("feeds and pages are read, and odd ones take no time", () => {
  assert.deepEqual(readFeed(FEED).map(({ title, company, url }) => [title, company, url]), [["Web Developer", "Acme", "https://tiny.example/1"]]);
  const atom = readFeed('<feed><title>B</title><entry><title>Dev</title><link rel="alternate" href="https://b.example/1?a=1&amp;b=2"/><summary>Hi</summary></entry></feed>', "Beta");
  assert.deepEqual([atom[0].url, atom[0].company], ["https://b.example/1?a=1&b=2", "Beta"]);
  assert.equal(readFeed("<html><p>rss</p></html>"), null);
  const page = postingIn(`<script type="application/ld+json">{broken</script>${POSTING}`);
  assert.deepEqual([page.title, page.company, page.place, page.says.period], ["Web Developer", "Acme & Sons", "Boston, MA, US", "hour"]);
  assert.equal(postingIn("<p>none</p>"), null);
  const start = Date.now();
  for (const bad of ["<item ".repeat(200_000), "<item>".repeat(200_000), "| [".repeat(9_000), "![".repeat(9_000), '<a href="'.repeat(3_000), "[x](https://a(".repeat(2_000)]) {
    readFeed(`<rss>${bad}`);
    postingIn(bad.replaceAll("item", "script"));
    readTables(`| Company | Role | Link |\n|---|---|---|\n| Acme | ${bad.replaceAll("| ", "")} | ${bad.replaceAll("| ", "")} |`);
  }
  assert.ok(Date.now() - start < 1_500, `${Date.now() - start} ms`);
});

test("more company boards are known", async () => {
  const links = { "https://acme.recruitee.com/o/dev": "recruitee:acme", "https://acme.jobs.personio.de/job/1": "personio:acme", "https://acme.jobs.personio.com/": "personio:acme.com", "https://acme.teamtailor.com/jobs/1-dev": "teamtailor:acme", "https://acme.pinpointhq.com/en/postings/1": "pinpoint:acme", "https://jobs.gem.com/acme/x": "gem:acme", "https://api.gem.com/job_board/v0/acme/job_posts/": "gem:acme" };
  for (const [link, key] of Object.entries(links)) assert.equal(companyFrom(link), key, link);
  for (const link of ["https://www.recruitee.com/", "https://acme.recruitee.com.evil.example/", "https://support.teamtailor.com/x"]) assert.equal(companyFrom(link), null, link);
  assert.ok(guessKeys("Acme Labs, Inc.").includes("ashby:acme-labs"));
  const read = async (source, body) => (await askSource({ source, words: "dev", ask: createAsker(async () => new Response(body)), isWanted: () => true, known: new Map(), most: 9 })).jobs[0];
  const personio = await read("personio:acme", "<workzag-jobs><position><id>7</id><office>Munich</office><name>Dev &amp; Ops</name><jobDescriptions><jobDescription><name>Tasks</name><value><![CDATA[<p>Python</p>]]></value></jobDescription></jobDescriptions><schedule>full-time</schedule><createdAt>2026-12-01T00:00:00+00:00</createdAt></position></workzag-jobs>");
  assert.deepEqual([personio.title, personio.place, personio.url, personio.text, personio.facts.kind], ["Dev & Ops", "Munich", "https://acme.jobs.personio.de/job/7", "Tasks\nPython", "full"]);
  const team = await read("teamtailor:acme", "<rss><channel><item><title>Dev</title><description>&lt;p&gt;Go&lt;/p&gt;</description><remoteStatus>hybrid</remoteStatus><link>https://acme.teamtailor.com/jobs/1</link><tt:locations><tt:location><tt:city>Oslo</tt:city><tt:country>Norway</tt:country></tt:location></tt:locations></item></channel></rss>");
  assert.deepEqual([team.place, team.facts.mode, team.text], ["Oslo, Norway", "hybrid", "Go"]);
  const pin = await read("pinpoint:acme", JSON.stringify({ data: [{ id: "1", title: "Dev", url: "https://acme.pinpointhq.com/1", description: "<p>C</p>", workplace_type: "onsite", location: { name: "Leeds" } }] }));
  assert.deepEqual([pin.place, pin.facts.mode], ["Leeds", "office"]);
  assert.equal((await read("gem:acme", JSON.stringify([{ id: "1", title: "Dev", absolute_url: "https://jobs.gem.com/acme/1", content: "x", location: { name: "Austin" } }]))).place, "Austin");
  assert.equal((await read("recruitee:acme", JSON.stringify({ offers: [{ id: 1, title: "Dev", careers_url: "https://acme.recruitee.com/o/dev", description: "x", location: "Paris" }] }))).place, "Paris");
});

const setUp = async (pages) => {
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    const page = pages[url] ?? pages[url.split("?")[0]];
    return page === undefined ? new Response("", { status: 404 }) : new Response(typeof page === "string" ? page : JSON.stringify(page));
  };
  let time = NOW;
  const options = { file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lists-")), "jobs.json"), lock: async (text) => text, unlock: async (text) => text, fetch, chat: async () => "{}", now: () => time };
  const jobs = createJobs(options);
  for (const { key, isCompany } of (await jobs.get()).sources) await (isCompany ? jobs.removeCompany(key) : jobs.setSource(key, false));
  await jobs.setAbout({ wishes: { titles: "Web developer", places: "Boston", remote: false } });
  return { jobs, asked, options, later: (ms) => (time += ms) };
};

test("a list on GitHub is added by its link, and its jobs are read on their own pages", async () => {
  const raw = "https://raw.githubusercontent.com/someone/cool-jobs/HEAD/README.md";
  const { jobs, asked, options, later } = await setUp({ [raw]: TABLE, "https://jobs.acme.example/1?utm_source=x": POSTING });
  assert.equal(await jobs.addSource("https://github.com/someone/cool-jobs"), "cool jobs");
  assert.equal(await jobs.look(), 1);
  const [job] = (await jobs.get()).found;
  assert.deepEqual([job.company, job.facts.visa, job.facts.citizens, job.facts.pay.hourly], ["Acme", "yes", true, true]);
  assert.match(job.text, /React and Node/);
  // Once read, the text stays, and nobody is asked for it again.
  later(2 * DAY);
  const before = asked.length;
  await jobs.look();
  assert.deepEqual(asked.slice(before), [raw]);
  assert.match((await jobs.get()).found[0].text, /React/);
  const again = createJobs(options);
  const source = (await again.get()).sources.find(({ group }) => group === "own");
  assert.deepEqual([source.name, source.found, source.site], ["cool jobs", 1, "https://github.com/someone/cool-jobs"]);
  await again.removeCompany(source.key);
  assert.deepEqual([(await again.get()).all, (await again.get()).sources.filter(({ group }) => group === "own").length], [0, 0]);
  await assert.rejects(jobs.addSource("https://github.com/someone/else"), /can't find a table/);
  // One that comes with the app is only switched on.
  assert.match(await jobs.addSource("https://github.com/SimplifyJobs/New-Grad-Positions").catch((error) => error.message), /can't find a table/);
});

test("a feed is added by its link or by the page that names it", async () => {
  const { jobs } = await setUp({ "https://tiny.example/jobs.rss": FEED, "https://tiny.example/": '<link rel="alternate" type="application/rss+xml" href="/jobs.rss">' });
  assert.equal(await jobs.addSource("tiny.example/"), "Tiny Board");
  assert.equal(await jobs.addSource("https://tiny.example/jobs.rss", "Mine"), "Mine");
  assert.equal((await jobs.get()).sources.filter(({ group }) => group === "own").length, 1);
  await jobs.look();
  assert.equal((await jobs.get()).found[0].company, "Acme");
});

test("a company is found by its name", async () => {
  const { jobs } = await setUp({ "https://boards-api.greenhouse.io/v1/boards/tinyco": { name: "Someone Else" }, "https://api.ashbyhq.com/posting-api/job-board/tinyco": { jobs: [] } });
  assert.equal(await jobs.addSource("Tiny Co"), "Tiny Co");
  assert.deepEqual((await jobs.get()).companies, ["ashby:tinyco"]);
  await assert.rejects(jobs.addSource("Nobody Knows"), /can't find a list/);
});

test("a job is added by hand", async () => {
  const { jobs } = await setUp({ "https://jobs.acme.example/1": POSTING });
  const { id } = await jobs.addJob({ url: "jobs.acme.example/1?utm_source=mail", title: "Lead Dev" });
  const read = (await jobs.get(id)).tracked[0];
  assert.deepEqual([read.title, read.company, read.stage, read.from], ["Lead Dev", "Acme & Sons", "saved", "Added by you"]);
  await jobs.addJob({ url: "https://jobs.acme.example/1", text: "New words" });
  assert.deepEqual((await jobs.get(id)).tracked.map(({ text }) => text), ["New words"]);
  await assert.rejects(jobs.addJob({ url: "https://dark.example/1", title: "Dev" }), /Type the job title/);
  const other = await jobs.addJob({ url: "https://dark.example/1", title: "Dev", company: "Dark" });
  await assert.rejects(jobs.setText(other.id), /paste it here/);
  await jobs.setText(other.id, "Needs 3+ years of experience with React.");
  assert.equal((await jobs.get(other.id)).tracked[0].facts.years, 3);
  for (const url of ["", "javascript:alert(1)", "https://localhost/1", "http://192.168.0.1/x", "file:///c:/x"]) await assert.rejects(jobs.addJob({ url, title: "a", company: "b", text: "c" }), /Paste the link/);
});
