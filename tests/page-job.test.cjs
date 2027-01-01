// Checks how the job on an open page is found, with pages like the ones people look at.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { googleFor, isOpen, jobOn, jobsInResults, ownPage } = require("../apps/desktop/electron/page-job.cjs");
const { readJobWords } = require("../apps/desktop/electron/commands.cjs");
const { createJobs } = require("../apps/desktop/electron/jobs.cjs");

const body = `About the job\n${"You will build web tools with React and Python. ".repeat(14)}\nUS citizenship is required.`;
const page = (url, title, text, more) => jobOn({ url, title, text, data: [], site: "", ...more });

test("the address of the one job", () => {
  assert.equal(ownPage("https://www.linkedin.com/jobs/search/?currentJobId=123&keywords=web"), "https://www.linkedin.com/jobs/view/123/");
  assert.equal(ownPage("https://www.linkedin.com/jobs/view/web-developer-at-acme-456?trk=x"), "https://www.linkedin.com/jobs/view/456/");
  assert.equal(ownPage("https://www.linkedin.com/feed/"), "");
  assert.equal(ownPage("https://www.indeed.com/jobs?q=web&vjk=ab12"), "https://www.indeed.com/viewjob?jk=ab12");
  assert.equal(ownPage("https://www.indeed.com/jobs?q=web"), "");
  assert.ok(!isOpen("https://www.linkedin.com/jobs/search/?currentJobId=123", "https://www.linkedin.com/jobs/view/123/"));
  assert.ok(isOpen("https://www.indeed.com/viewjob?jk=ab12&from=x", "https://www.indeed.com/viewjob?jk=ab12"));
});

test("title, company, place and text of the page", () => {
  const view = "https://www.linkedin.com/jobs/view/1/";
  const names = ({ title, company, place }) => [title, company, place];
  assert.deepEqual(names(page(view, "(2) Web Developer | Acme | LinkedIn", `Home\nWeb Developer\nAcme\n${body}`)), ["Web Developer", "Acme", ""]);
  assert.deepEqual(names(page(view, "Acme hiring Web Developer in Boston, MA | LinkedIn", `Web Developer\n${body}`)), ["Web Developer", "Acme", "Boston, MA"]);
  assert.deepEqual(names(page("https://www.indeed.com/viewjob?jk=1", "Web Developer - Boston, MA - Indeed.com", `Skip\nWeb Developer\nAcme\nBoston, MA\n${body}`)), ["Web Developer", "Acme", "Boston, MA"]);
  assert.deepEqual(names(page("https://jobs.example.com/1", "Job Application for Web Developer at Acme", `Web Developer\n${body}`)), ["Web Developer", "Acme", ""]);
  const data = [JSON.stringify({ "@type": "JobPosting", title: "Web Developer", description: "React", hiringOrganization: { name: "Acme" } })];
  assert.deepEqual(names(page("https://jobs.example.com/1", "Careers", "Hello", { data })), ["Web Developer", "Acme", ""]);
  assert.equal(page("https://example.com/", "Example news", "Hello there"), null);
});

test("it goes on the list with what it asks for, and only once", async () => {
  const nothing = async () => new Response("", { status: 500 });
  const jobs = createJobs({ file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "page-")), "jobs.json"), lock: async (text) => text, unlock: async (text) => text, chat: async () => "{}", fetch: nothing, openPage: nothing, resolve: async () => ["93.184.216.34"] });
  await jobs.setAbout({ wishes: { titles: "Web developer", places: "Boston, United States", status: "international" } });
  const url = "https://www.linkedin.com/jobs/view/1/";
  const seen = page(url, "Web Developer | Acme | LinkedIn", `Web Developer\n${body}`);
  const saved = await jobs.addJob({ url }, seen);
  assert.ok(saved.against.some((why) => /citizens/.test(why)), saved.against.join());
  await jobs.addJob({ url }, seen);
  const { tracked } = await jobs.get();
  assert.equal(tracked.length, 1);
  assert.ok(tracked[0].facts.citizenOnly);
});

test("what a search on Google shows goes into the matches, and job sites for people aren't opened", async () => {
  assert.match(new URL(googleFor("Web developer", "Boston")).searchParams.get("q"), /^"Web developer" Boston \(site:linkedin\.com/);
  const results = jobsInResults([
    { title: "Acme hiring Web Developer in Boston, MA - LinkedIn", url: "https://www.linkedin.com/jobs/view/web-developer-at-acme-11?x=1" },
    { title: "1,000+ Web Developer jobs in Boston", url: "https://www.linkedin.com/jobs/web-developer-jobs-boston" },
    { title: "Job Application for Web Developer at Beta", url: "https://www.google.com/url?q=https://jobs.beta.example/x/2" },
    { title: "Jobs at Gamma", url: "https://jobs.lever.co/gamma" },
    { title: "Job Application for Chef at Delta", url: "https://jobs.delta.example/x/3" },
    { title: "Bad", url: "javascript:alert(1)" },
  ]);
  assert.equal(results.length, 3);
  assert.match(new URL(googleFor("Web developer", "New York, Boston")).searchParams.get("q"), /\("New York" OR "Boston"\)/);
  const shown = ["ML Engineer (Remote) at Acme — United States - Jobs", "Machine Learning Engineer - Remote at Acme IT", "ML Research Engineer (Remote - Acme", "Data Engineer at Acme - Jobs"].map((title, id) => ({ title, url: `https://www.linkedin.com/jobs/view/${id + 1}` }));
  assert.deepEqual(jobsInResults(shown).map(({ title, company, place }) => [title, company, place]), [["ML Engineer (Remote)", "Acme", "United States"], ["Machine Learning Engineer - Remote", "Acme IT", ""], ["ML Research Engineer (Remote", "Acme", ""], ["Data Engineer", "Acme", ""]]);
  const opened = [];
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "google-")), "jobs.json");
  const openPage = async (url) => (opened.push(String(url)), new Response(`<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", title: "Web Developer", description: "We sponsor visas.", hiringOrganization: { name: "Beta" } })}</script>`));
  const start = () => createJobs({ file, lock: async (text) => text, unlock: async (text) => text, chat: async () => "{}", fetch: async () => Response.json({ jobs: [] }), openPage, resolve: async () => ["93.184.216.34"] });
  const jobs = start();
  await jobs.setAbout({ wishes: { titles: "Web developer", places: "Boston" } });
  assert.deepEqual(await jobs.addFromSearch(results.slice(0, 2)), { added: 2, known: 0 });
  assert.deepEqual(await jobs.addFromSearch(results.slice(0, 2)), { added: 0, known: 2 });
  assert.ok(opened.every((url) => !url.includes("linkedin")));
  const again = start();
  await again.look();
  const { found } = await again.get();
  assert.deepEqual(found.map(({ company }) => company).sort(), ["Acme", "Beta"]);
  assert.equal(found.find(({ company }) => company === "Beta").facts.visa, "yes");
  await assert.rejects(again.setText(found.find(({ company }) => company === "Acme").id, ""), /only wants people/);
  assert.ok(opened.every((url) => !url.includes("linkedin")));
});

test("asked for in words", () => {
  for (const words of ["Go on Google and search for web developer jobs", "it should go on google and search for jobs", "search google for data jobs in Boston"]) assert.equal(readJobWords(words)?.command, "google_jobs", words);
  for (const words of ["find jobs at Google", "search google for Steve Jobs", "google the weather"]) assert.notEqual(readJobWords(words)?.command, "google_jobs", words);
});
