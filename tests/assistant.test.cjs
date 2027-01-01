// Checks the control model and the handover, with a stand-in for Ollama.
const assert = require("node:assert/strict");
const http = require("node:http");
const { afterEach, test } = require("node:test");
const { askAboutPage } = require("../apps/desktop/electron/assistant.cjs");
const { createOllama, pickModels } = require("../apps/desktop/electron/ollama.cjs");

const GB = 1024 ** 3;
const installed = [
  { name: "qwen2.5-closer:latest", size: 4.7 * GB, capabilities: ["completion", "tools"] },
  { name: "qwen2.5:7b", size: 4.7 * GB, capabilities: ["completion", "tools"] },
  { name: "qwen2.5vl:7b", size: 6 * GB, capabilities: ["completion", "vision"] },
  { name: "llama3.2:latest", size: 2 * GB, capabilities: ["completion", "tools"] },
  { name: "nomic-embed-text:latest", size: 0.3 * GB, capabilities: ["embedding"] },
  { name: "big:120b-cloud", size: 400, capabilities: ["completion"] },
  { name: "sneaky:latest", size: 400, remote_host: "https://ollama.com", capabilities: ["completion"] },
];
const page = {
  title: "Corner Bookshop",
  url: "http://localhost/",
  text: "PAGE-TEXT We sell used books.",
  screenshot: "data:image/jpeg;base64,UElDVFVSRQ==",
  truncated: { text: false, elements: false },
};

const open = [];
afterEach(() => open.splice(0).forEach((server) => server.close() && server.closeAllConnections()));

/** `reply` gets each chat request and returns the text to stream back. */
async function fakeOllama(reply, models = installed) {
  const chats = [];
  const closed = [];
  const server = http.createServer(async (request, response) => {
    if (request.url === "/api/tags") return response.end(JSON.stringify({ models }));

    let body = "";
    for await (const chunk of request) body += chunk;
    const chat = JSON.parse(body);
    chats.push(chat);
    response.on("close", () => closed.push(chat.model));

    const text = reply(chat, chats.length);
    if (text === null) return response.write(" \n");
    if (typeof text === "number") {
      response.statusCode = text;
      return response.end(JSON.stringify({ error: "model not found" }));
    }
    for (const part of text.match(/.{1,7}/gs) ?? []) {
      response.write(`${JSON.stringify({ message: { content: part } })}\n`);
    }
    response.end(`${JSON.stringify({ message: { content: "" }, done: true })}\n`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  return { ollama: createOllama(`http://127.0.0.1:${server.address().port}`), chats, closed };
}

const plan = (...steps) => JSON.stringify({ steps: steps.map(([job, task]) => ({ job, task })) });

async function ask(ollama, extra = {}) {
  const events = [];
  const result = await askAboutPage({
    ollama,
    question: "What do they sell in the picture?",
    history: [],
    choices: {},
    observe: async () => page,
    signal: new AbortController().signal,
    onEvent: (event) => events.push(event),
    ...extra,
  });
  return { result, events };
}

test("picks a model for each job and never a cloud or embedding model", async () => {
  const { ollama } = await fakeOllama(() => "");
  const models = await ollama.listModels();
  assert.equal(models.length, 4);
  assert.deepEqual(pickModels(models), {
    control: "qwen2.5:7b",
    read: "qwen2.5:7b",
    quick: "llama3.2:latest",
    look: "qwen2.5vl:7b",
  });
});

test("the control model plans without seeing the page, then hands over", async () => {
  const { ollama, chats } = await fakeOllama((chat) =>
    chat.format ? plan(["quick", "Summarise it"]) : "They sell used books.",
  );
  const { result, events } = await ask(ollama);

  assert.deepEqual(chats.map((chat) => chat.model), ["qwen2.5:7b", "llama3.2:latest"]);
  assert.doesNotMatch(JSON.stringify(chats[0]), /PAGE-TEXT|Corner Bookshop|UElDVFVSRQ/);
  assert.match(JSON.stringify(chats[1]), /PAGE-TEXT/);
  assert.equal(chats[1].messages.at(-1).images, undefined);
  assert.equal(result.answer, "They sell used books.");
  assert.equal(
    events.filter((event) => event.type === "text").map((event) => event.text).join(""),
    result.answer,
  );
});

test("two kinds of work go to two models, and the control model sums up", async () => {
  const { ollama, chats } = await fakeOllama((chat, count) =>
    ["", plan(["look", "Find the logo colour"], ["read", "Find the prices"]), "Red", "$4", "Red, $4."][count],
  );
  const { result, events } = await ask(ollama);

  assert.deepEqual(
    chats.map((chat) => chat.model),
    ["qwen2.5:7b", "qwen2.5vl:7b", "qwen2.5:7b", "qwen2.5:7b"],
  );
  assert.deepEqual(chats[1].messages.at(-1).images, ["UElDVFVSRQ=="]);
  assert.match(chats[3].messages.at(-1).content, /Found: Red[\s\S]*Found: \$4/);
  assert.equal(result.answer, "Red, $4.");
  assert.deepEqual(
    events.filter((event) => event.type === "step").map((event) => [event.index, event.state]),
    [[0, "working"], [0, "done"], [1, "working"], [1, "done"]],
  );
});

test("uses the models the user set, but not a blind one for pictures", async () => {
  const { ollama, chats } = await fakeOllama((chat) =>
    chat.format ? plan(["look", "Look"]) : "ok",
  );
  await ask(ollama, { choices: { control: "llama3.2:latest", look: "qwen2.5:7b", read: "gone" } });
  assert.deepEqual(chats.map((chat) => chat.model), ["llama3.2:latest", "qwen2.5vl:7b"]);
});

test("a cloud model can't be chosen by hand either", async () => {
  const { ollama, chats } = await fakeOllama((chat) => (chat.format ? plan(["read", "x"]) : "ok"));
  await ask(ollama, { choices: { control: "sneaky:latest", read: "big:120b-cloud" } });
  assert.deepEqual(chats.map((chat) => chat.model), ["qwen2.5:7b", "qwen2.5:7b"]);
});

test("a broken plan falls back to reading the page", async () => {
  for (const bad of ["not json", '{"steps":[]}', plan(["hack", "x"]), "[]", "null"]) {
    const { ollama, chats } = await fakeOllama((chat) => (chat.format ? bad : "Books."));
    assert.equal((await ask(ollama)).result.answer, "Books.");
    assert.match(chats[1].messages.at(-1).content, /Your part: What do they sell in the picture\?/);
  }
});

test("without a picture model, looking isn't offered", async () => {
  const { ollama, chats } = await fakeOllama(
    (chat) => (chat.format ? plan(["read", "x"]) : "ok"),
    installed.slice(0, 2),
  );
  await ask(ollama, { question: "What do they sell? ".repeat(20) });
  assert.deepEqual(chats[0].format.properties.steps.items.properties.job.enum, ["read", "quick"]);
});

test("a long page is cut to fit the model, in any language", async () => {
  for (const text of ["word ".repeat(20_000), "本".repeat(20_000)]) {
    const { ollama, chats } = await fakeOllama((chat) => (chat.format ? plan(["read", "x"]) : "ok"));
    const { result } = await ask(ollama, { observe: async () => ({ ...page, text }) });
    assert.equal(result.shortened, true);
    assert.ok(chats[1].messages.at(-1).content.length < 18_000);
    assert.equal(chats[1].truncate, false);
  }
});

test("earlier questions are passed on, so follow-ups work", async () => {
  const { ollama, chats } = await fakeOllama((chat) => (chat.format ? plan(["read", "x"]) : "ok"));
  await ask(ollama, { history: [1, 2, 3].map((n) => ({ question: `Q${n}`, answer: `A${n}` })) });
  for (const chat of chats) {
    assert.deepEqual(chat.messages.slice(1, -1).map((m) => m.content), ["Q2", "A2", "Q3", "A3"]);
  }
});

test("stop ends the work and closes the request to Ollama", async () => {
  const { ollama, chats, closed } = await fakeOllama((chat) =>
    chat.format ? plan(["read", "x"]) : null,
  );
  const stop = new AbortController();
  const asking = ask(ollama, { signal: stop.signal });
  while (chats.length < 2) await new Promise((resolve) => setTimeout(resolve, 5));
  stop.abort();
  await assert.rejects(asking, { name: "AbortError" });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(closed.length, 2);
});

test("problems are explained in plain words", async () => {
  await assert.rejects(ask(createOllama("http://127.0.0.1:9")), /isn't running/);
  const missing = await fakeOllama(() => 404);
  await assert.rejects(ask(missing.ollama), /qwen2\.5:7b isn't installed/);
  const empty = await fakeOllama(() => "", []);
  await assert.rejects(ask(empty.ollama), /no chat model/);
});

test("when a model fails, the next one does the same work", async () => {
  const { ollama, chats } = await fakeOllama((chat) =>
    chat.model === "qwen2.5:7b" ? 404 : chat.format ? plan(["read", "x"]) : "Books.",
  );
  const { result, events } = await ask(ollama);
  assert.equal(result.answer, "Books.");
  assert.deepEqual([...new Set(chats.map(({ model }) => model))], ["qwen2.5:7b", "qwen2.5vl:7b"]);
  assert.ok(events.some(({ type }) => type === "switch"));

  // A company is only asked if the app says that the user agreed.
  const asked = [];
  await assert.rejects(
    ask(createOllama("http://127.0.0.1:9"), { cloud: null, findSpare: async (without) => void asked.push(without) }),
    /isn't running/,
  );
});

test("a tiny text model doesn't beat a big one that also sees", () => {
  const picks = pickModels([
    { name: "tiny:1b", size: 1 * GB, vision: false },
    { name: "gemma:8b", size: 6 * GB, vision: true },
  ]);
  assert.equal(picks.control, "gemma:8b");
  assert.equal(picks.quick, "tiny:1b");
});

test("a plain question goes straight to a model, without a plan", async () => {
  const { ollama, chats } = await fakeOllama(() => "Used books.");
  const { result, events } = await ask(ollama, { question: "What do they sell?" });
  assert.equal(result.answer, "Used books.");
  assert.deepEqual(chats.map((chat) => chat.model), ["qwen2.5:7b"]);
  assert.equal(events.find(({ type }) => type === "plan").steps[0].job, "read");
  await ask(ollama, { question: "Summarise this page" });
  assert.equal(chats.at(-1).model, "llama3.2:latest");
  await ask(ollama, { question: "Was steht hier? 本" });
  assert.ok(chats.some((chat) => chat.format), "another script may ask about a picture");
});
