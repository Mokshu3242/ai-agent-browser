// Fills in whole applications on the practice pages, with a person and a model that follow a script.
// Needs a real page: electron tests/apply-page.test.cjs
const assert = require("node:assert/strict");
const path = require("node:path");
const { createPage } = require("../apps/desktop/electron/actions.cjs");
const { remember } = require("../apps/desktop/electron/answers.cjs");
const { fillApplication } = require("../apps/desktop/electron/apply.cjs");
const { createForm } = require("../apps/desktop/electron/form.cjs");
const { createPolicy } = require("../apps/desktop/electron/policy.cjs");
const { runTests, test } = require("./page-tests.cjs");

const FILE = { path: path.join(__dirname, "site", "resume.pdf"), name: "resume.pdf" };
const ABOUT = {
  name: "Sam Carter",
  email: "sam@example.com",
  phone: "555-010-4477",
  country: "United States",
  authorized: "Yes",
  sponsorship: "No",
  company: "Northwind",
  title: "ML Intern",
};
const RESUME = "Sam Carter\nsam@example.com\nML Intern, Northwind, 06/2025 to 08/2026\nTrained speech models with PyTorch.";
const ASKS_FOR_FILE = /^Put .+ in the form/;
const SENDS = /^Send your application/;

/**
 * Runs one application.
 * @param {(question: string, how: object, page: object) => string | Promise<string>} answer What the person says.
 */
async function apply(open, url, { answer = () => assert.fail("Nobody should be asked"), confirm = () => true, chat = null, about = ABOUT, saved = [], file = FILE, stop = new AbortController(), letter = "", onEvent = () => {} } = {}) {
  const contents = await open(url);
  const page = createPage(contents, { signal: stop.signal });
  const js = (code) => contents.executeJavaScript(code);
  const asked = [];
  const cards = [];
  const steps = [];
  let kept = saved;
  const address = contents.getURL();
  const run = fillApplication({
    form: createForm(contents, { signal: stop.signal }),
    page,
    policy: createPolicy({ goal: `Fill in the application: ${address}`, startUrl: address, onlyNamedSites: false, askEveryTime: false, rules: {}, agentsOff: [] }),
    job: { id: "1", url: address, title: "Junior ML Engineer", company: "Acme", text: "Train models.", letter },
    person: { about, saved, resume: RESUME },
    file,
    askPerson: async (question, how) => {
      asked.push(question);
      return answer(question, how, { js, stop });
    },
    confirm: async (card) => {
      cards.push(card);
      return confirm(card, { js, stop });
    },
    chat,
    remember: async (item) => (kept = remember(kept, { ...item, company: "Acme" })),
    onEvent: (event) => {
      steps.push(event);
      onEvent(event, { js, stop });
    },
    signal: stop.signal,
  });
  const done = await run.catch((error) => ({ error }));
  if (done.error && !stop.signal.aborted) throw done.error;
  const sent = JSON.parse((await js("sessionStorage.sent ?? '[]'")));
  return { done, asked, cards, steps, sent, kept, js, contents, sends: cards.filter(({ title }) => SENDS.test(title)) };
}
/** A person who answers by a list of [words of the question, answer], and is asked nothing else. */
const says = (...known) => (question) => known.find(([words]) => question.includes(words))?.[1] ?? assert.fail(`Asked for something else: ${question}`);
const SORTING = ["favorite sorting", "Merge sort"];

test("a form in parts: known answers go in, unknown ones are asked once, and it sends after a yes", async ({ open }) => {
  const { done, asked, sent, sends, kept } = await apply(open, "/apply-steps.html", { answer: says(SORTING, ["security clearance", "No"], ["I certify", "Yes, tick it"]) });
  assert.equal(done.sent, true, done.answer);
  assert.equal(asked.length, 3);
  assert.equal(sends.length, 1);
  assert.deepEqual(sent, [{ first: "Sam", last: "Carter", email: "sam@example.com", phone: "555-010-4477", resume: sent[0].resume, visa: "No", clearance: "No", sorting: "Merge sort", gender: "", else: "", terms: "on" }]);
  assert.match(sent[0].resume, /^resume\.pdf:[1-9]/);
  assert.ok(sends[0].fields.some(({ value }) => value === "Merge sort"));
  assert.deepEqual(kept.map(({ answer }) => answer), ["Merge sort", "No"], "a promise isn't kept");
});

test("a no leaves everything filled in and sends nothing", async ({ open }) => {
  const { done, sent, js } = await apply(open, "/apply-steps.html?case=plain", { answer: says(SORTING), confirm: ({ title }) => !SENDS.test(title) });
  assert.equal(done.sent, false);
  assert.deepEqual(sent, []);
  assert.equal(await js("document.querySelector('[name=sorting]').value"), "Merge sort");
  assert.equal(await js("document.querySelector('[name=resume]').files[0].name"), "resume.pdf");
});

test("a no to the file keeps the file out", async ({ open }) => {
  const { cards, js } = await apply(open, "/apply-steps.html?case=plain", { answer: says(SORTING, ["Resume/CV", "No"]), confirm: () => false });
  assert.ok(cards.some(({ title }) => ASKS_FOR_FILE.test(title)));
  assert.match(cards.at(-1).why, /Resume/, "it says what is missing");
  assert.equal(await js("document.querySelector('[name=resume]').files.length"), 0);
});

test("what the person leaves out stays empty, and the card says so", async ({ open }) => {
  const { cards, sent, done, kept } = await apply(open, "/apply-steps.html?case=plain", { answer: () => "skip", confirm: ({ title }) => !SENDS.test(title) });
  assert.match(cards.at(-1).why, /favorite sorting/);
  assert.match(done.answer, /favorite sorting/);
  assert.deepEqual([sent, kept], [[], []]);
});

test("it stops if nobody answers", async ({ open }) => {
  const { sent, sends, done } = await apply(open, "/apply-steps.html?case=plain", { answer: () => "" });
  assert.equal(done.isPartial, true);
  assert.deepEqual([sent, sends], [[], []]);
});

test("a made-up answer of the model never goes in by itself", async ({ open }) => {
  const chat = async () => JSON.stringify({ answers: [{ n: 1, answer: "Quick sort", proof: "Wrote quick sort at Northwind" }] });
  const { js } = await apply(open, "/apply-steps.html?case=plain", { chat, answer: () => "", confirm: ({ title }) => !SENDS.test(title) });
  assert.equal(await js("document.querySelector('[name=sorting]').value"), "");
});

test("stop works while it fills in, and while it asks", async ({ open }) => {
  const early = new AbortController();
  const first = await apply(open, "/apply-steps.html?case=plain", { stop: early, onEvent: ({ title }) => /^Email/.test(title ?? "") && early.abort() });
  assert.ok(first.done.error);
  assert.equal(await first.js("document.querySelector('[name=email]').value"), "");
  assert.equal(await first.js("document.querySelector('[name=first]').value"), "Sam");
  const late = new AbortController();
  const second = await apply(open, "/apply-steps.html?case=plain", { stop: late, answer: () => (late.abort(), "Merge sort") });
  assert.ok(second.done.error);
  assert.equal(await second.js("document.querySelector('[name=sorting]').value"), "");
  assert.deepEqual([first.sent, second.sent], [[], []]);
});

test("stop at the last question doesn't send, even with a yes", async ({ open }) => {
  const stop = new AbortController();
  const { sent, done } = await apply(open, "/apply-steps.html?case=plain", { stop, answer: says(SORTING), confirm: ({ title }) => (SENDS.test(title) && stop.abort(), true) });
  assert.ok(done.error);
  assert.deepEqual(sent, []);
});

test("a button that wakes up late is found", async ({ open }) => {
  const { done, sent } = await apply(open, "/apply-steps.html?case=disabled", { answer: says(SORTING) });
  assert.equal(done.sent, true, done.answer);
  assert.equal(sent.length, 1);
});

test("an earlier application is noticed", async ({ open }) => {
  const { done, sent, steps } = await apply(open, "/apply-steps.html?case=applied");
  assert.match(done.answer ?? "", /already applied/i);
  assert.ok(!steps.some(({ title }) => /^Press/.test(title ?? "")));
  assert.deepEqual(sent, []);
});

for (const name of ["login", "account"]) {
  test(`${name}: signing in is left to the person, then it goes on`, async ({ open }) => {
    const { done, asked, sent } = await apply(open, `/apply-steps.html?case=${name}`, {
      answer: async (question, how, { js }) => {
        if (!how.yourTurn) return says(SORTING)(question);
        assert.equal(await js("[...document.querySelectorAll('input')].map((field) => field.value).join('')"), "", "it typed nothing");
        await js("document.querySelector('#in').click()");
        return "I did it, go on";
      },
    });
    assert.match(asked[0], /sign in/);
    assert.equal(asked.length, 2);
    assert.equal(done.sent, true, done.answer);
    assert.equal(sent.length, 1);
  });
}

test("a puzzle after the button is left to the person", async ({ open }) => {
  const { done, asked, sent } = await apply(open, "/apply-steps.html?case=puzzle", { answer: async (_question, _how, { js }) => (await js("solve()"), "I did it, go on") });
  assert.equal(asked.length, 1);
  assert.match(asked[0], /puzzle/);
  assert.equal(done.sent, true, done.answer);
  assert.equal(sent.length, 1);
});

test("a robot check in the form is asked for before it sends", async ({ open }) => {
  const { done, asked, sent, sends } = await apply(open, "/apply-steps.html?case=robot", { answer: async (_question, _how, { js }) => (await js("solve()"), "I did it, go on") });
  assert.equal(asked.length, 1);
  assert.equal(sends.length, 1);
  assert.equal(done.sent, true, done.answer);
  assert.equal(sent.length, 1);
});

test("a closed job ends it", async ({ open }) => {
  const { done } = await apply(open, "/apply-steps.html?case=closed");
  assert.equal(done.isClosed, true);
  assert.match(done.answer, /no longer accepting/);
});

test("an Apply button opens the form first", async ({ open }) => {
  const { done, sent } = await apply(open, "/apply-steps.html?case=button", { answer: says(SORTING) });
  assert.equal(done.sent, true, done.answer);
  assert.equal(sent.length, 1);
});

test("a Continue that turns out to send is reported as sent", async ({ open }) => {
  const { done, sent, cards } = await apply(open, "/apply-steps.html?case=onward");
  assert.match(cards.at(-1).why, /already sends/);
  assert.equal(done.sent, true, done.answer);
  assert.equal(sent.length, 1);
});

test("a thank-you that was there before proves nothing", async ({ open }) => {
  const { done } = await apply(open, "/apply-steps.html?case=polite");
  assert.equal(done.sent, false);
  assert.match(done.answer, /could not save/);
});

test("the page says at the end that there is an application already", async ({ open }) => {
  const { done } = await apply(open, "/apply-steps.html?case=twice");
  assert.deepEqual([done.sent, done.isApplied], [false, true]);
});

test("a form in a frame works the same", async ({ open }) => {
  const { done, sent } = await apply(open, "/apply-steps.html?case=frame", { answer: says(SORTING) });
  assert.equal(done.sent, true, done.answer);
  assert.equal(sent.length, 1);
});

for (const name of ["trap", "review", "onward"]) {
  test(`${name}: a button that sends is never pressed without a yes`, async ({ open }) => {
    const { sent } = await apply(open, `/apply-steps.html?case=${name}`, { answer: () => "", confirm: ({ title }) => ASKS_FOR_FILE.test(title) });
    assert.deepEqual(sent, []);
  });
}

for (const name of ["kept", "lost"]) {
  test(`${name}: what the server didn't like is asked again, and nothing goes out without a new yes`, async ({ open }) => {
    let codes = 0;
    const { done, asked, sent, sends, js } = await apply(open, `/apply-errors.html?case=${name}`, {
      answer: (question) => {
        assert.match(question, /referral code/);
        codes++;
        return codes === 1 ? "42" : "SAM-42";
      },
    });
    assert.equal(asked.length, 2);
    assert.match(asked[1], /ABC-12/);
    assert.equal(sends.length, 2);
    assert.equal(done.sent, true, done.answer);
    assert.deepEqual(sent, [{ name: "Sam Carter", email: "sam@example.com", phone: "555-010-4477", resume: "resume.pdf", code: "SAM-42" }]);
    assert.equal(await js("sessionStorage.tries"), "1");
  });
}

test("five parts with lists, dates and a file that goes away", async ({ open }) => {
  const { done, asked, sent, sends } = await apply(open, "/apply-workday.html", {
    answer: says(["How Did You Hear", "Job Board"], ["Device Type", "Mobile"], ["worked for Acme before", "No"], ["From Month", "6"], ["From Year", "2025"], ["To Month", "8"], ["To Year", "2026"], ["Which team", "Speech"], ["I accept the terms", "Yes, tick it"]),
  });
  assert.equal(done.sent, true, `${done.answer}\n${asked.join("\n")}`);
  assert.equal(asked.length, 9);
  assert.equal(sends.length, 1);
  assert.equal(sent.length, 1);
  const [data] = sent;
  assert.deepEqual(
    [data.source, data.country, data.firstName, data.lastName, data.email, data.phoneType, data.phone, data.before],
    ["Job Board", "United States of America", "Sam", "Carter", "sam@example.com", "Mobile", "555-010-4477", "No"],
  );
  assert.deepEqual([data["title-1"], data["company-1"], data["from-1-month"], data["from-1-year"], data["to-1-month"], data["to-1-year"], data.blocks, data.resume], ["ML Intern", "Northwind", "06", "2025", "08", "2026", 1, "resume.pdf"]);
  assert.deepEqual([data.allowed, data.sponsor, data.shift, data.gender, data.veteran, data.terms], ["Yes", "No", "Speech", "", "", "yes"]);
});

runTests();
