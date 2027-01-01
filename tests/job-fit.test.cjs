// Checks how well jobs fit a new graduate, and that the reasons are true.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { factsOf } = require("../apps/desktop/electron/job-facts.cjs");
const { aimOf, countriesOf, hasWord, placeParts, score, titleFit } = require("../apps/desktop/electron/job-fit.cjs");

const NOW = Date.parse("2026-12-31T12:00:00Z");
const ME = { resume: "Sam Carter\nExample University, MS in Computer Science, May 2026\nPython, PyTorch, SQL and Docker", wishes: { titles: "Machine learning engineer, Software engineer", places: "United States", remote: true }, person: { sponsorship: "Yes", degree: "Master's degree" } };
const fit = (title, text = "", place = "Austin, TX", me = ME) => {
  const remote = /remote/i.test(place);
  return score({ title, place, remote, text, time: NOW, facts: factsOf({ title, company: "Acme", place, remote, text }) }, me, NOW);
};

test("titles that mean the same fit", () => {
  const wants = ["machine learning engineer", "software engineer"];
  for (const title of ["ML Engineer, New Grad", "Software Developer", "SWE II", "Member of Technical Staff"]) assert.equal(titleFit(title, wants), 1, title);
  for (const title of ["Sales Engineer", "Mechanical Engineer", "Platform Sales Manager", "Mechanical Engineer", "Software Sales Executive", "Recruiter, Machine Learning"]) assert.ok(titleFit(title, wants) < 0.5, title);
  for (const title of ["AI Engineer", "Backend Engineer", "Full-Stack Developer", "Deep Learning Engineer"]) assert.ok(titleFit(title, wants) > 0.8, title);
  assert.equal(titleFit("Machine Learning Engineer", ["AI/ML engineer"]), 1);
  assert.equal(titleFit("Data Scientist", ["new grad data scientist"]), 1);
});

test("places", () => {
  assert.deepEqual(placeParts("San Francisco, CA; Remote - US"), ["san francisco", "california", "united states"]);
  assert.deepEqual(countriesOf("NYC | Toronto, ON"), ["united states", "canada"]);
  assert.ok(fit("ML Engineer").why.includes("In a country you named"));
  const near = (place, places) => fit("ML Engineer", "", place, { ...ME, wishes: { ...ME.wishes, places } }).why.find((why) => /^Near/.test(why));
  assert.equal(near("Cambridge, MA USA", "Boston, United States"), "Near Boston");
  assert.equal(near("Jersey City, NJ", "NYC"), "Near New York");
  assert.equal(near("Bellevue", "Seattle"), "Near Seattle");
  for (const place of ["Cambridge, UK", "Cambridge", "Boston, MA", "Austin, TX", "Arlington, TX"]) assert.equal(near(place, "Boston, Washington DC, United States"), undefined, place);
  assert.ok(fit("ML Engineer", "", "Remote, Germany").far);
  assert.ok(!fit("ML Engineer", "", "Remote - USA").far);
  assert.ok(fit("ML Engineer", "", "Remote - USA").why.includes("Remote, and open to where you are"));
  assert.ok(fit("ML Engineer", "", "Berlin").points < fit("ML Engineer").points);
});

test("what a new graduate can't get is low, and says why", () => {
  const good = fit("ML Engineer, New Grad", "Python and PyTorch. We sponsor visas.");
  assert.deepEqual(good.why.slice(0, 4), ["The kind of job you want", "Open to new graduates", "Sponsors visas", "Asks for Python and PyTorch, which you have"]);
  const low = [["ML Engineer", "U.S. citizenship is required.", /citizens/], ["ML Engineer", "We can't offer visa sponsorship.", /sponsor/], ["Senior ML Engineer", "", /senior/], ["ML Engineer", "8+ years of experience", /8\+ years/], ["Staff ML Engineer", "", /lead/]];
  for (const [title, text, why] of low) {
    const found = fit(title, text);
    assert.ok(found.points <= 50 && good.points > found.points + 25, `${title} ${text} ${found.points}`);
    assert.match(found.why[0], why);
  }
});

test("nothing is held against someone who didn't say", () => {
  const me = { resume: "", wishes: { titles: "ML engineer", places: "", remote: true }, person: {} };
  assert.equal(aimOf(me, NOW).years, null);
  assert.deepEqual(fit("ML Engineer", "8+ years of experience. We can't offer visa sponsorship.", "Austin, TX", me).why, ["The kind of job you want", "New this week"]);
});

test("words to leave out are whole words", () => {
  assert.ok(hasWord("Internship, ML", "intern") && hasWord("Senior Engineer", "senior"));
  assert.ok(!hasWord("Internal Tools", "intern"));
});

test("a hybrid job isn't remote, and its place counts", () => {
  const job = { title: "ML Engineer", place: "Austin, TX", remote: true, text: "", time: NOW, facts: factsOf({ title: "ML Engineer", company: "Acme", place: "Austin, TX", remote: true, text: "We follow a hybrid schedule." }) };
  assert.equal(job.facts.mode, "hybrid");
  const { why } = score(job, { ...ME, wishes: { ...ME.wishes, places: "Newyork" } }, NOW);
  assert.ok(why.includes("Not in a place you named") && !why.some((item) => /remote/i.test(item)));
  assert.ok(fit("ML Engineer", "", "NYC Office", { ...ME, wishes: { ...ME.wishes, places: "Newyork, United States" } }).why.includes("In a place you named"));
});

test("old postings count for less, with a hint", () => {
  const at = (days) => score({ title: "ML Engineer", place: "Austin, TX", text: "", time: NOW - days * 86_400_000, facts: {} }, ME, NOW);
  assert.ok(at(20).points > at(75).points && at(75).points >= at(155).points + 10);
  assert.ok(at(155).against.includes("Posted 155 days ago, may be filled") && at(20).against.length === 0);
});

test("a kind of job also finds its neighbours, and slips don't matter", () => {
  for (const title of ["AI Engineer", "Machine Learning Engineer", "Junior Applied Scientist", "Applied ML Scientist", "Research Engineer", "Data Scientist"]) assert.ok(titleFit(title, ["ml engineer"]) >= 0.6, title);
  for (const title of ["AI Tutor", "Product Manager, AI", "AI Sales Engineer", "Applied Scientist, Chemistry", "Mechanical Engineer"]) assert.ok(titleFit(title, ["ml engineer"]) < 0.5, title);
  assert.equal(titleFit("ML Engineer", ["machine learing enginer"]), 1);
});
