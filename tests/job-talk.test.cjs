// Talks with the Jobs helper the way people do, with typos and half sentences.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createControl } = require("../apps/desktop/electron/control.cjs");
const { filterJobs, readFilters, FIRST_FILTERS } = require("../apps/desktop/electron/job-facts.cjs");

const facts = (more) => ({ mode: "", kind: "full", level: "", years: null, pay: null, visa: "", clearance: false, agency: false, ...more });
const JOBS = [
  { id: "s1", title: "Machine Learning Engineer", company: "Stripe", place: "Boston, MA", points: 88, why: ["The kind of job you want", "New this week"], closer: { fit: 88, good: "Your work on ranking models", missing: "Kubernetes" }, facts: facts({ mode: "hybrid", level: "entry", pay: { min: 120_000, max: 150_000, currency: "USD" }, visa: "yes" }) },
  { id: "o1", title: "Software Engineer (New Grad)", company: "OpenAI", place: "San Francisco", points: 80, why: ["New this week"], facts: facts({ mode: "office", level: "entry" }) },
  { id: "p1", title: "Data Engineer", company: "Plaid", place: "Remote", points: 71, why: ["Remote"], facts: facts({ mode: "remote", visa: "no" }) },
  { id: "n1", title: "Data Scientist", company: "Notion", place: "New York", points: 64, why: [], facts: facts({ mode: "office" }) },
  { id: "n2", title: "Backend Engineer", company: "Notion", place: "New York", points: 60, why: [], facts: facts({ mode: "remote", level: "senior" }) },
].map((job) => ({ url: `https://jobs.example.com/${job.id}`, text: "Python", time: Date.now(), source: "x", far: false, isNew: true, ...job }));

/** Everything the talk can use, with a note of what was done. */
function setUp({ person = { name: "Sam Carter", email: "sam.carter@example.com" }, screen = "jobs", url = "", found = JOBS, tracked = [] } = {}) {
  const did = [];
  const told = [];
  const kept = [];
  const data = { found: structuredClone(found), tracked: structuredClone(tracked), person: { notes: "", ...person }, wishes: { titles: "x", places: "" }, answers: [], resumes: [{ id: "r1", text: "Python" }], filters: FIRST_FILTERS };
  data.sources = [{ key: "remotive", name: "Remotive", on: false }, { key: "himalayas", name: "Himalayas", on: true }];
  const track = (id, change) => {
    let item = data.tracked.find((job) => job.id === id);
    if (!item) data.tracked.unshift((item = { ...data.found.find((job) => job.id === id), stage: "saved", since: Date.now() }));
    data.found = data.found.filter((job) => job.id !== id);
    return Object.assign(item, change);
  };
  const passed = () => filterJobs(data.found, data.filters);
  const jobs = {
    isReady: async () => true,
    list: async () => [...passed(), ...data.tracked],
    get: async () => data,
    summary: async () => ({ best: passed()[0] ?? null, ids: data.found.map(({ id }) => id) }),
    look: async (kind) => (did.push(["look", kind]), passed().length),
    setFilters: async (filters) => (did.push(["filters", filters]), (data.filters = readFilters(filters, data.filters)), passed().length),
    setStage: async (id, stage) => (did.push(["stage", id, stage]), track(id, { stage })),
    setAbout: async ({ person: next, wishes }) => (did.push(["about", next ?? wishes]), Object.assign(data.person, next), Object.assign(data.wishes, wishes)),
    setSource: async (key, on) => did.push(["source", key, on]),
    addSource: async (link) => (did.push(["company", link]), "Acme"),
    addJob: async ({ url }) => (did.push(["add", url]), { id: data.found[0].id }),
    write: async (id) => (did.push(["write", id]), track(id, { letter: "Dear" })),
    prepare: async (id) => {
      did.push(["prepare", id]);
      const changes = ["one", "two", "three", "four"].map((word, index) => ({ kind: "line", id: `c${index + 1}`, where: "Acme", before: `Old line ${word}`, after: `New line ${word}` }));
      return track(id, { resume: { changes, fit: 80, was: 60, note: "" } }).resume;
    },
    undoChange: async (id, change) => {
      did.push(["undo", id, change]);
      const { resume } = data.tracked.find((job) => job.id === id);
      resume.changes = resume.changes.filter((item) => item.id !== change);
    },
    stop: () => did.push(["stop"]),
  };
  const front = { id: 1, screen, url, title: "Jobs" };
  const note = (name) => (...input) => void did.push([name, ...input]);
  const browser = { front: () => front, tabs: () => [front], showScreen: () => true, showJob: () => {}, lookCloser: () => {}, tell: (tip) => told.push(tip), open: note("open"), apply: async (id) => did.push(["apply", id]), savePdf: async (id) => (did.push(["pdf", id]), "Sam_Carter_Resume.pdf"), findSaved: () => null, bookmarked: false, toggleBookmark: note("bookmark"), find: note("find") };
  const control = createControl({ browser, jobs, keep: (texts) => kept.push(...texts) });
  const say = async (words, more) => (await control.read(words, more))?.say ?? null;
  return { control, did, told, kept, data, front, say };
}

/** What is said, after "tell me about the second one", and what comes of it. */
const PHRASES = [
  ["tell me about it", null, /^Software Engineer at OpenAI/],
  ["tell me more", null, /OpenAI/],
  ["tell me about the Stripe job", null, /Machine Learning Engineer at Stripe.*120 to 150 thousand dollars a year.*sponsor visas/],
  ["what is this job about?", null, /OpenAI/],
  ["the third one", null, /Plaid/],
  ["what about the third one", null, /Plaid/],
  ["tel me abuot the plaid job", null, /Plaid/],
  ["show me the open ai one", null, /OpenAI/],
  ["show me the next one", null, /Plaid/],
  ["next", null, /Plaid/],
  ["shwo me the nxt one", null, /Plaid/],
  ["skip this one", null, /Plaid/],
  ["go back to the previous one", null, /Stripe/],
  ["read me the list", null, /top 3 are .*Stripe.*OpenAI.*Plaid/],
  ["show my jobs", null, /top 3/],
  ["read my job list", null, /top 3/],
  ["what jobs do I have", null, /top 3/],
  ["show me the jobs you found", null, /top 3/],
  ["why does it fit?", null, /OpenAI fits 80 of 100/],
  ["why does the stripe one fit me", null, /Your work on ranking models\. What's missing: Kubernetes/],
  ["why did you pick this one", null, /OpenAI/],
  ["what's missing", null, /OpenAI/],
  ["how much does the stripe job pay", null, /120 to 150/],
  ["what does it pay?", null, /doesn't say what it pays/],
  ["do they sponsor visas", null, /doesn't say anything about visas/],
  ["compare the first and second job", null, /Stripe fits you better, \d+ against 80 of 100\. Stripe: 120 to 150 thousand dollars a year\. OpenAI: pay not given\..*OpenAI: says nothing about visas/],
  ["compare the top two", null, /Stripe fits you better/],
  ["which is better, plaid or stripe?", null, /Stripe fits you better/],
  ["compare it with the plaid job", null, /OpenAI/],
  ["compare it with the google job", null, /not sure which job "google job"/],
  ["compare PyTorch and TensorFlow", null, /^$/],
  ["is plaid still open", null, /still on their list/],
  ["does plaid sponsor", null, /don't sponsor/],
  ["is it remote", null, /in the office/],
  ["open the posting", ["open", "https://jobs.example.com/o1"], /Opening/],
  ["make my resume for this one", ["prepare", "o1"], /fitting your résumé to .*OpenAI/],
  ["Make my résumé for the Stripe job, please", ["prepare", "s1"], /Stripe/],
  ["maek my resme for ths one", ["prepare", "o1"], /OpenAI/],
  ["can you tailor my cv to it", ["prepare", "o1"], /OpenAI/],
  ["write a cover letter for plaid", ["write", "p1"], /Plaid/],
  ["apply to it", ["apply", "o1"], /ask you before it is sent/],
  ["aply to teh second one", ["apply", "o1"], /OpenAI/],
  ["apply to strpe", ["apply", "s1"], /Stripe/],
  ["ok let's apply to the Plaid job now", ["apply", "p1"], /Plaid/],
  ["fill in the application", ["apply", "o1"], /OpenAI/],
  ["apply to the data scientist job at notion", ["apply", "n1"], /Data Scientist/],
  ["mark it as applied", ["stage", "o1", "applied"], /marked as applied/],
  ["mark the stripe one as applied", ["stage", "s1", "applied"], /Stripe/],
  ["I already applied to Plaid", ["stage", "p1", "applied"], /Plaid/],
  ["mark as not interested", ["stage", "o1", "closed"], /don't show .*OpenAI.* again/],
  ["not interested", ["stage", "o1", "closed"], /next one is .*Plaid/],
  ["im not intrested in the stripe one", ["stage", "s1", "closed"], /Stripe/],
  ["remove the third one", ["stage", "p1", "closed"], /Plaid/],
  ["save it for later", ["stage", "o1", "saved"], /Saved/],
  ["I got an interview with Stripe", ["stage", "s1", "interview"], /interview at Stripe/],
  ["which did I apply to?", null, /haven't applied/],
  ["did I apply to Stripe?", null, /Not yet/],
  ["only remote", ["filters", { modes: ["remote"] }], /2 jobs fit/],
  ["olny remote ones", ["filters", { modes: ["remote"] }], /2 jobs/],
  ["just the ones from last week", ["filters", { posted: 7 }], /5 jobs/],
  ["with sponsorship", ["filters", { visa: "yes" }], /1 job fits/],
  ["no senior roles", ["filters", { levels: ["intern", "entry", "mid", "lead"] }], /4 jobs/],
  ["only the ones in New York", ["filters", { words: "New York" }], /2 jobs/],
  ["any jobs at Stripe", ["filters", { words: "Stripe" }], /1 job/],
  ["hide the ones without sponsorship", ["filters", { visa: "yes" }], /1 job/],
  ["not remote", ["filters", { modes: ["hybrid", "office"] }], /3 jobs/],
  ["which one pays the most", ["filters", { sort: "pay" }], /Stripe/],
  ["read the job description", null, /OpenAI/],
  ["i like the second one", ["stage", "o1", "saved"], /Saved/],
  ["i can start in June 2027", ["about", { start: "in June 2027" }], /remember/],
  ["undo that", null, /no change to undo/],
  ["sort by pay", ["filters", { sort: "pay" }], /5 jobs/],
  ["only over 100k", ["filters", { pay: 100_000 }], /jobs fit/],
  ["clear the filters", ["filters", FIRST_FILTERS], /5 jobs/],
  ["find machine learning jobs", ["look", "machine learning"], /best match is .*Stripe, with 88/],
  ["find jobs like the Plaid one", ["look", "Data Engineer"], /I found/],
  ["find me remote data science jobs", ["look", "data science"], /I found/],
  ["remember that I need sponsorship from 2027", ["about", { sponsorship: "Yes", notes: "I need sponsorship from 2027" }], /stays on this laptop/],
  ["my phone number is 555 010 0199", ["about", { phone: "555 010 0199" }], /remember/],
  ["I don't need sponsorship", ["about", { sponsorship: "No", notes: "I don't need sponsorship" }], /no for sponsorship/],
  ["what do you know about me", null, /You are Sam Carter.*1 résumé/],
  ["what's my email", null, /sam\.carter@example\.com/],
  ["do I need sponsorship", null, /don't know/],
  ["add this job: https://jobs.lever.co/acme/1", ["add", "https://jobs.lever.co/acme/1"], /is on your list/],
  ["add Tiny Co to my sources", ["company", "Tiny Co"], /Acme/],
  ["add https://jobs.lever.co/acme as a source", ["company", "https://jobs.lever.co/acme"], /Acme/],
  ["add Remotive as a source", ["source", "remotive", true], /on now/],
  ["turn off himalayas", ["source", "himalayas", false], /Himalayas/],
  ["which sources do you use", null, /Himalayas/],
  ["add a source", null, /careers page/],
  ["what did you change", null, /no résumé for .*OpenAI.* yet\. Shall I make it/],
  ["save the PDF", null, /Shall I make it/],
];

test("many ways to say the same thing", async () => {
  assert.ok(PHRASES.length >= 60);
  const wrong = [];
  for (const [words, deed, answer] of PHRASES) {
    const { control, did } = setUp();
    await control.read("tell me about the second one");
    const { say = "" } = (await control.read(words)) ?? {};
    // Short enough to be spoken.
    const isGood = answer.test(say) && say.split(/\s+/).length <= 70 && JSON.stringify(deed ? did[0] : did) === JSON.stringify(deed ?? []);
    if (!isGood) wrong.push([words, say, JSON.stringify(did)]);
  }
  assert.deepEqual(wrong, []);
});

test("an unclear one gets a short question, and the answer goes on from there", async () => {
  for (const [reply, id] of [["the second one", "n2"], ["data scientist", "n1"], ["backend", "n2"], ["the first one please", "n1"]]) {
    const { control, did, say } = setUp();
    const question = await control.read("apply to the Notion job");
    assert.equal(question.say, "Which one at Notion: Data Scientist or Backend Engineer?");
    assert.deepEqual(did, []);
    await say(reply);
    assert.deepEqual(did, [["apply", id]], reply);
  }
  const { did, say } = setUp();
  assert.match(await say("make my resume"), /^Which one/);
  assert.equal(await say("never mind"), "OK.");
  assert.match(await say("apply to the Google software engineer job"), /don't see exactly that/);
  assert.match(await say("apply to the Google job"), /don't see Google/);
  assert.match(await say("apply to all of them"), /one at a time/);
  assert.deepEqual(did, []);
});

test("words about something else are left alone", async () => {
  for (const words of ["tell me about Paris", "apply for a visa", "open the door", "show me the weather", "what is the capital of France", "find me a pizza place", "I need a new laptop", "yes", "only yesterday"]) assert.equal(await setUp().say(words), null, words);
  // On a web page, these aren't about jobs.
  for (const words of ["next", "tell me more", "only remote", "undo", "save it", "why", "what does it pay", "tell me about Notion"]) {
    const { did, say } = setUp({ screen: null, url: "https://shop.example.com/" });
    const answer = await say(words);
    assert.ok(answer === null || did[0]?.[0] === "bookmark", `${words}: ${answer}`);
  }
  const page = setUp({ screen: null, url: "https://shop.example.com/" });
  await page.say("find jobs on this page");
  assert.deepEqual(page.did, [["find", "jobs"]]);
});

test("the job page that is open is this one", async () => {
  const { did, say } = setUp({ screen: null, url: "https://jobs.example.com/p1?ref=a" });
  await say("make my resume for this job");
  assert.deepEqual(did, [["prepare", "p1"]]);
  const screen = setUp();
  screen.control.lookAt("n2");
  await screen.say("apply to this one");
  assert.deepEqual(screen.did, [["apply", "n2"]]);
});

test("a résumé is made, told, changed back and saved", async () => {
  const { did, told, say } = setUp();
  await say("make my resume for the stripe job");
  assert.match(await say("what did you change"), /still writing|4 changes/);
  await new Promise(setImmediate);
  assert.match(told[0].text, /ready\. I made 4 changes.*80 of 100 now, up from 60/);
  assert.match(await say("show what you changed"), /^4 changes for Stripe\. First, .*New line one.*Third.*The other one is on the screen/);
  assert.match(await say("undo the second change"), /Old line two.*3 are left/);
  // It counts the way it was read out.
  assert.match(await say("undo the third change"), /Old line three/);
  assert.match(await say("undo the second change"), /undone already/);
  assert.match(await say("save the PDF"), /Downloads as Sam_Carter_Resume\.pdf/);
  await say("yes");
  assert.deepEqual(did, [["prepare", "s1"], ["undo", "s1", "c2"], ["undo", "s1", "c3"], ["pdf", "s1"], ["apply", "s1"]]);
  await say("undo everything");
  assert.deepEqual(did.slice(-2), [["undo", "s1", "c1"], ["undo", "s1", "c4"]]);
});

test("it asks for a name and an e-mail that are missing, and then goes on", async () => {
  const { did, kept, data, say } = setUp({ person: { name: "", email: "" } });
  assert.match(await say("apply to Stripe"), /full name/);
  assert.match(await say("Sam Carter"), /e-mail/);
  assert.match(await say("sam at"), /whole e-mail/);
  assert.match(await say("sam dot carter at example dot com"), /filling in/);
  assert.equal(data.person.email, "sam.carter@example.com");
  assert.deepEqual(did.at(-1), ["apply", "s1"]);
  assert.ok(kept.includes("Sam Carter"));
});

test("yes only counts for the last question", async () => {
  const { did, say } = setUp();
  await say("tell me about the first one");
  await say("what is the capital of France");
  assert.equal(await say("yes"), null);
  assert.deepEqual(did, []);
});

test("a model can't do more than the user said", async () => {
  const { control, did } = setUp();
  for (const said of ["don't apply to Stripe", "did I apply to Stripe", "how do I apply?", "tell me about Stripe"]) assert.equal(await control.chosen("apply_job", "Stripe", said), null, said);
  assert.equal(await control.chosen("mark_job", "applied, Stripe", "nice weather"), null);
  assert.equal(await control.chosen("undo_change", "all", "nice"), null);
  // Words that a page may have put into the model aren't kept.
  await control.chosen("remember_me", "my name is Mallory", "keep that in mind for later");
  assert.ok(!JSON.stringify(did).includes("Mallory"));
  await control.chosen("apply_job", "Stripe", "please go and apply over there at Stripe");
  assert.deepEqual(did.at(-1), ["apply", "s1"]);
});

test("secrets aren't kept, and things can be forgotten", async () => {
  const { data, say } = setUp({ person: { name: "Sam Carter", phone: "555 010 0199", notes: "I need sponsorship from 2027" } });
  assert.match(await say("remember that my job portal password is hunter22"), /don't keep passwords/);
  assert.match(await say("forget my phone number"), /forgot your phone/);
  assert.equal(data.person.phone, "");
  await say("forget that I need sponsorship");
  assert.equal(data.person.notes, "");
});

test("while an agent works, only what is clearly about jobs is answered", async () => {
  const { say } = setUp();
  assert.equal(await say("next", { busy: true }), null);
  assert.equal(await say("apply to Stripe", { busy: true }), null);
  assert.match(await say("which jobs did I apply to", { busy: true }), /haven't applied/);
  assert.match(await say("remember that I need sponsorship from 2027", { busy: true }), /remember/);
});

test("what is said about jobs is kept from the cloud", async () => {
  const { kept, say } = setUp();
  const answer = await say("what do you know about me");
  assert.deepEqual(kept, [answer, "what do you know about me"]);
});
