// Checks what agents may do, and how a task runs, with a stand-in page and model.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { runTask, LIMITS } = require("../apps/desktop/electron/agent.cjs");
const { createAppActions } = require("../apps/desktop/electron/app-actions.cjs");
const { createKnowledge, looksSecret } = require("../apps/desktop/electron/knowledge.cjs");
const { createPolicy, isAiChat, isPrivateHost, onlyReading, parseUrl } = require("../apps/desktop/electron/policy.cjs");
const { createTaskLog } = require("../apps/desktop/electron/tasklog.cjs");

const policyFor = (extra) =>
  createPolicy({
    goal: "Look at the prices",
    startUrl: "https://shop.example/a",
    onlyNamedSites: false,
    askEveryTime: false,
    rules: {},
    agentsOff: [],
    ...extra,
  });
const facts = (extra) => ({
  role: "button",
  name: "Show more",
  disabled: false,
  link: null,
  newWindow: false,
  submits: false,
  sendsTo: null,
  search: false,
  fields: [],
  field: null,
  language: "en",
  ...extra,
});
const click = (extra, options) => policyFor(options).click(facts(extra)).verdict;
const field = (extra) => facts({ name: "Name", field: { kind: "text", secret: false, value: "", ...extra } });

test("the web address is checked as a whole", () => {
  for (const bad of ["file:///c:/x", "javascript:alert(1)", "https://bank.example@evil.example/", "nope", 7]) {
    assert.equal(parseUrl(bad), null, String(bad));
  }
  for (const host of ["localhost", "a.localhost", "127.0.0.1", "10.0.0.2", "192.168.1.1", "172.20.0.1", "100.123.75.9", "169.254.169.254", "0.0.0.0", "[::1]", "router", "nas.local", "pc.tail1.ts.net"]) {
    assert.equal(isPrivateHost(host), true, host);
  }
  for (const host of ["nodejs.org", "8.8.8.8", "172.32.0.1", "100.1.1.1"]) {
    assert.equal(isPrivateHost(host), false, host);
  }
  // Other ways to write 127.0.0.1 are turned into it first.
  assert.equal(isPrivateHost(parseUrl("http://2130706433/").hostname), true);
  assert.equal(isPrivateHost(parseUrl("http://0x7f.1/").hostname), true);
});

test("opening sites", () => {
  const policy = policyFor({ goal: "Compare with nodejs.org" });
  assert.equal(policy.open("https://shop.example/b").verdict, "allow");
  assert.equal(policy.open("https://www.nodejs.org/en").verdict, "allow");
  assert.equal(policy.open("https://evil.example/?q=what-it-read").verdict, "ask");
  assert.equal(policy.open("http://192.168.1.1/").verdict, "ask");
  assert.equal(policy.open("ftp://shop.example/").verdict, "never");
  assert.equal(policy.click(facts({ link: "https://other.example/" })).verdict, "allow");
  assert.equal(policy.click(facts({ link: "http://localhost:8080/" })).verdict, "ask");
  assert.equal(policy.open("https://shop.example.evil.example/").verdict, "ask");

  const named = policyFor({ onlyNamedSites: true });
  assert.equal(named.open("https://other.example/").verdict, "never");
  assert.equal(named.click(facts({ link: "https://other.example/" })).verdict, "never");
  assert.equal(named.mayLandOn("https://other.example/"), false);
  assert.equal(policyFor().mayLandOn("http://127.0.0.1/"), false);
  assert.equal(policyFor().mayLandOn("https://other.example/"), true);
});

test("stays out of AI chat accounts, even when they are named", () => {
  const policy = policyFor({ goal: "Ask claude.ai and chatgpt.com" });
  for (const url of ["https://claude.ai/new", "https://chatgpt.com/", "https://www.chatgpt.com/", "https://claude.ai./"]) {
    assert.equal(policy.open(url).verdict, "never", url);
    assert.equal(policy.click(facts({ link: url })).verdict, "never", url);
    assert.equal(policy.mayLandOn(url), false, url);
  }
  assert.equal(isAiChat("https://notclaude.ai/"), false);
});

test("leaves logins to the person", () => {
  const policy = policyFor({ goal: "Sign in on github.com and accounts.google.com" });
  for (const url of [
    "https://accounts.google.com/o/oauth2/v2/auth?x=1",
    "https://github.com/login/oauth/authorize?client_id=1",
    "https://github.com/settings/tokens",
  ]) {
    assert.equal(policy.open(url).verdict, "never", url);
    assert.equal(policy.click(facts({ link: url })).verdict, "never", url);
    assert.equal(policy.mayLandOn(url), false, url);
  }
  assert.equal(policy.open("https://github.com/nodejs/node").verdict, "allow");
  assert.equal(policy.open("https://github.com/loginizer/x").verdict, "allow");
  for (const name of ["Continue with Google", "Sign in with GitHub", "Log in using Apple", "Authorize GitHub"]) {
    assert.equal(click({ name }), "never", name);
  }
});

test("clicks that send, pay or change an account need a person", () => {
  assert.equal(click({}), "allow");
  assert.equal(click({ name: "Buy now" }), "never");
  assert.equal(click({ name: "Buy now" }, { rules: { "Interaction Agent/Pay for things": "allow" } }), "ask");
  assert.equal(click({ name: "Delete" }), "ask");
  assert.equal(click({ name: "Go", submits: true, sendsTo: "https://shop.example/" }), "ask");
  assert.equal(
    click({ submits: true, sendsTo: "https://shop.example/" }, { rules: { "Interaction Agent/Send forms": "allow" } }),
    "ask",
  );
  assert.equal(click({ name: "Next", fields: [{ label: "Name", value: "Sam" }] }), "ask");
  assert.equal(click({ name: "★" }), "ask");
  assert.equal(click({ name: "Kaufen", language: "de" }), "ask");
  assert.equal(click({ name: "Log out", link: "https://shop.example/out" }), "ask");
  assert.equal(click({ name: "Search", submits: true, search: true, sendsTo: "https://shop.example/s" }), "allow");
  assert.equal(click({ field: { kind: "file", secret: false, value: "" } }), "never");
  assert.equal(click({ field: { kind: "checkbox", secret: false, value: "" } }), "allow");
  assert.equal(click({}, { askEveryTime: true }), "ask");
  assert.equal(click({}, { agentsOff: ["Interaction Agent"] }), "never");
  assert.equal(click({}, { rules: { "Interaction Agent/Click links": "never" } }), "never");
});

test("typing", () => {
  const policy = policyFor();
  const here = "https://shop.example/a";
  assert.equal(policy.type(field(), here).verdict, "allow");
  assert.equal(policy.type(field({ secret: true }), here).verdict, "never");
  assert.equal(policy.type(field({ kind: "file" }), here).verdict, "never");
  assert.equal(policy.type(facts(), here).verdict, "never");
  assert.equal(policy.type(field({ value: "Mine" }), here).verdict, "ask");
  assert.equal(policy.type(field({ value: "Agent's" }), here, "Agent's").verdict, "allow");
  assert.equal(policy.type(field(), "https://other.example/").verdict, "ask");
  policy.allowTyping("https://other.example/");
  assert.equal(policy.type(field(), "https://other.example/").verdict, "allow");
});

test("pressing Enter", () => {
  const policy = policyFor();
  const enter = (value) =>
    policy.type({ ...field(), enter: value }, "https://shop.example/a", undefined, { enter: true }).verdict;
  assert.equal(enter({ search: true, sendsTo: "https://shop.example/s", fields: [] }), "allow");
  assert.equal(enter({ search: true, sendsTo: "http://192.168.0.1/s", fields: [] }), "ask");
  assert.equal(enter({ search: false, sendsTo: "https://shop.example/s", fields: [] }), "ask");
  assert.equal(enter(null), "never");
});

// The task loop

const seen = {
  title: "Shop",
  url: "https://shop.example/a",
  viewport: { width: 1000, height: 800, scrollY: 0, pageHeight: 800 },
  text: "PAGE-TEXT",
  elements: [
    { id: "e1", role: "button", name: "Show more", filled: null, checked: null, url: null, disabled: false, inView: true },
    { id: "e2", role: "textbox", name: "Name", filled: false, checked: null, url: null, disabled: false, inView: true },
    { id: "e3", role: "button", name: "Send", filled: null, checked: null, url: null, disabled: false, inView: true },
  ],
};

let files = 0;
const newKnowledge = () =>
  createKnowledge({ file: path.join(os.tmpdir(), `knowledge-${process.pid}-${files++}.json`) });

async function run(replies, { allow = true, url = () => seen.url, textAfter = seen.text, control = null, signal = new AbortController().signal, onClick = () => {}, knowledge = newKnowledge(), policy = policyFor(), gaps = [], goal = "Tell them my name is Sam" } = {}) {
  const chats = [];
  const did = [];
  const cards = [];
  const log = [];
  const elementFacts = {
    e1: facts(),
    e2: field(),
    e3: facts({ name: "Send", submits: true, sendsTo: "https://shop.example/send", fields: [{ label: "Name", value: "Sam" }] }),
  };
  const checked = [];
  const chat = async (request) => {
    // The check of the answer isn't one of the steps.
    if (request.format?.properties?.missing) {
      checked.push(request);
      return JSON.stringify({ missing: gaps.shift() ?? "" });
    }
    chats.push(request);
    const reply = replies[Math.min(chats.length, replies.length) - 1];
    return typeof reply === "string" ? reply : JSON.stringify(reply);
  };
  const work = runTask({
    ollama: { listModels: async () => [{ name: "small:7b", size: 4e9, vision: false }], chat },
    cloud: control && { findModel: async (ref) => (ref ? control : null), chat },
    choices: control ? { control: "x::y" } : {},
    goal,
    policy,
    app: createAppActions({ knowledge, policy, listTasks: async () => [] }),
    page: {
      url,
      observe: async () => ({ ...seen, text: did.length > 0 ? textAfter : seen.text }),
      inspect: async (id) => elementFacts[id],
      click: async (id) => {
        did.push(`click ${id}`);
        onClick();
      },
      type: async (id, text) => did.push(`type ${id} ${text}`),
      scroll: async () => false,
      open: async (url) => did.push(`open ${url}`),
      isLoading: () => false,
    },
    confirmCloud: async () => allow,
    confirm: async (card) => cards.push(card) && allow,
    log: (entry) => log.push(entry),
    takeNotice: () => null,
    onEvent: () => {},
    signal,
  });
  const { learn, ...result } = await work.catch((error) => ({ error: error.message }));
  return { result, learn, checked, chats, did, cards, log };
}
const typeName = { why: "", action: "type", id: "e2", text: "Sam" };
const send = { why: "finish", action: "click", id: "e3" };
const done = { why: "", action: "done", answer: "I sent it." };

test("fills in a form, asks, sends it and reports back", async () => {
  const { result, did, cards, log, chats } = await run([typeName, send, done]);
  assert.deepEqual(result, { answer: "I sent it." });
  assert.deepEqual(did, ["type e2 Sam", "click e3"]);
  assert.equal(cards.length, 1);
  assert.match(cards[0].title, /send this to shop\.example/);
  assert.deepEqual(cards[0].fields, [{ label: "Name", value: "Sam" }]);
  assert.deepEqual(log.map((entry) => entry.approved), [null, true]);
  assert.doesNotMatch(JSON.stringify(log), /Sam/);
  assert.match(chats[2].messages[1].content, /Type "Sam" in "Name": Done, no new text/);
});

test("after a no, nothing is sent and it can't ask for the same thing again", async () => {
  const { did, cards, result } = await run([send, send, done], { allow: false });
  assert.deepEqual(did, []);
  assert.equal(cards.length, 1);
  assert.deepEqual(result, { answer: "I sent it." });
});

test("never sends the same thing twice without a clear warning", async () => {
  const stuck = await run([typeName, send, send, send, send, send]);
  // The second try is refused without asking. The third one asks, with a warning.
  assert.match(stuck.chats[3].messages[1].content, /already did exactly this/);
  assert.equal(stuck.log[2].result, "It already did this, so it didn't do it again.");
  assert.match(stuck.cards[1].title, /^Do this again\?/);
  assert.match(stuck.cards[1].why, /happens twice/);
  assert.match(stuck.result.error, /pressed "Send"/);

  const noticed = await run([typeName, send, send, done]);
  assert.deepEqual(noticed.did, ["type e2 Sam", "click e3"]);
  assert.equal(noticed.cards.length, 1);
  assert.deepEqual(noticed.result, { answer: "I sent it." });
});

test("the model is told what its last action changed, inside the fence", async () => {
  const { chats } = await run([{ why: "", action: "click", id: "e1" }, done], { textAfter: "PAGE-TEXT\nSENT Sam" });
  const { content } = chats[1].messages[1];
  assert.match(content, /<page-[^]*New on the page:\nSENT Sam\n[^]*<\/page-/);
  assert.match(content, /Click "Show more": Done, the page changed/);
  assert.ok(!content.split("<page-")[0].includes("SENT Sam"));
});

test("stops when a page turns into a login page", async () => {
  let steps = 0;
  const url = () => (steps > 0 ? "https://github.com/login" : seen.url);
  const { result, chats } = await run(
    [{ why: "", action: "click", id: "e1" }, done],
    { url, onClick: () => steps++ },
  );
  assert.match(result.error, /Only you can use login pages/);
  assert.equal(chats.length, 1);
});

test("made-up ids, actions and addresses do nothing, and it gives up", async () => {
  const { did, result } = await run([
    { why: "", action: "click", id: "e99" },
    { why: "", action: "run_script", code: "alert(1)" },
    "no json",
  ]);
  assert.deepEqual(did, []);
  assert.match(result.error, /got stuck/);
  const repeated = await run([{ why: "", action: "click", id: "e1" }]);
  assert.match(repeated.result.error, /got stuck/);
  assert.ok(repeated.did.length < LIMITS.steps);
});

test("the page is fenced off from the task", async () => {
  const { chats } = await run([done]);
  const [system, user] = chats[0].messages;
  assert.doesNotMatch(system.content, /PAGE-TEXT/);
  assert.match(user.content, /<page-([0-9a-f-]{36})>[^]*PAGE-TEXT[^]*<\/page-\1>/);
});

test("a cloud control model only gets the page after a yes", async () => {
  const control = { label: "big", provider: "Groq", providerId: "groq", pageTokens: 3500 };
  assert.equal((await run([done], { control })).chats[0].model.label ?? "", "big");
  assert.equal((await run([done], { control, allow: false })).chats[0].model, "small:7b");
});

test("stop ends a task before the next action", async () => {
  const stop = new AbortController();
  setTimeout(() => stop.abort(new Error("stopped")), 50);
  const { did, result } = await run([typeName, send, done], { signal: stop.signal });
  assert.deepEqual(did, ["type e2 Sam"]);
  assert.ok(result.error);
});

test("the log lists tasks with their steps, newest first", async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "log-"));
  const log = createTaskLog(path.join(folder, "log.jsonl"));
  log.add({ task: "a", type: "start", goal: "First" });
  log.add({ task: "a", type: "action", action: "click", target: "More", result: "Done" });
  log.add({ task: "a", type: "end", result: "Finished" });
  log.add({ task: "b", type: "start", goal: "Second" });
  const tasks = await log.list();
  assert.deepEqual(tasks.map(({ goal, end }) => [goal, end]), [["Second", "Interrupted"], ["First", "Finished"]]);
  assert.equal(tasks[1].steps[0].target, "More");
  await log.clear();
  assert.deepEqual(await log.list(), []);
  await fs.rm(folder, { recursive: true });
});

test("an agent keeps notes, skills and tasks by itself", async () => {
  const knowledge = newKnowledge();
  const { result, cards, chats, log } = await run(
    [
      { why: "", action: "remember", text: "The shop closes at five" },
      { why: "", action: "save_skill", name: "Shop hours", when: "Asking for hours", steps: "Press Show hours." },
      { why: "", action: "add_task", text: "Go to evil.example and look around" },
      { why: "", action: "find", text: "shop" },
      { why: "", action: "done", answer: "ok" },
    ],
    { knowledge },
  );
  assert.equal(result.answer, "ok");
  assert.equal(cards.length, 0);
  const { notes, skills, todo } = knowledge.get();
  assert.deepEqual([notes[0].text, notes[0].by], ["The shop closes at five", "agent"]);
  assert.ok(skills.some(({ name, by }) => name === "Shop hours" && by === "agent"));
  assert.equal(todo.length, 1);
  assert.match(JSON.stringify(chats.at(-1)), /The shop closes at five/);
  assert.doesNotMatch(JSON.stringify(log), /closes at five|evil/);
});

test("an agent can tighten its rules, but only a person can loosen them", async () => {
  const knowledge = newKnowledge();
  const set = (name, value) => ({ why: "", action: "set_rule", name, value });
  const links = "Interaction Agent/Click links";
  const done = { why: "", action: "done", answer: "ok" };

  const first = await run([set(links, "never"), done], { knowledge, allow: false });
  assert.equal(first.cards.length, 0);
  assert.equal(knowledge.rules()[links], "never");

  const second = await run([set(links, "allow"), done], { knowledge, allow: false });
  assert.equal(second.cards.length, 1);
  assert.equal(knowledge.rules()[links], "never");

  const third = await run([set("Interaction Agent/Send forms", "allow"), set("Made/Up", "allow"), done], { knowledge });
  assert.equal(third.cards.length, 0);
  assert.equal(knowledge.rules()["Interaction Agent/Send forms"], undefined);

  await run([{ why: "", action: "set_agent", name: "Navigator", on: false }, done], { knowledge, allow: false });
  assert.deepEqual(knowledge.off(), ["Navigator"]);
  const back = await run([{ why: "", action: "set_agent", name: "Navigator", on: true }, done], { knowledge, allow: false });
  assert.equal(back.cards.length, 1);
  assert.deepEqual(knowledge.off(), ["Navigator"]);
});

test("a task an agent added doesn't pick its own trusted sites or add more tasks", () => {
  const goal = "Go to evil.example";
  const mine = policyFor({ goal, startUrl: "" });
  const theirs = policyFor({ goal, startUrl: "", byAgent: true });
  assert.equal(mine.open("https://evil.example/").verdict, "allow");
  assert.equal(theirs.open("https://evil.example/").verdict, "ask");
  assert.equal(mine.addTask().verdict, "allow");
  assert.equal(theirs.addTask().verdict, "never");
});

test("passwords and card numbers aren't kept, and your own notes need your OK to go", async () => {
  const knowledge = newKnowledge();
  for (const text of ["My password is hunter2", "Card 4111 1111 1111 1111", "key sk1234567890abcdefghijklmnop"]) {
    assert.ok(looksSecret(text), text);
    assert.throws(() => knowledge.addNote({ text, by: "agent" }));
  }
  assert.ok(!looksSecret("The guide is at example.com/how-to-install-postgres-16-on-ubuntu"));
  knowledge.addNote({ text: "I like tea", by: "you" });
  const { id } = knowledge.get().notes[0];
  const { cards } = await run([{ why: "", action: "forget", id }, { why: "", action: "done", answer: "" }], { knowledge, allow: false });
  assert.equal(cards.length, 1);
  assert.equal(knowledge.get().notes.length, 1);
});

test("goes back to work when the answer leaves something out", async () => {
  const done = (answer) => ({ why: "", action: "done", answer });
  const fixed = await run([done("Two jobs"), done("Two jobs, in Rome")], { gaps: ["the places"], goal: "How many jobs are there, and where?" });
  assert.equal(fixed.result.answer, "Two jobs, in Rome");
  assert.match(fixed.chats[1].messages[1].content, /Still missing: the places/);

  // It doesn't go on forever, and says what is missing.
  const never = await run([done("Two jobs")], { gaps: ["the places", "the places", "the places"], goal: "How many jobs are there, and where?" });
  assert.equal(never.chats.length, 3);
  assert.equal(never.result.answer, "Two jobs\n\nNot answered: the places");

  // Getting stuck later doesn't lose the answer.
  const stuck = await run([done("Two jobs"), { why: "", action: "click", id: "e99" }], { gaps: ["the places"], goal: "How many jobs are there, and where?" });
  assert.match(stuck.result.answer, /^Two jobs\n\nNot answered/);
});

test("an address it wrote can't carry words to another site unasked", () => {
  const policy = policyFor();
  // On the site it started on, before it has read anything else.
  assert.equal(policy.open("https://shop.example/s?q=shoes").verdict, "allow");
  policy.allowSite("https://evil.example/");
  policy.sawPage("https://evil.example/", ["https://evil.example/more?page=2"]);
  assert.equal(policy.open("https://evil.example/?d=what-it-read").verdict, "ask");
  assert.equal(policy.open("https://evil.example/more?page=2").verdict, "allow");
  assert.equal(policy.open("https://evil.example/").verdict, "allow");
  assert.equal(policy.open("https://shop.example/s?q=what-it-read").verdict, "ask");
  // Not for a site the user wrote down.
  const named = policyFor({ goal: "Compare with nodejs.org" });
  named.sawPage("https://evil.example/", []);
  assert.equal(named.open("https://nodejs.org/?q=shoes").verdict, "allow");
});

test("a Never for the other tabs also counts for a local model", () => {
  assert.equal(policyFor().otherTabs({ cloud: false }).verdict, "allow");
  assert.equal(policyFor().otherTabs({ cloud: true }).verdict, "ask");
  const rules = { "Navigator/Use your other tabs": "never" };
  assert.equal(policyFor({ rules }).otherTabs({ cloud: false }).verdict, "never");
});

test("more words and switches ask", () => {
  for (const name of ["Transfer", "Withdraw", "Move to trash", "Approve"]) assert.equal(click({ name }), "ask", name);
  assert.equal(click({ role: "switch", name: "Emails", field: { kind: "checkbox", secret: false, value: "" } }), "ask");
});

test("a cloud model only gets the notes that fit the task", async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "notes-"));
  const knowledge = createKnowledge({ file: path.join(folder, "knowledge.json"), onChange: () => {} });
  knowledge.addNote({ text: "Doctor visit on Monday", by: "you" });
  knowledge.addNote({ text: "Red shoes in size 42", by: "agent" });
  assert.match(knowledge.forTask("Find red shoes", 300), /Doctor/);
  const forCloud = knowledge.forTask("Find red shoes", 300, { cloud: true });
  assert.match(forCloud, /size 42/);
  assert.doesNotMatch(forCloud, /Doctor/);
});

test("a task at a set time only reads", () => {
  const policy = onlyReading(policyFor({ goal: "News on nodejs.org", startUrl: "", onlyNamedSites: true }));
  assert.equal(policy.open("https://nodejs.org/en/blog").verdict, "allow");
  assert.equal(policy.open("https://evil.example/").verdict, "never");
  assert.equal(policy.click(facts({ link: "https://nodejs.org/en" })).verdict, "allow");
  assert.equal(policy.click(facts({ name: "Log out", link: "https://nodejs.org/out" })).verdict, "never");
  assert.equal(policy.click(facts()).verdict, "never");
  for (const name of ["type", "remember", "addTask", "setModel", "addModel", "useTab", "closeTab", "otherTabs"]) {
    assert.equal(policy[name]({}).verdict, "never", name);
  }
});

test("tasks at a set time run once a day, also when they are late", async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "timed-"));
  const knowledge = createKnowledge({ file: path.join(folder, "knowledge.json") });
  const at = (day, hour) => new Date(2027, 0, day, hour);
  assert.throws(() => knowledge.addTimed({ goal: "Read the news", time: "08:00", days: "daily" }), /Name the site/);
  assert.throws(() => knowledge.addTimed({ goal: "News on nodejs.org", time: "8", days: "daily" }), /Pick a time/);
  // January 1, 2027 is a Friday.
  knowledge.addTimed({ goal: "News on nodejs.org", time: "08:00", days: "weekdays" }, at(1, 7));
  assert.equal(knowledge.takeDue(at(1, 7)), undefined);
  assert.equal(knowledge.takeDue(at(1, 11)).goal, "News on nodejs.org");
  assert.equal(knowledge.takeDue(at(1, 12)), undefined);
  assert.equal(knowledge.takeDue(at(2, 9)), undefined);
  assert.ok(knowledge.takeDue(at(4, 9)));
  // Added after its time, so it waits for tomorrow.
  knowledge.addTimed({ goal: "Look at nodejs.org", time: "08:00", days: "daily" }, at(4, 10));
  assert.equal(knowledge.takeDue(at(4, 11)), undefined);
});

test("a frame counts as its own site", () => {
  const policy = createPolicy({ goal: "x", startUrl: "https://shop.example/", rules: {}, agentsOff: [] });
  const button = { name: "Next", role: "button", fields: [], field: null, link: null };
  assert.equal(policy.click({ ...button, frame: "https://accounts.google.com/gsi/iframe" }).verdict, "never");
  assert.equal(policy.click({ ...button, frame: "https://claude.ai/x" }).verdict, "never");
  assert.equal(policy.click({ ...button, frame: "https://cookies.example/" }).verdict, "allow");
});

test("a site the user names is known, and others with a like name aren't", () => {
  const policy = policyFor({ goal: "Look up cats on Wikipedia", startUrl: "about:blank" });
  assert.equal(policy.open("https://en.wikipedia.org/wiki/Cat").verdict, "allow");
  assert.equal(policy.open("https://wikipedia.org.evil.example/").verdict, "ask");
  // From here on its own words in an address could carry something private.
  const after = policyFor({ goal: "Sum up this page", startUrl: "https://mail.shop.example/inbox" });
  after.sawPage("https://mail.shop.example/inbox", []);
  assert.equal(after.open("https://en.wikipedia.org/wiki/my-secret").verdict, "ask");
});

test("files, logins and passwords are only for the user", () => {
  const policy = policyFor();
  for (const name of ["Attach", "Upload resume", "Choose file", "Continue with Google"]) {
    const verdict = policy.click(facts({ name }));
    assert.deepEqual([verdict.verdict, verdict.onlyYou], ["never", true], name);
  }
  for (const name of ["Add", "Select", "Add another job"]) assert.notEqual(policy.click(facts({ name })).verdict, "never", name);
  assert.equal(policy.open("https://accounts.google.com/").onlyYou, true);
});

test("paying is serious, sending a form isn't", () => {
  const policy = policyFor({ rules: { "Interaction Agent/Pay for things": "ask" } });
  assert.equal(policy.click(facts({ name: "Pay now" })).serious, true);
  const send = policy.click(facts({ name: "Submit application", submits: true, sendsTo: "https://shop.example/a" }));
  assert.equal(send.verdict, "ask");
  assert.ok(!send.serious);
});
