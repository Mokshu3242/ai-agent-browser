// Checks who may apply and what else a posting asks for, and what is hidden for someone
// who needs a visa. The lines are written the way companies write them.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { detailsIn, factsIn, isClosed, postingFrom } = require("../apps/desktop/electron/job-details.cjs");
const { factsOf, filterJobs, readFilters } = require("../apps/desktop/electron/job-facts.cjs");
const { createJobs } = require("../apps/desktop/electron/jobs.cjs");
const { situationOf } = require("../apps/desktop/electron/situation.cjs");

const facts = (text, title = "Engineer") => factsOf({ title, company: "Acme", place: "Boston", remote: false, text });

test("US citizenship, and when a green card is enough", () => {
  for (const line of ["U.S. citizenship is required.", "Must be a U.S. Citizen", "Due to government contracts, only US citizens are eligible.", "Requirements:\n- US Citizenship required", "Ability to obtain a security clearance, which requires United States citizenship"]) assert.ok(facts(line).citizenOnly && facts(line).citizens, line);
  for (const line of ["Must be a US citizen or permanent resident.", "Applicants must be U.S. persons under ITAR, such as US citizens or green card holders."]) assert.deepEqual([facts(line).citizenOnly, facts(line).citizens], [false, true], line);
  for (const line of ["We hire without regard to citizenship.", "US citizenship is not required.", "US citizenship preferred", "Equal opportunity regardless of race, US citizenship status, or age.", "Must be authorized to work in the US."]) assert.ok(!facts(line).citizenOnly && !facts(line).citizens, line);
});

test("OPT, CPT and E-Verify", () => {
  const lines = [["Candidates on OPT or CPT are welcome.", "yes"], ["We consider F-1 students with OPT.", "yes"], ["We are unable to hire OPT or CPT candidates.", "no"], ["No C2C, H1B or OPT", "no"], ["Are you on OPT?", ""], ["You can opt out of messages.", ""]];
  for (const [line, value] of lines) assert.equal(facts(line).opt, value, line);
  assert.ok(facts("Acme participates in E-Verify.").verify);
  assert.ok(!facts("Acme does not use E-Verify.").verify);
});

test("the lowest degree that is enough", () => {
  const lines = [
    ["Bachelor's or Master's degree in Computer Science", "bachelor"], ["BS/MS in Computer Science", "bachelor"], ["B.S. degree in a related field", "bachelor"], ["Master's degree required", "master"], ["PhD in machine learning required", "phd"],
    ["Bachelor's degree required\nPreferred qualifications\n- PhD in statistics", "bachelor"], ["Master's degree preferred", ""], ["No degree required", "none"], ["Answers in under 200 ms in production", ""], ["Knows MS Office and Scrum Master work", ""], ["You must know MS SQL", ""], ["Our team of PhDs has fun", ""],
    ["Currently pursuing a Bachelor\u2019s, Master\u2019s or PhD", "bachelor"], ["M.S. or Ph.D. in Computer Science", "master"],
  ];
  for (const [line, degree] of lines) assert.equal(facts(line).degree, degree, line);
});

test("travel, help to move, languages and dates", () => {
  const travel = [["Travel up to 25% of the time", 25], ["Willing to travel (10-30%)", 30], ["Up to 50% travel", 50], ["No travel required", 0], ["Travel insurance and 100% paid health care", null], ["Grow sales 40%", null]];
  for (const [line, share] of travel) assert.equal(factsIn(line).travel, share, line);
  const moving = [["Relocation assistance is available.", "yes"], ["We offer help with relocating to Boston.", "yes"], ["We do not offer relocation assistance.", "no"], ["Must relocate to Boston.", ""]];
  for (const [line, value] of moving) assert.equal(factsIn(line).moving, value, line);
  const tongues = [["Fluent in German and English", "German"], ["Native-level Japanese is required", "Japanese"], ["Spanish is a plus, proficiency preferred", ""], ["Proficient in Python", ""], ["Fluent in English or French", ""]];
  for (const [line, value] of tongues) assert.equal(factsIn(line).language, value, line);
  assert.equal(detailsIn("Applications close on March 15, 2027.").deadline.value, "March 15, 2027");
  assert.equal(detailsIn("The program will start in June 2027 in Boston.").start.value, "June 2027");
  assert.equal(detailsIn("U.S. citizenship is required. We sell boats.").citizen, "US citizenship is required.");
});

test("the filters go by it", () => {
  const job = (id, text) => ({ id, source: "a", title: "Engineer", company: "Acme", place: "", text, time: 0, points: 50, facts: facts(text) });
  const jobs = [job("citizen", "US citizenship is required. Bachelor's degree required"), job("person", "Must be a US citizen or permanent resident."), job("sponsor", "We sponsor visas. Master's degree required. Acme uses E-Verify."), job("no", "We can't offer visa sponsorship."), job("open", "Write code.")];
  const left = (filters, more) => filterJobs(jobs, readFilters(filters), more).map(({ id }) => id).join();
  assert.equal(left({}), "citizen,person,sponsor,no,open");
  assert.equal(left({ citizen: "not-only" }), "person,sponsor,no,open");
  assert.equal(left({ citizen: "not-need" }), "sponsor,no,open");
  assert.equal(left({ citizen: "only" }), "citizen,person");
  assert.equal(left({ degree: "bachelor" }), "citizen,person,no,open");
  assert.equal(left({ onlyVerify: true }), "sponsor");
  assert.equal(left({}, { needsVisa: true }), "sponsor,open");
  assert.equal(left({ forMe: false }, { needsVisa: true }), "citizen,person,sponsor,no,open");
  assert.equal(left({ citizen: "only" }, { needsVisa: true }), "citizen,person");
});

test("who needs a visa is what they said, and schools abroad are only a question", () => {
  const library = { entries: [{ section: "Education", name: "Example College", at: "Pune, India", dates: "2018 - 2022" }, { section: "Education", name: "Example State University", at: "Boston, MA", dates: "2025 - 2027" }] };
  const wishes = { places: "United States" };
  const guess = situationOf({ wishes, library });
  assert.deepEqual([guess.visa, guess.country], ["ask", "the United States"]);
  assert.match(guess.why, /school in India .* the United States/);
  assert.equal(situationOf({ wishes: { ...wishes, status: "international" }, library }).visa, "needs");
  assert.equal(situationOf({ wishes: { ...wishes, status: "international" }, person: { visa: "Green card" }, library }).visa, "free");
  assert.equal(situationOf({ wishes, person: { visa: "F-1 OPT" }, library }).visa, "needs");
  assert.equal(situationOf({ wishes, person: { sponsorship: "No" }, library }).visa, "free");
  assert.equal(situationOf({ person: { city: "Boston", state: "Massachusetts" } }).country, "the United States");
  assert.equal(situationOf({ wishes, library: { entries: library.entries.slice(1) } }).why, "");
});

test("a posting is found in the text of its page, and a closed one is known", () => {
  const body = `About the role\n${"You will build tools with Python. ".repeat(30)}`;
  assert.ok(postingFrom(`Menu\nJobs\nData Engineer\n${body}\nSimilar jobs\nChef`, "Data Engineer (Remote)").endsWith("Python."));
  assert.ok(postingFrom(`Menu\nData Engineer\n${body}`, "Data Engineer 1"));
  assert.ok(postingFrom(`Menu\nEngineer, Data Platform\n${body}`, "Data Platform Engineer - New Grad"));
  assert.equal(postingFrom(`Menu\nOur offices\n${"We like to meet in person. ".repeat(40)}`, "Data Engineer"), null);
  assert.equal(postingFrom("Menu\nSign in to go on", "Data Engineer"), null);
  assert.ok(isClosed("Sorry, this position has been filled."));
  assert.ok(!isClosed("You will know when a job was closed by the team."));
});

test("postings that a list only names are opened and read, and closed ones go away", async () => {
  const listing = (id) => ({ id: `l${id}`, title: `Web Developer ${id}`, company_name: `Acme ${id}`, url: `https://jobs.example.com/${id}`, locations: ["Boston, MA"], active: true, is_visible: true, date_posted: Date.parse("2026-12-30T00:00:00Z") / 1000 });
  const listings = Array.from({ length: 30 }, (_item, index) => listing(index + 1));
  const opened = [];
  const page = async (url) => {
    const id = Number(new URL(url).pathname.slice(1));
    if (id === 5) return new Response("", { status: 404 });
    if (id % 2 === 0) return new Response("<html><script>draw()</script></html>");
    return new Response(`<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", title: "Web Developer", description: "US citizenship is required. React." })}</script>`);
  };
  const jobs = createJobs({
    file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "details-")), "jobs.json"), lock: async (text) => text, unlock: async (text) => text, chat: async () => "{}", now: () => Date.parse("2026-12-31T12:00:00Z"),
    fetch: async (url) => (String(url).includes("Simplify") && String(url).includes("New-Grad") ? Response.json(listings) : new Response("", { status: 500 })),
    openPage: page, resolve: async () => ["93.184.216.34"],
    readPage: async (url) => {
      opened.push(url);
      return url.endsWith("/8") ? "This job is no longer available" : `Web Developer ${url.split("/").at(-1)}\nAbout the role\n${"You will use React and TypeScript. ".repeat(20)}\nWe sponsor visas.`;
    },
  });
  for (const { key, isCompany } of (await jobs.get()).sources) await (isCompany ? jobs.removeCompany(key) : jobs.setSource(key, key === "simplify-grads"));
  await jobs.setAbout({ wishes: { titles: "Web developer", places: "Boston" } });
  await jobs.look();
  for (let i = 0; i < 100 && (await jobs.get()).reading; i++) await new Promise((resolve) => setTimeout(resolve, 20));
  const { found, all } = await jobs.get();
  assert.equal(opened.length, 15);
  assert.equal(all, 28);
  assert.deepEqual(found.filter(({ facts: said }) => said.citizenOnly).length, 14);
  assert.deepEqual(found.filter(({ facts: said }) => said.visa === "yes").length, 14);
  const [one] = found.filter(({ facts: said }) => said.citizenOnly);
  assert.equal((await jobs.get(one.id)).found.find(({ id }) => id === one.id).details.citizen, "US citizenship is required.");
  await jobs.setAbout({ wishes: { status: "international" } });
  const mine = await jobs.get();
  assert.deepEqual([mine.found.length, mine.situation.visa, mine.situation.hidden], [14, "needs", 14]);
});
