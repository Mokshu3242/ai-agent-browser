// Checks how each job board is asked and read, with stand-in answers.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { askSource, boardIn, companyFrom, createAsker, line, mergeSame, plain } = require("../apps/desktop/electron/boards.cjs");

const read = async (source, answers, known = new Map()) => {
  const asked = [];
  const ask = createAsker(async (url) => {
    asked.push(url);
    const found = Object.entries(answers).find(([part]) => url.includes(part));
    return found ? Response.json(found[1]) : new Response("", { status: 404 });
  });
  return { ...(await askSource({ source, words: "ML engineer", ask, isWanted: (title) => /ML/.test(title), known, most: 50 })), asked };
};

test("links of all boards give the company", () => {
  const links = {
    "https://job-boards.greenhouse.io/acme/jobs/1": "greenhouse:acme",
    "https://boards-api.greenhouse.io/v1/boards/acme/jobs": "greenhouse:acme",
    "https://api.lever.co/v0/postings/acme?mode=json": "lever:acme",
    "https://jobs.ashbyhq.com/mistral.ai/123": "ashby:mistral.ai",
    "https://jobs.smartrecruiters.com/ServiceNow/744": "smartrecruiters:ServiceNow",
    "https://apply.workable.com/acme/j/ABC/": "workable:acme",
    "https://acme.workable.com/": "workable:acme",
  };
  for (const [link, key] of Object.entries(links)) assert.equal(companyFrom(link), key, link);
  for (const link of ["https://apply.workable.com/j/ABC", "https://www.greenhouse.io/", "https://greenhouse.io.evil.example/acme", "https://jobs.lever.co/"]) assert.equal(companyFrom(link), null, link);
  assert.equal(boardIn('<a href="//jobs.lever.co/acme/1">a</a><a href="https://jobs.lever.co/acme/2">b</a><a href="https://boards.greenhouse.io/other">c</a>'), "lever:acme");
});

test("Lever and Ashby give every place", async () => {
  const lever = await read("lever:acme", { lever: [{ id: "1", text: "ML Engineer", hostedUrl: "https://jobs.lever.co/acme/1", categories: { location: "Boston, MA", allLocations: ["Boston, MA", "Austin, TX"], commitment: "Full-time" }, workplaceType: "hybrid", descriptionPlain: "Python", lists: [{ text: "You have", content: "<li>2+ years of experience</li>" }] }, null] });
  assert.equal(lever.jobs[0].place, "Boston, MA; Austin, TX");
  assert.deepEqual([lever.jobs[0].facts.mode, lever.jobs[0].facts.kind, lever.jobs[0].facts.years], ["hybrid", "full", 2]);
  const ashby = await read("ashby:acme", { ashby: { jobs: [{ id: "a", title: "ML Engineer", location: "New York", secondaryLocations: [{ location: "Remote" }], jobUrl: "https://jobs.ashbyhq.com/acme/a", descriptionHtml: "<p>x</p>", workplaceType: "Remote", employmentType: "FullTime" }, { id: "b", title: "ML Lead", isListed: false }] } });
  assert.deepEqual([ashby.jobs.length, ashby.jobs[0].place, ashby.ids.size], [1, "New York; Remote", 1]);
});

test("SmartRecruiters is asked for the text of jobs that fit, and only once", async () => {
  const list = { totalFound: 2, content: [{ id: "1", name: "ML Engineer", company: { name: "Acme" }, location: { city: "Austin", region: "TX", country: "us" }, experienceLevel: { id: "mid_senior_level" } }, { id: "2", name: "Chef" }] };
  const answers = { "postings/1": { jobAd: { sections: { companyDescription: { text: "We rock" }, jobDescription: { title: "Job", text: "<p>Python</p>" } } } }, "postings?": list };
  const first = await read("smartrecruiters:Acme", answers);
  assert.equal(first.asked.length, 2);
  assert.deepEqual([first.jobs[0].place, first.jobs[0].text, first.jobs[0].facts.level], ["Austin, TX, United States", "Job\nPython", ""]);
  assert.equal(first.ids, null);
  const again = await read("smartrecruiters:Acme", answers, new Map([["smartrecruiters:1", first.jobs[0]]]));
  assert.equal(again.asked.length, 1);
  assert.equal(again.jobs[0].text, "Job\nPython");
});

test("Workable reads both ways of writing a place", async () => {
  const { jobs } = await read("workable:acme", { workable: { name: "Acme", jobs: [
    { title: "ML Engineer", shortcode: "A", city: "Boston", state: "Massachusetts", country: "United States", telecommuting: false, url: "https://apply.workable.com/j/A", description: "x", published_on: "2026-12-01" },
    { title: "ML Engineer II", shortcode: "B", location: { location_str: "Austin, Texas, United States", workplace_type: "hybrid" } },
  ] } });
  assert.deepEqual(jobs.map(({ place }) => place), ["Boston, Massachusetts, United States", "Austin, Texas, United States"]);
  assert.deepEqual(jobs.map(({ facts }) => facts.mode), ["office", "hybrid"]);
  assert.equal(jobs[1].url, "https://apply.workable.com/acme/j/B/");
});

test("a site is asked a few things at once, and left alone when it is busy", async () => {
  let working = 0;
  let most = 0;
  let count = 0;
  const ask = createAsker(async () => {
    count += 1;
    most = Math.max(most, ++working);
    await new Promise((resolve) => setTimeout(resolve, 5));
    working -= 1;
    return count > 5 ? new Response("", { status: 429 }) : Response.json({});
  });
  const done = await Promise.allSettled(Array.from({ length: 30 }, (_, index) => ask.getJson(`https://a.example/${index}`)));
  assert.equal(most, 3);
  assert.ok(count < 10);
  assert.ok(done.some(({ status }) => status === "fulfilled") && done.at(-1).reason.message.includes("busy"));
});

test("other cities and other titles are other jobs", () => {
  const job = (source, id, title, place, remote = false) => ({ id, source, title, company: "Acme", place, remote, text: "", pay: "", time: 0, facts: { pay: null }, seen: [{ id, source, url: "https://a.example", from: source }] });
  const count = (...jobs) => mergeSame(jobs).length;
  assert.equal(count(job("lever:acme", "1", "ML Engineer", "Boston, MA"), job("jobicy", "2", "ML Engineer", "Boston")), 1);
  assert.equal(count(job("lever:acme", "1", "ML Engineer", "Boston, MA"), job("lever:acme", "2", "ML Engineer", "Austin, TX")), 2);
  assert.equal(count(job("lever:acme", "1", "ML Engineer", "San Francisco, CA"), job("jobicy", "2", "ML Engineer", "Los Angeles, CA")), 2);
  assert.equal(count(job("lever:acme", "1", "Senior ML Engineer", "Boston"), job("jobicy", "2", "ML Engineer", "Boston")), 2);
  assert.equal(count(job("remotive", "1", "ML Engineer", "Germany", true), job("jobicy", "2", "ML Engineer", "USA", true)), 2);
});

test("descriptions become plain words", () => {
  assert.equal(plain("&lt;div&gt;C &amp;lt; D&lt;/div&gt;&lt;style&gt;a{}&lt;/style&gt;<!-- x -->"), "C < D");
  assert.equal(plain("<path-x>One</path-x><p>Two&nbsp;\u200bthree</p>"), "One\nTwo three");
  assert.equal(plain("under 3 < 4 years"), "under 3 < 4 years");
});

test("a page can't lead to the home network, by a redirect or by its name", async () => {
  const asked = [];
  const pages = { "https://acme.example/jobs": "https://192.168.1.1/admin", "https://ok.example/": "/careers", "https://round.example/": "/" };
  const openPage = async (url) => {
    asked.push(url);
    return pages[url] ? new Response(null, { status: 302, headers: { location: pages[url] } }) : new Response("Hello");
  };
  const resolve = async (host) => ({ "inside.example": ["10.0.0.4"], "inside6.example": ["::1"], "ok.example": ["2606:4700::1", "93.184.216.34"] })[host] ?? [];
  const { getPage } = createAsker(null, { openPage, resolve });
  await assert.rejects(getPage("https://acme.example/jobs"), /isn't on the web/);
  await assert.rejects(getPage("https://inside.example/"), /isn't on the web/);
  await assert.rejects(getPage("https://inside6.example/"), /isn't on the web/);
  assert.deepEqual(asked, ["https://acme.example/jobs"]);
  assert.equal(await getPage("https://ok.example/"), "Hello");
  await assert.rejects(getPage("https://round.example/"), /too often/);
});

test("strange texts are read quickly, and names can't hide what they are", () => {
  const start = performance.now();
  for (const piece of ["<!--", "<script", "<style", "<li", "<p", "<a "]) plain(piece.repeat(200_000));
  assert.ok(performance.now() - start < 2_000);
  assert.equal(plain("a<!-- x -->b<SCRIPT>bad()</SCRIPT>c &constructor; <p class='x'>d</p>"), "abc &constructor;\nd");
  assert.equal(line("Ac\u202eme"), "Acme");
});
