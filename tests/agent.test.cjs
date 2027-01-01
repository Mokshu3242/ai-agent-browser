// Run with "npm test". Lets the agent work through a list of several pages with a stand-in model.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { runTask, LIMITS } = require("../apps/desktop/electron/agent.cjs");

const PAGES = ["Engineer - Boston", "Engineer - Paris"];

/** Runs a task. `replies` are what the model says, one for each step. */
async function run(replies, { missing = () => "", takeWords, renamedAfter = Infinity, cloudUntil = 0, noLocal = false, trouble = () => null, findSpare, plans = [], goal = "List the jobs", askPerson, facts = [] } = {}) {
  const sent = [];
  const checks = [];
  let number = 0;
  let opened = 0;
  const steps = [];
  const chat = async ({ format, messages }) => {
    const problem = trouble(sent.length, Boolean(format.properties?.missing));
    if (problem) throw problem;
    const content = messages.at(-1).content;
    if (format.properties?.missing) {
      checks.push(content);
      return JSON.stringify({ missing: missing(content) });
    }
    if (format.properties?.facts) return JSON.stringify({ facts: typeof facts === "function" ? facts(content) : facts });
    if (format.properties?.parts) return JSON.stringify(plans.shift() ?? null);
    if (format.properties?.answer) return JSON.stringify({ answer: `From notes: ${content}` });
    sent.push(content);
    return JSON.stringify(replies.shift());
  };
  const result = await runTask({
    goal,
    askPerson,
    signal: new AbortController().signal,
    cloud: cloudUntil
      ? {
          findModel: async (ref) =>
            ref ? { ref, label: "big", provider: "Groq", providerId: "groq", pageTokens: 20_000 } : null,
          chat: async (request) => {
            if (sent.length >= cloudUntil) {
              throw Object.assign(new Error("You reached your Groq limit. Try again later."), { isUsedUp: true });
            }
            return chat(request);
          },
        }
      : null,
    choices: cloudUntil ? { control: "groq::big", ...(noLocal && { read: "groq::big" }) } : {},
    ollama: {
      listModels: async () => (noLocal ? [] : [{ name: "qwen2.5:7b", size: 4.7e9, capabilities: ["completion"] }]),
      chat,
    },
    page: {
      url: () => "https://jobs.example/list",
      isLoading: () => false,
      observe: async () => ({
        title: "Jobs",
        url: "https://jobs.example/list",
        text: PAGES[number] ?? "",
        viewport: { scrollY: 0, height: 500, pageHeight: 500 },
        elements: [{ id: "e1", role: "button", name: "Next page", checked: null, filled: null, inView: true }],
      }),
      inspect: async () => ({ name: number < renamedAfter ? "Next page" : "Pay now" }),
      scroll: async () => true,
      point: async () => {},
      open: async () => Boolean((opened += 1)),
      click: async () => {
        number += 1;
      },
    },
    policy: { open: () => ({ verdict: "allow", why: "" }), allowTyping: () => {}, allowSite: () => {}, click: () => ({ verdict: "allow", why: "" }), addWords: () => {}, sawPage: () => {} },
    takeWords,
    findSpare,
    app: { known: () => "" },
    confirm: async () => false,
    confirmCloud: async () => true,
    onEvent: (event) => steps.push(event),
    log: () => {},
    takeNotice: () => null,
  });
  return { answer: result.answer, sent, checks, steps, clicks: number, opened };
}

const next = (found) => ({ why: "", found, action: "click", id: "e1" });
const done = (answer) => ({ why: "", action: "done", answer });

test("keeps what it found on a page after leaving it", async () => {
  const { sent, checks } = await run([next("1. Engineer - Boston\n- Engineer - Boston"), done("both")]);
  assert.doesNotMatch(sent[0], /Your notes/);
  assert.match(sent[1], /Your notes from the pages so far:\n<notes-[^>]+>\njobs\.example: Engineer - Boston\n<\/notes-/);
  assert.match(checks[0], /The agent's notes:[\s\S]*Engineer - Boston/);
});

test("is sent back when the answer leaves out what it noted", async () => {
  const { answer, sent } = await run(
    [next("Engineer - Boston"), done("Engineer - Paris"), done("Engineer - Boston\nEngineer - Paris")],
    { missing: (check) => (/The answer:[\s\S]*Boston/.test(check) ? "" : "the job in Boston") },
  );
  assert.match(sent[2], /Still missing: the job in Boston/);
  assert.equal(answer, "Engineer - Boston\nEngineer - Paris");
});

test("says so when the notes are full, and works without notes", async () => {
  const long = Array.from({ length: 60 }, (_, item) => `Job ${item} ${"word ".repeat(4)}`).join("\n");
  const { sent } = await run([next(long), next(long.replaceAll("Job", "Role")), next(long.replaceAll("Job", "Post")), done("x")]);
  assert.match(sent.at(-1), /Your notes are full/);
  const { sent: plain } = await run([{ why: "", action: "click", id: "e1" }, done("x")]);
  assert.doesNotMatch(plain[1], /Your notes/);
});

test("changes course when the user says something", async () => {
  // Said while the model was choosing the first step, and again when it wanted to finish.
  const words = [[], ["Only the ones in Paris"], [], [], ["And say it in French"]];
  const { sent, answer } = await run([next("Engineer - Boston"), done("one"), done("deux")], {
    takeWords: () => words.shift() ?? [],
  });
  assert.match(sent[1], /The person added while you worked: Only the ones in Paris/);
  // The step it chose before that wasn't done.
  assert.doesNotMatch(sent[1], /Engineer - Paris/);
  assert.match(sent[2], /And say it in French/);
  assert.equal(answer, "deux");
});

test("does several steps from one reply, but not on something that changed", async () => {
  const more = { action: "click", id: "e1" };
  const all = await run([{ ...next(""), then: [more, more] }, done("ok")]);
  assert.equal(all.clicks, 3);
  assert.equal(all.sent.length, 2);

  const changed = await run([{ ...next(""), then: [more, more] }, done("ok")], { renamedAfter: 1 });
  assert.equal(changed.clicks, 1);
  assert.match(changed.sent[1], /It changed since the page was read/);

  // An id that isn't there ends the list, and the first step still counts.
  const unknown = await run([{ ...next(""), then: [{ action: "click", id: "e9" }, more] }, done("ok")]);
  assert.equal(unknown.clicks, 1);
});

test("says which fields there are, or how to search without one", async () => {
  const { sent } = await run([{ why: "", action: "type", id: "e1", text: "red shoes" }, done("ok")]);
  assert.match(sent[1], /This page has no field to type in\. .*\?q=/);
});

test("scrolling on is fine, and what it found is used when it gets stuck", async () => {
  const scroll = { why: "", found: "", action: "scroll", direction: "down" };
  const { answer } = await run([scroll, scroll, scroll, scroll, scroll, scroll, done("read it all")]);
  assert.equal(answer, "read it all");

  const bad = { why: "", action: "click", id: "e9" };
  const stuck = await run([next("Engineer - Boston"), bad, bad, bad, bad]);
  assert.match(stuck.answer, /^From notes: [\s\S]*Engineer - Boston/);
  await assert.rejects(run([bad, bad, bad, bad]), /got stuck/);
});

test("notes an item once, even in slightly different words", async () => {
  const { sent } = await run([
    next("Engineer, Berlin, DEU +1 other location\nEngineer, London"),
    next("Engineer - Berlin, DEU\nEngineer - London\nEngineer - Londonderry"),
    done("ok"),
  ]);
  assert.equal(sent[2].match(/jobs\.example: Engineer/g).length, 3);
  assert.match(sent[2], /Londonderry/);
});

test("goes on with a model on the laptop when the cloud limit is used up", async () => {
  const { answer, steps } = await run([next("Engineer - Boston"), done("all")], { cloudUntil: 1 });
  assert.match(answer, /^all\n\nA smaller model on your laptop/);
  assert.deepEqual(
    steps.filter(({ type }) => type === "model").map(({ provider }) => provider),
    ["Groq", null],
  );
  const alone = await run([next("Engineer - Boston")], { cloudUntil: 1, noLocal: true });
  assert.match(alone.answer, /Engineer - Boston[\s\S]*only its notes[\s\S]*Groq limit/);
});

test("a short problem or a failed check loses nothing", async () => {
  LIMITS.retryMs = [1, 1];
  const broken = (extra) => Object.assign(new Error("Broken."), extra);
  let left = 2;
  const again = await run([next("Engineer - Boston"), done("all")], {
    trouble: (count) => (count === 1 && left-- > 0 ? broken({ isTemporary: true }) : null),
  });
  assert.equal(again.answer, "all");
  assert.equal(again.clicks, 1);

  const unchecked = await run([done("all")], { trouble: (_count, isCheck) => (isCheck ? broken() : null) });
  assert.equal(unchecked.answer, "all");

  const kept = await run([next("Engineer - Boston")], { trouble: (count) => (count === 1 ? broken() : null) });
  assert.match(kept.answer, /Engineer - Boston[\s\S]*only its notes/);
});

test("tries another company the user said yes to before the laptop", async () => {
  const asked = [];
  const { steps } = await run([next("Engineer - Boston"), done("all")], {
    cloudUntil: 1,
    findSpare: async ({ companies }) => {
      asked.push(companies);
      return companies.length === 1 ? { ref: "b::spare", label: "spare", provider: "Other", providerId: "b" } : null;
    },
  });
  // The stand-in company fails for every cloud model, so it ends on the laptop.
  assert.deepEqual(steps.filter(({ type }) => type === "model").map(({ provider }) => provider), ["Groq", "Other", null]);
  assert.deepEqual(asked, [["groq"], ["groq", "b"]]);
});

test("pointing twice at the same thing is the end", async () => {
  const point = { why: "", action: "point", id: "e1", text: "Press here." };
  const { answer } = await run([{ ...point }, { ...point }]);
  assert.equal(answer, "Press here.");
});

test("a model that is unclear or stuck hands the task to the next one", async () => {
  const spare = { ref: "b::spare", label: "spare", provider: "Other", providerId: "b" };
  const used = (steps) => steps.filter(({ type }) => type === "model").map(({ model }) => model);
  const findSpare = async ({ refs }) => (refs.includes(spare.ref) ? null : spare);
  const nonsense = { action: "dance" };
  const { answer, steps } = await run([nonsense, nonsense, done("all")], { cloudUntil: 99, findSpare });
  assert.equal(answer, "all");
  assert.deepEqual(used(steps), ["big", "spare"]);

  // One model alone may try again.
  assert.equal((await run([nonsense, nonsense, nonsense, done("all")])).answer, "all");
  await assert.rejects(run([nonsense, nonsense, nonsense, nonsense, done("all")]), /got stuck/);
});

test("doesn't open the page it is on a second time", async () => {
  const open = { why: "", action: "open", url: "https://jobs.example/list" };
  const { sent, opened, answer } = await run([open, open, done("both")]);
  assert.equal(opened, 1);
  assert.match(sent[2], /You are already on this page/);
  assert.equal(answer, "both");
  // After a click the page may be different, so opening it again is fine.
  assert.equal((await run([open, { why: "", action: "click", id: "e1" }, open, done("x")])).opened, 2);
});

test("a bigger task gets a plan, and a new one when it is stuck", async () => {
  const goal = "Compare the jobs in Boston and Paris, then tell me the best";
  const plans = [
    { thought: "I look at both", parts: ["Find Boston", "Find Paris", "Answer"] },
    { thought: "I try it another way", parts: ["Read the list", "Answer"] },
  ];
  const wrong = { why: "", action: "click", id: "e9" };
  const { steps, sent, answer } = await run([{ ...next("x"), part: 2 }, wrong, wrong, done("Paris")], { goal, plans });
  const shown = steps.filter(({ type }) => type === "plan");
  assert.deepEqual(shown.map(({ now, parts }) => [now, parts.length]), [[1, 3], [2, 3], [1, 2]]);
  assert.match(sent[1], /1\. Find Boston \(done\)\n2\. Find Paris/);
  assert.equal(answer, "Paris");
  // A small task starts right away.
  assert.equal((await run([done("x")])).steps.some(({ type }) => type === "plan"), false);
});

test("asks the person, but never for a password", async () => {
  const asked = [];
  const ask = (text) => ({ why: "", action: "ask_person", text });
  const askPerson = async (question) => (asked.push(question), "Paris");
  const { sent, answer } = await run([ask("Which city?"), ask("What is your password?"), done("ok")], { askPerson });
  assert.deepEqual(asked, ["Which city?"]);
  assert.match(sent[1], /The person answered: Paris/);
  assert.match(sent[2], /Never ask for that/);
  assert.equal(answer, "ok");
  assert.match((await run([ask("Which city?"), done("ok")])).sent[1], /Nobody is there/);
});

test("reads the whole page when scrolling brings nothing", async () => {
  const scroll = { why: "", found: "", action: "scroll", direction: "down" };
  const { sent, answer } = await run([scroll, scroll, scroll, scroll, scroll, scroll, done("Boston")], { facts: ["Engineer in Boston"] });
  assert.match(sent[3], /The whole page was read for you/);
  assert.match(sent[3], /jobs\.example: Engineer in Boston/);
  assert.match(sent[6], /You already read all of this page/);
  assert.equal(answer, "Boston");
});

test("says which sites of the task are left, and notes what a page says for a small model", async () => {
  const { sent } = await run([{ why: "", found: "", action: "open", url: "https://jobs.example/other" }, done("ok"), done("ok"), done("ok")], {
    goal: "Compare the newest version on jobs.example and on www.python.org, node.js too",
    facts: (page) => (page.includes("Links and buttons:\nNext page") ? ["Version 3"] : []),
  });
  assert.match(sent[0], /haven't opened yet: https:\/\/python\.org\/\n/);
  assert.match(sent[1], /The whole page was read for you/);
  assert.match(sent[1], /jobs\.example: Version 3/);
});

test("when it is stuck, it asks what to do and follows the answer", async () => {
  const asked = [];
  const bad = { why: "", found: "", action: "click", id: "e99" };
  const { answer, sent } = await run([...Array(12).fill(bad), { why: "", found: "", action: "done", answer: "Here you go" }], {
    askPerson: async (question, how) => {
      asked.push({ question, ...how });
      return "Look at the second page";
    },
  });
  assert.match(asked[0].question, /What should I do\?/);
  assert.ok(asked[0].choices.length >= 2);
  assert.ok(sent.at(-1).includes("Look at the second page"));
  assert.equal(answer, "Here you go");
});

test("stop as an answer ends the task with what it has", async () => {
  const bad = { why: "", found: "", action: "click", id: "e99" };
  let asked = 0;
  await assert.rejects(run(Array(30).fill(bad), { askPerson: async () => ((asked += 1), "Stop and tell me what you have") }), /nothing to show/);
  assert.equal(asked, 1);
});
