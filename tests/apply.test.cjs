// Fills in applications on a stand-in form, with a person and a model that follow a script.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { remember } = require("../apps/desktop/electron/answers.cjs");
const { fillApplication } = require("../apps/desktop/electron/apply.cjs");
const { findQuestions, lastTime, readWords, shapeFor } = require("../apps/desktop/electron/apply-words.cjs");
const { createPolicy } = require("../apps/desktop/electron/policy.cjs");

const JOB = "https://jobs.example.com/1";
const ABOUT = { name: "Sam Carter", email: "sam@example.com", phone: "555-010-4477", authorized: "Yes", sponsorship: "" };
const RESUME = "Sam Carter\nML Intern, Northwind, 2025 to 2026\nTrained speech models with PyTorch.\nBased in Boston.";
const FILE = { path: "/tmp/resume.pdf", name: "Sam_Carter_Resume.pdf" };

const field = (label, more = {}) => ({ kind: "text", label, required: true, ...more });
const NAME = field("Full name");
const MAIL = field("Email", { kind: "email" });
const PHONE = field("Phone", { kind: "tel" });
const CV = field("Resume/CV", { kind: "file" });
const YES_NO = ["Yes", "No"];
const SENDS = /^Send your application/;

/** A form that only lives in memory. `parts` are lists of questions. */
function fakeForm(parts, { onSend = () => ({ sent: "Thank you for applying" }), state = {}, opens = [] } = {}) {
  let at = 0;
  let over = {};
  const actions = [];
  const all = parts.map((list) => list.map((item, index) => ({ hint: "", options: [], value: "", secret: false, problem: "", most: 0, key: `${item.kind}|${item.label}|${index}`, ...item })));
  const now = () => (over.sent || over.isGone ? [] : all[at]);
  const get = (key) => now().find((item) => item.key === key) ?? assert.fail(`No question ${key}`);
  const set = (key, value) => {
    get(key).value = value;
    get(key).problem = "";
    actions.push([get(key).label, value]);
    return value;
  };
  const isLast = () => at === all.length - 1;
  return {
    actions,
    find: (label) => all.flat().find((item) => item.label === label),
    values: () => Object.fromEntries(all.flat().map(({ label, value }) => [label, value])),
    presses: () => actions.filter(([label]) => label === "press").map(([, text]) => text),
    url: () => JOB,
    read: async () => structuredClone(now()),
    ways: async () => ({ apply: at === 0 ? opens : [], next: isLast() ? [] : [{ text: "Next" }], send: isLast() ? [{ text: "Submit" }] : [] }),
    state: async () => ({ sent: "", puzzle: false, login: false, robot: false, applied: "", closed: "", alerts: [], ...state, ...over }),
    async press(text) {
      actions.push(["press", text]);
      if (text === "Submit") over = onSend(all.flat()) ?? {};
      else if (!now().some((item) => item.required && !item.value)) at++;
      return true;
    },
    async pick(key, indexes) {
      const { kind, options } = get(key);
      set(key, kind === "check" ? (indexes.length > 0 ? "Yes" : "") : indexes.map((index) => options[index]).join(", "));
    },
    type: async (key, text) => set(key, text),
    look: async (key) => get(key).list ?? [],
    async choose(key, text, choose) {
      const { list = [] } = get(key);
      const index = choose(list, text);
      return { picked: index < 0 ? null : set(key, list[index]), names: list };
    },
    attach: async (key) => set(key, FILE.name),
  };
}

/** @param {(question: string, how: object) => string} input.answer What the person says. */
async function apply(parts, { answer = (question) => assert.fail(`Asked: ${question}`), confirm = () => true, chat = null, about = ABOUT, more = () => ({}), saved = [], file = FILE, rules = {}, words = [], letter = "", ...form } = {}) {
  const fake = fakeForm(parts, form);
  const asked = [];
  const cards = [];
  const events = [];
  let kept = saved;
  const done = await fillApplication({
    form: fake,
    page: { url: () => JOB, settle: async () => {}, open: async () => true },
    policy: createPolicy({ goal: JOB, startUrl: JOB, onlyNamedSites: false, askEveryTime: false, rules, agentsOff: [] }),
    job: { id: "1", url: JOB, title: "Junior ML Engineer", company: "Acme", text: "Train models.", letter },
    person: { about, saved, resume: RESUME },
    file,
    askPerson: async (question, how) => {
      asked.push({ question, ...how });
      return answer(question, how, asked.length);
    },
    confirm: async (card) => {
      cards.push(card);
      return confirm(card, words, fake);
    },
    chat,
    remember: async (item) => (kept = remember(kept, { ...item, company: "Acme" })),
    onEvent: (event) => events.push(event),
    signal: new AbortController().signal,
    takeWords: () => words.splice(0),
    ...more(fake),
  });
  return { done, asked, cards, events, kept, form: fake, values: fake.values(), sends: cards.filter(({ title }) => SENDS.test(title)) };
}
/** Gives these answers one after the other. */
const inTurn = (...answers) => (question) => (answers.length > 0 ? answers.shift() : assert.fail(`Asked too much: ${question}`));
const model = (...answers) => async ({ format }) => (format ? JSON.stringify({ answers: answers.map((item, index) => ({ n: index + 1, ...item })) }) : "It asks what you built.");

test("the résumé goes in first, then what is known, and it says where each answer is from", async () => {
  const { done, form, events, sends } = await apply([[NAME, MAIL, PHONE, CV]]);
  assert.equal(done.sent, true, done.answer);
  assert.deepEqual(form.actions[0], ["Resume/CV", FILE.name]);
  assert.ok(events.some(({ result }) => result === "Sam Carter (from About you)"));
  assert.ok(sends[0].fields.some(({ label, value }) => label === "Phone (from About you)" && value === "555-010-4477"));
  assert.deepEqual(form.presses(), ["Submit"]);
});

test("one question at a time, with its choices, and answers are only kept after a yes", async () => {
  const parts = () => [[NAME, MAIL, CV, field("Favorite color", { kind: "choice", options: ["Red", "Blue"] }), field("Shirt size", { required: false })]];
  const first = await apply(parts(), { answer: inTurn("blue", "Leave it empty") });
  assert.deepEqual(first.asked[0].choices, ["Red", "Blue"]);
  assert.match(first.asked[0].question, /Acme asks: Favorite color/);
  assert.ok(first.asked[1].choices.includes("Leave it empty"));
  assert.deepEqual(first.kept.map(({ answer }) => answer), ["blue"]);
  assert.match(first.sends[0].why, /not required: Shirt size/);
  const second = await apply(parts(), { answer: inTurn("blue", "M"), confirm: ({ title }) => !/^Remember/.test(title) });
  assert.deepEqual(second.kept, []);
  assert.equal(second.values["Shirt size"], "M");
});

test("the model only suggests, unless the words stand in the résumé", async () => {
  const chat = model({ answer: "Northwind", proof: "ML Intern, Northwind" }, { answer: "3", proof: "Trained speech models" }, { answer: "Rust", proof: "Wrote Rust at Northwind" });
  const { asked, values, sends } = await apply([[NAME, MAIL, CV, field("Where did you intern?"), field("Number of models trained"), field("Main language")]], { chat, answer: inTurn("yes", "Python") });
  assert.equal(values["Where did you intern?"], "Northwind");
  assert.match(asked[0].question, /I would say "3", because your résumé says "Trained speech models"/);
  assert.equal(values["Number of models trained"], "3");
  assert.doesNotMatch(asked[1].question, /Rust/);
  assert.ok(sends[0].fields.some(({ label }) => label === "Number of models trained (from your résumé)"));
});

test("a no to a suggestion asks for the right answer", async () => {
  const { values, asked } = await apply([[NAME, MAIL, CV, field("Number of models trained")]], { chat: model({ answer: "3", proof: "Trained speech models" }), answer: inTurn("no", "put 5") });
  assert.equal(asked.length, 2);
  assert.equal(values["Number of models trained"], "5");
});

test("legal, visa, pay, personal and promise questions never reach the model", async () => {
  const labels = ["Will you need visa sponsorship?", "Expected salary", "Are you a U.S. citizen?", "Ethnicity", "Disability status"];
  let calls = 0;
  const { asked, values } = await apply([[NAME, MAIL, CV, ...labels.map((label) => field(label)), field("I certify that this is true", { kind: "check" })]], {
    chat: async () => (calls++, "{}"),
    answer: (question) => (/certify/.test(question) ? "Yes, tick it" : "My own answer"),
  });
  assert.equal(calls, 0);
  assert.equal(asked.length, 6);
  assert.ok(asked.every(({ question }) => !/I would/.test(question)));
  assert.equal(values["I certify that this is true"], "Yes");
});

test("a visa answer that the page picked by itself is asked about", async () => {
  const { asked, values } = await apply([[NAME, MAIL, CV, field("Will you need visa sponsorship?", { kind: "choice", options: YES_NO, value: "No" })]], { answer: inTurn("Yes") });
  assert.match(asked[0].question, /the page has that now/);
  assert.equal(values["Will you need visa sponsorship?"], "Yes");
});

test("optional personal questions are left alone", async () => {
  const { done, values } = await apply([[NAME, MAIL, CV, field("Gender", { kind: "select", required: false, options: ["Woman", "Man"] })]]);
  assert.equal(values.Gender, "");
  assert.match(done.answer, /gender, race/);
});

test("they can talk: what does this mean, change something, skip, same as last time", async () => {
  const saved = remember([], { question: "What is your favorite color of all?", answer: "Green", company: "" });
  const { asked, values, form } = await apply([[NAME, MAIL, PHONE, CV, field("Will you need visa sponsorship?", { kind: "choice", options: YES_NO }), field("Favorite color"), field("Shirt size", { required: false })]], {
    saved,
    answer: inTurn("what does this mean?", "no wait, change my phone to 555-0199", "No", "same as last time", "skip that"),
  });
  assert.match(asked[1].question, /work visa for you.*Acme asks: Will you need/s);
  assert.match(asked[2].question, /OK, "Phone" is now "555-0199"/);
  assert.equal(values.Phone, "555-0199");
  assert.equal(values["Favorite color"], "Green");
  assert.equal(values["Shirt size"], "");
  assert.deepEqual(form.presses(), ["Submit"]);
});

test("stop ends it, and nothing is sent", async () => {
  const { done, form, values } = await apply([[NAME, MAIL, CV, field("Favorite color"), field("Shirt size")]], { answer: inTurn("stop") });
  assert.match(done.answer, /You stopped it/);
  assert.equal(done.sent, false);
  assert.equal(values["Shirt size"], "");
  assert.deepEqual(form.presses(), []);
});

test("skipping all optional ones still asks what is required", async () => {
  const { asked, values } = await apply([[NAME, MAIL, CV, field("Team", { required: false }), field("Nickname", { required: false }), field("Favorite color")]], { answer: inTurn("skip the rest", "Red") });
  assert.equal(asked.length, 2);
  assert.equal(values["Favorite color"], "Red");
});

test("an answer that isn't one of the choices is asked again", async () => {
  const { asked, values } = await apply([[NAME, MAIL, CV, field("Office", { kind: "list", list: ["Boston", "Austin"] })]], { answer: inTurn("Paris", "it's Austin") });
  assert.deepEqual(asked[0].choices, ["Boston", "Austin"]);
  assert.match(asked[1].question, /"Paris" isn't one of the choices/);
  assert.equal(values.Office, "Austin");
});

test("a change at the last card is made and shown again before it sends", async () => {
  let sends = 0;
  const { cards, values, done } = await apply([[NAME, MAIL, PHONE, CV]], {
    confirm({ title }, words) {
      if (!SENDS.test(title) || ++sends > 1) return true;
      words.push("no, change my phone to 555-0123");
      return false;
    },
  });
  assert.equal(done.sent, true, done.answer);
  assert.equal(values.Phone, "555-0123");
  assert.ok(cards.at(-1).fields.some(({ value }) => value === "555-0123"));
});

test("a page that changes while the card is open is shown again", async () => {
  let sends = 0;
  const { cards, done } = await apply([[NAME, MAIL, CV]], {
    confirm({ title }, _words, form) {
      if (SENDS.test(title) && ++sends === 1) form.find("Full name").value = "Someone Else";
      return true;
    },
  });
  assert.equal(done.sent, true);
  assert.equal(sends, 2);
  assert.match(cards.at(-1).why, /changed while you looked/);
  assert.ok(cards.at(-1).fields.some(({ label, value }) => value === "Someone Else" && /from the page/.test(label)));
});

test("a mistake after sending is asked again, with a new yes", async () => {
  let tries = 0;
  const { done, asked, sends, values } = await apply([[NAME, MAIL, CV, field("Referral code")]], {
    answer: inTurn("42", "SAM-42"),
    onSend(questions) {
      if (++tries > 1) return { sent: "Thank you for applying" };
      Object.assign(questions.at(-1), { problem: "Use a code such as ABC-12" });
      return { alerts: ["Use a code such as ABC-12"] };
    },
  });
  assert.equal(done.sent, true, done.answer);
  assert.match(asked[1].question, /ABC-12.*"42"/);
  assert.equal(values["Referral code"], "SAM-42");
  assert.equal(sends.length, 2);
});

test("it doesn't claim that it was sent if the page doesn't say so", async () => {
  const { done } = await apply([[NAME, MAIL, CV]], { onSend: () => ({ isGone: true }), answer: inTurn("I can't tell") });
  assert.equal(done.sent, false);
  assert.match(done.answer, /can't tell if it went through/);
  const failed = await apply([[NAME, MAIL, CV]], { onSend: () => ({ isGone: true, alerts: ["Server error"] }) });
  assert.equal(failed.done.sent, false);
  assert.match(failed.done.answer, /Server error/);
});

test("a no to sending sends nothing, and so does a rule that says never", async () => {
  const no = await apply([[NAME, MAIL, CV]], { confirm: ({ title }) => !SENDS.test(title) });
  assert.equal(no.done.sent, false);
  assert.equal(no.done.isPartial, false);
  const never = await apply([[NAME, MAIL, CV]], { rules: { "Interaction Agent/Send forms": "never" }, answer: () => "I did it, go on" });
  assert.equal(never.done.sent, false);
  assert.deepEqual([no.form.presses(), never.form.presses()], [[], []]);
});

test("nobody there: it stops at the first part, and never presses on", async () => {
  const { done, form, asked } = await apply([[NAME, MAIL, CV, field("Favorite color"), field("Shirt size")], [field("Team")]], { answer: () => "" });
  assert.equal(asked.length, 1);
  assert.match(done.answer, /you were away/);
  assert.deepEqual(form.presses(), []);
});

test("questions with the same name in two parts are both filled in", async () => {
  const { done, values, sends } = await apply([[NAME, MAIL, CV, field("Notes on you")], [field("Notes on you", { label: "Notes on you" })]], { answer: inTurn("One", "Two"), confirm: ({ title }) => !/^Remember/.test(title) });
  assert.equal(done.sent, true, done.answer);
  assert.equal(values["Notes on you"], "Two");
  assert.deepEqual(sends[0].fields.filter(({ label }) => /^Notes/.test(label)).map(({ value }) => value), ["One", "Two"]);
});

test("a password is left to the person", async () => {
  const { asked, form } = await apply([[NAME, MAIL, CV, field("Choose a password", { kind: "password", secret: true })]], { answer: inTurn("I did it, go on") });
  assert.equal(asked[0].yourTurn, true);
  assert.ok(!form.actions.some(([label]) => /password/.test(label)));
});

test("a closed job and an earlier application end it", async () => {
  const closed = await apply([[]], { state: { closed: "no longer accepting" } });
  assert.equal(closed.done.isClosed, true);
  const before = await apply([[NAME, MAIL, CV]], { state: { applied: "You already applied" } });
  assert.equal(before.done.isApplied, true);
  assert.deepEqual(before.form.actions, []);
});

test("signed in, one press on Apply could send, so it asks first", async () => {
  const opens = [{ text: "Apply now", link: "", maySend: false }];
  const no = await apply([[], [NAME]], { opens, state: { signedIn: true }, confirm: () => false });
  assert.deepEqual(no.form.presses(), []);
  const out = await apply([[], [NAME]], { opens, state: {}, confirm: () => false });
  assert.equal(out.form.presses()[0], "Apply now");
});

test("what people say", () => {
  for (const [said, is] of [["Skip that.", "skip"], ["ok skip this one", "skip"], ["same as last time", "same"], ["what does this mean?", "help"], ["I don't know", "unsure"], ["wait", "wait"], ["go back", "back"], ["please stop", "stop"], ["leave all the optional ones empty", "rest"], ["fix my email", "change"]]) assert.equal(readWords(said)?.is, is, said);
  assert.deepEqual(readWords("no wait, change my phone to 555-0100 please"), { is: "change", what: "phone", to: "555-0100", isSoft: false });
  for (const said of ["Next month", "Yes", "No", "Stop motion animation", "I want to change how people learn", "Boston", "What I like is the team and the product you build"]) assert.equal(readWords(said), null, said);
});

test("which question is meant, and what was said before", () => {
  const list = [{ label: "First name" }, { label: "Last name" }, { label: "Mobile number" }, { label: "Shirt size" }];
  assert.deepEqual(findQuestions("phone", list), [list[2]]);
  assert.equal(findQuestions("name", list).length, 2);
  assert.deepEqual(findQuestions("the size", list), [list[3]]);
  const saved = remember([], { question: "Are you not able to travel?", answer: "Yes", company: "" });
  assert.equal(lastTime("Are you able to travel?", saved, ""), null);
});

test("answers get the shape that the field takes", () => {
  assert.equal(shapeFor({ kind: "number" }, "about 120k"), "120000");
  assert.equal(shapeFor({ kind: "number" }, "$95,000 a year"), "95000");
  assert.equal(shapeFor({ kind: "date" }, "January 5, 2027"), "2027-01-05");
  assert.equal(shapeFor({ kind: "date" }, "5/1/2027"), "2027-05-01");
  assert.equal(shapeFor({ kind: "month" }, "May 2027"), "2027-05");
  assert.equal(shapeFor({ kind: "tel", most: 10 }, "+1 (555) 010-4477"), "5550104477");
  assert.throws(() => shapeFor({ kind: "date" }, "in two weeks"), /whole date/);
  assert.throws(() => shapeFor({ kind: "text", most: 5 }, "far too long"), /room for 5/);
});

test("what the person typed into the page wins, while it works and at a second try", async () => {
  const parts = [[NAME, MAIL, CV, PHONE]];
  let steps = 0;
  const during = await apply(parts, {
    more: (fake) => ({
      waitForUser: async () => {
        // Opening the page, the file, the name and the e-mail come before the phone.
        if (++steps !== 5) return false;
        fake.find("Phone").value = "555-010-9999";
        return true;
      },
    }),
  });
  assert.equal(during.values.Phone, "555-010-9999");
  assert.ok(during.sends[0].fields.some(({ label, value }) => label === "Phone (from the page)" && value === "555-010-9999"));
  const filled = new Map([["tel|Phone|3", "555-010-4477"]]);
  const again = await apply([[NAME, MAIL, CV, { ...PHONE, value: "555-010-9999" }]], { more: () => ({ filled }) });
  assert.equal(again.values.Phone, "555-010-9999");
});

test("a yes for one site doesn't send on another, and an emptied answer isn't on the card", async () => {
  let url = JOB;
  const { sends } = await apply([[NAME, MAIL, CV, PHONE]], {
    more: (fake) => {
      fake.url = () => url;
      return {};
    },
    confirm: ({ title }, _words, fake) => {
      if (SENDS.test(title) && url === JOB) {
        url = "https://jobs-example.test/1";
        fake.find("Phone").value = "";
      }
      return true;
    },
  });
  assert.equal(sends.length, 2);
  assert.match(sends[1].reason, /jobs-example\.test/);
  assert.match(sends[1].why, /changed while you looked/);
  assert.ok(sends[1].fields.every(({ label }) => !label.startsWith("Phone")));
});

test("a number keeps its meaning, and an answer to another company isn't used unseen", () => {
  const number = (label, answer) => shapeFor({ kind: "number", most: 0, label }, answer);
  assert.equal(number("Phone", "555-010-4477"), "5550104477");
  assert.equal(number("Expected salary", "$120,000 a year"), "120000");
  assert.equal(number("Expected salary", "120k"), "120000");
  assert.equal(number("Years of experience", "1,5"), "1.5");
  for (const answer of ["3 to 5", "2 years and 6 months", "18 months"]) assert.throws(() => number("How many years of Python?", answer), /only takes one|number of years/);
  const [saved] = remember([], { question: "Why do you want to work at Acme?", answer: "Acme builds maps.", company: "Acme" });
  assert.equal(lastTime("Why do you want to work at Northwind?", [saved], "Northwind").isElsewhere, true);
  assert.equal(lastTime("Why do you want to work at Acme?", [saved], "Acme").isElsewhere, false);
});
