// Checks what the browser does when it is told so in plain words.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readCommand, readMemo } = require("../apps/desktop/electron/commands.cjs");
const { createControl } = require("../apps/desktop/electron/control.cjs");
const { whichJobs } = require("../apps/desktop/electron/job-talk.cjs");

test("plain requests are understood without a model", () => {
  const all = {
    "Close this tab": ["close_tab", ""],
    "close the YouTube tab": ["close_tab", "YouTube"],
    "can you please go back": ["back", ""],
    "make the text bigger": ["zoom_in", ""],
    "open youtube": ["open", "https://www.youtube.com/"],
    "open example.com/Foo in a new tab": ["open", "https://example.com/Foo"],
    "show me my jobs": ["show", "jobs"],
    "Open history": ["show", "library"],
    "find cheap flights on this page": ["find", "cheap flights"],
    "bookmark it": ["bookmark", ""],
    "clear my history": ["clear_history", ""],
    "find me some jobs": ["find_jobs", ""],
  };
  for (const [words, [command, about]] of Object.entries(all)) assert.deepEqual(readCommand(words), { command, with: about }, words);
});

test("other words are left to the model", () => {
  for (const words of ["open the door", "compare two phones", "find jobs at Google", "close", "what is a tab?", ""]) assert.equal(readCommand(words), null, words);
});

test("only a clear wish is remembered", () => {
  assert.equal(readMemo("remember that I like window seats"), "I like window seats");
  assert.equal(readMemo("remember when we met?"), null);
  assert.equal(readMemo("what do you remember"), null);
});

function setUp() {
  const did = [];
  const tabs = [
    { id: 1, title: "Node.js releases", url: "https://nodejs.org/" },
    { id: 2, title: "Cats", url: "https://www.youtube.com/watch" },
    { id: 3, title: "Settings", url: "" },
  ];
  let front = 1;
  const jobs = [
    { id: "a", title: "Web developer", company: "Acme" },
    { id: "b", title: "Data engineer", company: "Plaid" },
  ];
  const note = (name) => (...input) => (did.push([name, ...input]), true);
  const browser = new Proxy(
    { front: () => ({ bookmarked: false, ...tabs.find(({ id }) => id === front) }), tabs: () => tabs, select: (id) => ((front = id), did.push(["select", id])), zoom: () => 110 },
    { get: (known, name) => known[name] ?? note(name) },
  );
  const control = createControl({
    browser,
    jobs: { isReady: async () => true, look: async () => 2, summary: async () => ({ best: { ...jobs[0], points: 81 } }), list: async () => jobs, get: async () => ({ person: { name: "Sam Carter", email: "sam.carter@example.com" }, resumes: [], sources: [], answers: [] }) },
  });
  return { control, did, look: (id) => (front = id) };
}

test("it closes and finds tabs by their name or site", async () => {
  const { control, did } = setUp();
  await control.read("close the youtube tab");
  await control.read("switch to the Node tab");
  assert.deepEqual(did, [["close", 2], ["select", 1]]);
  assert.match((await control.read("close the banana tab")).say, /don't see/);
});

test("what can't be undone needs a yes first", async () => {
  const { control, did } = setUp();
  const answer = await control.read("clear my history");
  assert.equal(answer.ask.serious, true);
  assert.deepEqual(did, []);
  await control.confirmed(answer.ask);
  assert.deepEqual(did, [["clearHistory"]]);
  // The UI can't use this to get around the check for other commands.
  assert.equal(control.confirmed({ command: "apply_job", with: "Acme" }), null);
});

test("a command that needs a page says so on a screen of the app", async () => {
  const { control, did, look } = setUp();
  look(3);
  assert.match((await control.read("bookmark this page")).say, /no page open/);
  assert.deepEqual(did, []);
});

test("while an agent works, words about the page are for the agent", async () => {
  const { control } = setUp();
  assert.equal(await control.read("scroll down", { busy: true }), null);
  assert.equal(await control.read("close this tab", { busy: true }), null);
  assert.ok(await control.read("open settings", { busy: true }));
});

test("a model can only pick known commands, and can't apply by itself", async () => {
  const { control, did } = setUp();
  assert.equal(await control.chosen("format_disk", "", "do it"), null);
  assert.equal(await control.chosen("apply_job", "Acme", "tell me about Acme"), null);
  assert.deepEqual(did, []);
  assert.match((await control.chosen("apply_job", "Acme", "apply to the Acme one")).say, /I ask you before it is sent/);
  assert.deepEqual(did, [["apply", "a"]]);
  assert.ok((await control.chosen("clear_history", "", "clean up")).ask);
});

test("jobs are picked by place or by name", () => {
  const all = [{ id: "a", title: "Web developer", company: "Acme" }, { id: "b", title: "Data engineer", company: "Plaid" }];
  const pick = (words, current = null) => whichJobs(words, { all, listed: all, current }).jobs;
  assert.deepEqual(pick("the second one"), [all[1]]);
  assert.deepEqual(pick("plaid"), [all[1]]);
  assert.deepEqual(pick("best"), [all[0]]);
  assert.deepEqual(pick("", all[1]), [all[1]]);
  assert.equal(pick("").length, 0);
});

test("apply means a job only if there is one with that name", async () => {
  const { control, did } = setUp();
  assert.equal(await control.read("apply for a visa"), null);
  await control.read("Apply to the second job");
  assert.deepEqual(did, [["apply", "b"]]);
});
