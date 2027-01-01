// Checks what is read from a posting, with lines the way companies write them.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { factsOf, filterJobs, payIn, payText, readFilters, visaOf, yearsOf } = require("../apps/desktop/electron/job-facts.cjs");

const facts = (title, text = "") => factsOf({ title, company: "Acme", place: "Boston", remote: false, text });

test("years of experience", () => {
  const lines = [
    ["3+ years of experience with Python", 3], ["0-2 years of professional experience", 0], ["Two or more years of experience", 2],
    ["5+ years building distributed systems", 5], ["Experience: 4 years", 4], ["You have five (5) years of software development experience", 5],
    ["BS and 5 years of experience, or a PhD and 2 years of experience", 2], ["- 2+ years of Python experience\n- 4+ years of industry experience", 4],
    ["2+ years of experience\nNice to have\n8+ years of experience", 2], ["Our founders have 12 years of experience", null],
    ["We are 10 years old", null], ["Vesting over 4 years", null], ["25 years of experience", null], ["", null],
  ];
  for (const [text, years] of lines) assert.equal(yearsOf(text), years, text);
});

test("levels", () => {
  const titles = {
    "Software Engineer, New Grad": "entry", "University Graduate Machine Learning Engineer": "entry", "Software Engineer I": "entry", "Software Engineer II": "mid", "Software Engineer III": "senior",
    "Sr. ML Engineer": "senior", "Staff Software Engineer": "lead", "Member of Technical Staff": "", "Product Manager": "", "Engineering Manager": "lead", "ML Intern": "intern", "New Grad 2027: Engineer II, ML": "entry", "Internal Tools Engineer": "", "Machine Learning Engineer (Early Career)": "entry",
  };
  for (const [title, level] of Object.entries(titles)) assert.equal(facts(title).level, level, title);
});

test("visa sponsorship and who may apply", () => {
  assert.equal(visaOf("Must be authorized to work in the US without visa sponsorship now or in the future."), "no");
  assert.equal(visaOf("We do sponsor visas!"), "yes");
  assert.equal(visaOf("Will you require visa sponsorship?"), "");
  const citizens = (text) => facts("Engineer", text).citizens;
  assert.ok(citizens("Applicants must be a U.S. person, such as a U.S. citizen or lawful permanent resident."));
  assert.ok(citizens("U.S. citizenship is required."));
  assert.ok(!citizens("We consider everyone regardless of citizenship. You must be kind."));
  assert.ok(!citizens("You must be a U.S. citizen, green card holder or visa holder."));
  assert.ok(facts("Engineer", "Ability to obtain and maintain a security clearance").clearance);
  assert.ok(!facts("Engineer", "No security clearance needed").clearance);
  assert.ok(facts("Engineer", "New grads are welcome").newGrad);
  assert.ok(!facts("Engineer", "This is not a role for new grads").newGrad);
  assert.ok(facts("Scientist", "PhD in computer science required").phd);
  assert.ok(!facts("Scientist", "A master's or PhD is required").phd);
});

test("someone who needs a visa doesn't see jobs for citizens", () => {
  const job = { id: "1", source: "a", title: "Engineer", company: "Acme", place: "", text: "", time: 0, points: 50, facts: facts("Engineer", "U.S. citizenship is required.") };
  assert.equal(filterJobs([job], readFilters({ visa: "not-no" })).length, 0);
  assert.equal(filterJobs([job], readFilters({})).length, 1);
});

test("pay has one style", () => {
  for (const [said, shown] of [
    ["$205K \u2013 $300K \u2022 Offers Equity", "$205K to $300K, equity"], ["USD 148,000 to 240,000", "$148K to $240K"], ["$142,200 - $204,600 USD", "$142.2K to $204.6K"],
    ["$45 - $60 per hour", "$45 to $60 an hour"], ["\u20ac70,000 to \u20ac95,000", "\u20ac70K to \u20ac95K"], ["CA$130,000 - CA$160,000", "CA$130K to CA$160K"], ["Competitive", "Competitive"], ["", ""],
  ]) {
    assert.equal(payText(payIn(said), said), shown);
    assert.equal(payText(payIn(shown), shown), shown);
  }
});

test("a search word is a whole word, or the start of one while they type", () => {
  const job = (id, title, text = "") => ({ id, source: "a", title, company: "Acme", place: "", text, time: 0, points: 50, facts: facts(title, text) });
  const all = [job("1", "ML Intern"), job("2", "Engineer", "An international team with internal tools"), job("3", "Engineer", "Our internship program. React and C++")];
  const found = (words) => filterJobs(all, readFilters({ words })).map(({ id }) => id).join("");
  assert.equal(found("intern"), "13");
  assert.equal(found("Interns"), "3");
  assert.equal(found("reac"), "3");
  assert.equal(found("c++"), "3");
  assert.equal(found("engineer react"), "3");
  assert.equal(found("(["), "");
});
