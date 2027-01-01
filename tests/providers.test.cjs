// Checks cloud providers with stand-in servers. No real key or provider is used.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { afterEach, test } = require("node:test");
const { askAboutPage } = require("../apps/desktop/electron/assistant.cjs");
const { createKeyStore } = require("../apps/desktop/electron/keys.cjs");
const { createCloud, PROVIDERS } = require("../apps/desktop/electron/providers.cjs");

const KEY = "sk-secret-123456";
const ACCOUNT = "0123456789abcdef0123456789abcdef";
const live = [{ status: "live" }];
const kinds = (...input) => ({ input_modalities: input, output_modalities: ["text"] });

const lists = {
  cloudflare: {
    result: [
      { name: "@cf/google/gemma-4", properties: [{ property_id: "vision", value: "true" }] },
      { name: "@cf/openai/gpt-oss-20b", properties: [] },
      { name: "@cf/meta/llama-guard-3-8b" },
    ],
  },
  groq: { data: [{ id: "openai/gpt-oss-20b" }, { id: "qwen/qwen3.8-27b" }, { id: "whisper-large" }, { id: "groq/compound" }] },
  gemini: { data: [{ id: "models/gemini-3.8-flash" }, { id: "models/gemini-embedding-1" }, { id: "models/veo-4" }] },
  openrouter: {
    data: [
      { id: "a/paid", architecture: kinds("text", "image") },
      { id: "z/open:free", architecture: kinds("text") },
      { id: "b/draws", architecture: { input_modalities: ["text"], output_modalities: ["image"] } },
    ],
  },
  huggingface: {
    data: [
      { id: "org/up", architecture: kinds("text"), providers: live },
      { id: "org/down", architecture: kinds("text"), providers: [{ status: "error" }] },
    ],
  },
  openai: { data: [{ id: "gpt-6-luna" }, { id: "gpt-3.5-turbo" }, { id: "gpt-image-2" }, { id: "text-embedding-3-small" }] },
  claude: {
    data: [
      { id: "claude-haiku-5-5", display_name: "Claude Haiku 5.5", capabilities: { image_input: { supported: true }, effort: { low: { supported: true } } } },
      { id: "claude-old", display_name: "Claude Old", capabilities: null },
    ],
  },
};

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const events = (...parts) => parts.map((part) => `data: ${JSON.stringify(part)}\r\n\r\n`).join("");
const openAiAnswer = (text) =>
  `: hello\n\n${events(
    ...text.match(/.{1,5}/gs).map((content) => ({ choices: [{ delta: { content } }] })),
    { choices: [{ delta: {}, finish_reason: "stop" }] },
  )}data: [DONE]\n\n`;
const claudeAnswer = (text) =>
  events(
    { type: "message_start", message: {} },
    { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hmm" } },
    { type: "content_block_delta", delta: { type: "text_delta", text } },
    { type: "message_delta", delta: { stop_reason: "end_turn" } },
  );

/** Takes the place of the internet. Splits answers into odd pieces, like a real network. */
function internet(reply) {
  const sent = [];
  globalThis.fetch = async (url, options) => {
    const { host, pathname } = new URL(url);
    const id = Object.keys(PROVIDERS).find((item) => url.startsWith(PROVIDERS[item].base(ACCOUNT)));
    const body = options.body && JSON.parse(options.body);
    sent.push({ url, id, host, pathname, body, headers: options.headers, redirect: options.redirect });
    const answer = reply?.({ id, url, body, options });
    if (answer instanceof Response) return answer;
    if (!body) return Response.json(id ? lists[id] : {});
    const bytes = new TextEncoder().encode(answer);
    return new Response(
      new ReadableStream({
        start(controller) {
          for (let at = 0; at < bytes.length; at += 11) controller.enqueue(bytes.slice(at, at + 11));
          controller.close();
        },
      }),
    );
  };
  return sent;
}

const keys = { get: async (id) => (PROVIDERS[id] ? { key: KEY, account: ACCOUNT } : null) };
const request = (model, extra) => ({
  model,
  messages: [
    { role: "system", content: "RULES" },
    { role: "user", content: "QUESTION", images: ["UElD"] },
  ],
  maxTokens: 700,
  signal: new AbortController().signal,
  ...extra,
});

test("lists only the chat models of each provider, free ones first", async () => {
  internet();
  const cloud = createCloud(keys);
  const names = {};
  for (const id of Object.keys(PROVIDERS)) {
    names[id] = (await cloud.listModels(id)).map(
      (model) => model.ref.slice(id.length + 2) + (model.vision ? "+vision" : ""),
    );
  }
  assert.deepEqual(names, {
    cloudflare: ["@cf/google/gemma-4+vision", "@cf/openai/gpt-oss-20b"],
    groq: ["openai/gpt-oss-20b", "qwen/qwen3.8-27b+vision"],
    gemini: ["gemini-3.8-flash+vision"],
    openrouter: ["z/open:free", "a/paid+vision"],
    huggingface: ["org/up"],
    openai: ["gpt-3.5-turbo", "gpt-6-luna+vision"],
    claude: ["claude-haiku-5-5+vision", "claude-old"],
  });
});

test("every provider gets a request it understands, and the key only goes there", async () => {
  const sent = internet(({ id, body }) =>
    body ? (id === "claude" ? claudeAnswer : openAiAnswer)("Used books, déjà vu.") : undefined,
  );
  const cloud = createCloud(keys);

  for (const id of Object.keys(PROVIDERS)) {
    const [model] = (await cloud.listModels(id)).filter((item) => item.vision).concat(await cloud.listModels(id));
    let streamed = "";
    const answer = await cloud.chat(request(model, { onText: (text) => (streamed += text) }));
    assert.equal(answer, "Used books, déjà vu.");
    assert.equal(streamed, answer);

    const { body, headers, url } = sent.at(-1);
    assert.match(url, /\/(chat\/completions|messages)$/);
    assert.equal(body.model, model.ref.split("::")[1]);
    assert.equal(body.temperature, undefined);
    assert.ok(!url.includes(KEY));
    if (id === "claude") {
      assert.equal(headers["x-api-key"], KEY);
      assert.equal(body.system, "RULES");
      assert.equal(body.messages[0].content[0].source.data, "UElD");
      assert.deepEqual(body.output_config, { effort: "low" });
    } else {
      assert.equal(headers.authorization, `Bearer ${KEY}`);
      assert.equal(body.messages[1].content[1].image_url.url, "data:image/jpeg;base64,UElD");
    }
    assert.ok((body.max_tokens ?? body.max_completion_tokens) > 700);
  }
  assert.ok(sent.every(({ redirect }) => redirect === "error"));
  assert.ok(sent.every(({ url }) => url.startsWith("https://")));
});

test("a plan is found even when the model wraps it in other text", async () => {
  internet(({ body }) => (body ? openAiAnswer('Sure!\n```json\n{"steps":[]}\n```') : undefined));
  const cloud = createCloud(keys);
  const [model] = await cloud.listModels("groq");
  assert.equal(await cloud.chat(request(model, { format: { type: "object" } })), '{"steps":[]}');
});

test("a public model list doesn't make a wrong key look right", async () => {
  internet(({ url }) =>
    /whoami|\/key$/.test(url) ? Response.json({ error: "no" }, { status: 401 }) : undefined,
  );
  const cloud = createCloud(keys);
  for (const id of ["openrouter", "huggingface"]) {
    await assert.rejects(cloud.check(id, { key: "wrong-key" }), /didn't accept the API key/);
  }
});

test("problems are explained in plain words and never show the key", async () => {
  const cases = [
    [400, [{ error: { message: "Please pass a valid API key" } }], /didn't accept the API key/],
    [402, {}, /no credit left/],
    [403, {}, /didn't allow this/],
    [413, {}, /too big for your/],
    [429, {}, /limit\. Try again in 8 seconds/],
    [500, { errors: [{ message: `bad ${KEY}` }] }, /had a problem: bad \*\*\*$/],
  ];
  for (const [status, json, expected] of cases) {
    internet(({ body }) =>
      body ? Response.json(json, { status, headers: { "retry-after": "7.4" } }) : undefined,
    );
    const cloud = createCloud(keys, { wait: async () => {} });
    const [model] = await cloud.listModels("gemini");
    await assert.rejects(cloud.chat(request(model)), expected);
  }

  const streams = [
    [events({ choices: [{ delta: { content: "Half" } }] }), /stopped before it finished/],
    [events({ choices: [{ delta: {}, finish_reason: "length" }] }), /stopped before it finished/],
    [events({ choices: [{ delta: {}, finish_reason: "content_filter" }] }), /declined/],
    [events({ error: { message: "overloaded" } }), /overloaded/],
    ["data: {broken\n\n", /connection to Gemini broke/],
  ];
  for (const [stream, expected] of streams) {
    internet(({ body }) => (body ? stream : undefined));
    const cloud = createCloud(keys);
    const [model] = await cloud.listModels("gemini");
    await assert.rejects(cloud.chat(request(model)), expected);
  }
});

// Questions that mix local and cloud models

const page = {
  title: "Corner Bookshop",
  url: "https://shop.example/",
  text: "PAGE-TEXT We sell used books.",
  screenshot: "data:image/jpeg;base64,UElDVFVSRQ==",
  truncated: { text: false, elements: false },
};
const plan = (...jobs) => JSON.stringify({ steps: jobs.map((job) => ({ job, task: `Do ${job}` })) });

async function ask({ jobs = ["read"], choices, allow = true, local = true, cloud = true }) {
  const ollamaChats = [];
  const ollama = {
    async listModels() {
      if (!local) throw new Error("Ollama isn't running. Start it and try again.");
      return [
        { name: "text:7b", size: 4e9, vision: false },
        { name: "eyes:7b", size: 5e9, vision: true },
      ];
    },
    async chat(chat) {
      ollamaChats.push(chat);
      return chat.format ? plan(...jobs) : "local answer";
    },
  };
  const sent = internet(({ body }) => {
    if (!body) return undefined;
    return openAiAnswer(JSON.stringify(body).includes("JSON schema") ? plan(...jobs) : "cloud answer");
  });
  const asked = [];
  const shown = [];
  const result = await askAboutPage({
    ollama,
    cloud: cloud ? createCloud(keys) : null,
    question: "What do they sell in the picture?",
    history: [],
    choices,
    observe: async () => page,
    confirm: async (providers) => {
      asked.push({ names: providers.map(({ name }) => name), before: sent.filter(({ body }) => body).length });
      return allow;
    },
    signal: new AbortController().signal,
    onEvent: (event) => shown.push(event),
  });
  return { result, asked, shown, ollamaChats, chats: sent.filter(({ body }) => body), sent };
}

const groqText = "groq::openai/gpt-oss-20b";
const groqEyes = "groq::qwen/qwen3.8-27b";
const geminiEyes = "gemini::gemini-3.8-flash";

test("with the cloud off, a cloud choice is ignored and nobody is contacted", async () => {
  const { result, sent, asked } = await ask({
    choices: { control: groqText, read: groqText },
    cloud: false,
  });
  assert.equal(result.answer, "local answer");
  assert.equal(sent.length, 0);
  assert.equal(asked.length, 0);
});

test("asks before the page goes out, and only about who gets it", async () => {
  const { result, asked, shown, chats } = await ask({
    choices: { read: groqText, look: geminiEyes },
    jobs: ["read"],
  });
  assert.equal(result.answer, "cloud answer");
  // Looking isn't in the plan, so Gemini isn't mentioned.
  assert.deepEqual(asked, [{ names: ["Groq"], before: 0 }]);
  assert.equal(chats.length, 1);
  assert.deepEqual(shown[0].control, { model: "text:7b", provider: null });
  assert.equal(shown[0].steps[0].provider, "Groq");
});

test("a cloud control model means asking before the plan, for all it could use", async () => {
  const { asked } = await ask({ choices: { control: groqText, look: geminiEyes } });
  assert.deepEqual(asked, [{ names: ["Groq", "Gemini"], before: 0 }]);
});

test("after a no, nothing is sent and local models do the work", async () => {
  for (const choices of [
    { control: groqText, read: groqText, look: groqEyes },
    { read: groqText, look: groqEyes },
  ]) {
    const { result, chats, ollamaChats } = await ask({ choices, allow: false, jobs: ["read", "look"] });
    assert.equal(chats.length, 0);
    assert.equal(result.answer, "local answer");
    assert.deepEqual(
      ollamaChats.map((chat) => chat.model),
      ["text:7b", "text:7b", "eyes:7b", "text:7b"],
    );
  }
});

test("works without Ollama once a cloud model can read", async () => {
  const { result } = await ask({ choices: { read: groqText }, local: false });
  assert.equal(result.answer, "cloud answer");
  await assert.rejects(ask({ choices: { read: groqText }, local: false, allow: false }), /Nothing was sent/);
  await assert.rejects(ask({ choices: {}, local: false }), /no model for reading/);
  await assert.rejects(ask({ choices: {}, local: false, cloud: false }), /isn't running/);
});

test("a cloud model that can't see pictures isn't used for looking", async () => {
  const { chats, ollamaChats } = await ask({ choices: { look: groqText }, jobs: ["look"] });
  assert.equal(chats.length, 0);
  assert.equal(ollamaChats.at(-1).model, "eyes:7b");
});

test("keys are stored encrypted and can be removed", async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "keys-"));
  const file = path.join(folder, "keys.json");
  const flip = (buffer) => Buffer.from(buffer.map((byte) => byte ^ 90));
  const safeStorage = {
    getSelectedStorageBackend: () => "gnome_libsecret",
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (text) => flip(Buffer.from(text)),
    decryptStringAsync: async (buffer) => ({ result: flip(buffer).toString() }),
  };
  const store = createKeyStore({ file, safeStorage });
  assert.equal(await store.get("groq"), null);

  await Promise.all([
    store.set("groq", { key: KEY }),
    store.set("cloudflare", { key: "another-key", account: ACCOUNT }),
  ]);
  assert.ok(!(await fs.readFile(file, "utf8")).includes(KEY));
  assert.equal((await store.get("groq")).key, KEY);
  assert.deepEqual(await store.get("cloudflare"), { key: "another-key", account: ACCOUNT });

  await store.remove("groq");
  assert.equal(await store.get("groq"), null);
  assert.equal((await store.get("cloudflare")).key, "another-key");

  safeStorage.isAsyncEncryptionAvailable = async () => false;
  await assert.rejects(store.set("groq", { key: KEY }), /wasn't saved/);
  await fs.rm(folder, { recursive: true });
});

test("waits as long as the provider asks, then carries on", async () => {
  let calls = 0;
  let retryAfter = "9.2";
  let busy = 2;
  internet(({ body }) => {
    if (!body) return undefined;
    calls += 1;
    if (calls > busy) return openAiAnswer("Here it is");
    return Response.json({}, { status: 429, headers: { "retry-after": retryAfter } });
  });
  const waits = [];
  const cloud = createCloud(keys, { wait: async (ms) => waits.push(ms) });
  const [model] = await cloud.listModels("gemini");
  const told = [];
  const ask = () => cloud.chat({ ...request(model), onWait: ({ seconds }) => told.push(seconds) });

  assert.match(await ask(), /Here it is/);
  assert.deepEqual(waits, [10_000, 10_000]);
  assert.deepEqual(told, [10, 10]);

  // It gives up after three minutes, and right away when the limit is for the day.
  calls = 0;
  busy = Infinity;
  retryAfter = "100";
  await assert.rejects(ask(), /limit/);
  assert.equal(calls, 2);
  calls = 0;
  retryAfter = "7200";
  await assert.rejects(ask(), /Try again later/);
  assert.equal(calls, 1);
});

test("stop also ends the waiting", async () => {
  internet(({ body }) => (body ? Response.json({}, { status: 429, headers: { "retry-after": "60" } }) : undefined));
  const cloud = createCloud(keys);
  const [model] = await cloud.listModels("gemini");
  const stop = new AbortController();
  await assert.rejects(
    cloud.chat({ ...request(model), format: undefined, signal: stop.signal, onWait: () => setImmediate(() => stop.abort()) }),
    { name: "AbortError" },
  );
});
