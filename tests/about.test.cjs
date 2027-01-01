// What the "About you" part of the Jobs screen keeps: details and answers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createJobs } = require("../apps/desktop/electron/jobs.cjs");

const RESUME = "Sam Carter\nBoston, MA | 617-555-0142 | sam.carter@example.com\nMaster of Science in Computer Science, GPA: 3.8\nBuilt a search page for 5,000 recipes with React and Python.";
function jobsIn(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "about-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const same = async (text) => text;
  return createJobs({ file: path.join(folder, "jobs.json"), lock: same, unlock: same, fetch: async () => assert.fail("no network"), chat: async () => assert.fail("no model") });
}

test("an answer about one company is changed and forgotten without the others", async (t) => {
  const jobs = jobsIn(t);
  await jobs.remember("Why do you want to work at Acme?", "The robots.", "Acme");
  await jobs.remember("Why do you want to work at Beta?", "The maps.", "Beta");
  const mine = async (company) => (await jobs.get()).answers.filter((item) => item.company === company);
  const [acme] = await mine("Acme");
  await jobs.saveAnswer(acme.question, "The kind robots.", acme.key, "Acme");
  assert.deepEqual((await mine("Acme")).map(({ key, answer }) => [key, answer]), [[acme.key, "The kind robots."]]);
  await jobs.saveAnswer(acme.question, "", acme.key, "Acme");
  assert.equal((await mine("Acme")).length, 0);
  assert.equal((await mine("Beta")).length, 1);
});

test("the résumé fills in only what is empty", async (t) => {
  const jobs = jobsIn(t);
  await assert.rejects(jobs.fillAbout(), /Add your résumé first/);
  await jobs.addResume({ name: "One", text: RESUME });
  assert.equal((await jobs.get()).person.city, "Boston");
  await jobs.setAbout({ person: { email: "", phone: "617-555-0199" } });
  await jobs.fillAbout();
  const { person } = await jobs.get();
  assert.equal(person.email, "sam.carter@example.com");
  assert.equal(person.phone, "617-555-0199");
});
