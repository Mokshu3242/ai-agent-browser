// Finding and downloading models, and signing in, against stand-in servers.
const assert = require("node:assert/strict");
const http = require("node:http");
const { test } = require("node:test");
const { listVersions, searchModels } = require("../apps/desktop/electron/huggingface.cjs");
const { createOllama, pickModels } = require("../apps/desktop/electron/ollama.cjs");
const { createSignIn } = require("../apps/desktop/electron/signin.cjs");

/** Answers fetch calls from a function. Returns what was asked. */
function fakeFetch(t, answer) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    const call = { url: new URL(url), options, form: new URLSearchParams(options.body) };
    calls.push(call);
    const { status = 200, ...json } = { ...answer(call) };
    return new Response(JSON.stringify(json.list ?? json), { status });
  });
  return calls;
}

test("search only lists public chat models, and sends no login", async (t) => {
  const calls = fakeFetch(t, () => ({
    list: [
      { id: "a/chat-GGUF", gated: false, downloads: 9, pipeline_tag: "text-generation" },
      { id: "a/plain-GGUF", gated: false, downloads: 8 },
      { id: "a/locked-GGUF", gated: "manual", downloads: 7 },
      { id: "a/painter-GGUF", gated: false, downloads: 6, pipeline_tag: "text-to-image" },
      { id: "a/b/../c", gated: false, downloads: 5 },
    ],
  }));
  assert.deepEqual(
    (await searchModels("my words&x=1")).map(({ id }) => id),
    ["a/chat-GGUF", "a/plain-GGUF"],
  );
  assert.equal(calls[0].url.origin, "https://huggingface.co");
  assert.equal(calls[0].url.searchParams.get("search"), "my words&x=1");
  assert.equal(calls[0].options.headers, undefined);
});

test("versions leave out split files, and suggest one that fits", async (t) => {
  const file = (path, gb) => ({ type: "file", path, size: gb * 1e9 });
  fakeFetch(t, () => ({
    list: [
      file("README.md", 0),
      file("m-Q8_0.gguf", 8),
      file("m-Q4_K_M.gguf", 4.5),
      file("m-UD-Q5_K_XL.gguf", 5.5),
      file("m-BF16-00001-of-00002.gguf", 9),
      file("mmproj-F16.gguf", 0.8),
      file("mmproj-F32.gguf", 1.6),
      { type: "directory", path: "BF16", size: 0 },
    ],
  }));
  const { versions, best, vision } = await listVersions("a/m-GGUF");
  assert.deepEqual(
    versions.map(({ tag, fits }) => [tag, fits]),
    [["Q4_K_M", true], ["UD-Q5_K_XL", true], ["Q8_0", false]],
  );
  assert.equal(best, "Q4_K_M");
  assert.equal(vision, true);
  assert.ok(Math.abs(versions[0].size - 5.3e9) < 1e6);
  await assert.rejects(listVersions("../../api/whoami"), /isn't a model name/);
});

test("two files with the same squeeze are told apart by their file names", async (t) => {
  fakeFetch(t, () => ({
    list: ["x-Q4_0.gguf", "y-Q4_0.gguf"].map((path) => ({ type: "file", path, size: 1e9 })),
  }));
  const { versions } = await listVersions("a/two");
  assert.deepEqual(versions.map(({ tag }) => tag).sort(), ["x-Q4_0.gguf", "y-Q4_0.gguf"]);
});

async function withOllama(lines, work) {
  let closed = false;
  const server = http.createServer(async (request, response) => {
    response.on("close", () => (closed = !response.writableEnded));
    for (const line of lines) response.write(`${JSON.stringify(line)}\n`);
    if (lines.at(-1).status === "success" || lines.at(-1).error) response.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await work(createOllama(`http://127.0.0.1:${server.address().port}`), () => closed);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test("a download adds up all its files", () =>
  withOllama(
    [
      { status: "pulling manifest" },
      { status: "pulling a", digest: "a", total: 100, completed: 40 },
      { status: "pulling b", digest: "b", total: 10 },
      { status: "pulling a", digest: "a", total: 100, completed: 100 },
      { status: "success" },
    ],
    async (ollama) => {
      const seen = [];
      await ollama.pull("hf.co/a/b:Q4", {
        signal: new AbortController().signal,
        onProgress: (part) => seen.push(part),
      });
      assert.deepEqual(seen.at(-1), { done: 100, total: 110 });
    },
  ));

test("a failed download says why, and stop closes the connection", async () => {
  await withOllama([{ error: "blocked redirect to a different host" }], (ollama) =>
    assert.rejects(
      ollama.pull("x", { signal: new AbortController().signal, onProgress() {} }),
      /Update Ollama/,
    ),
  );
  await withOllama([{ status: "pulling a", digest: "a", total: 9 }], async (ollama, closed) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new Error("stopped")), 100);
    await assert.rejects(ollama.pull("x", { signal: stop.signal, onProgress() {} }), /stopped/);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(closed(), true);
  });
});

test("Automatic doesn't switch to a model just because it was downloaded", () => {
  const model = (name, size) => ({ name, size, vision: false });
  const picks = pickModels([model("qwen2.5:7b", 4.7e9), model("hf.co/a/big:Q4_K_M", 6e9)]);
  assert.equal(picks.read, "qwen2.5:7b");
  assert.equal(pickModels([model("hf.co/a/big:Q4_K_M", 6e9)]).read, "hf.co/a/big:Q4_K_M");
});

function memoryStore() {
  const entries = {};
  return {
    entries,
    get: async (id) => entries[id] ?? null,
    set: async (id, login) => (entries[id] = login),
    remove: async (id) => delete entries[id],
  };
}
const start = {
  device_code: "secret-device",
  user_code: "ABCD-1234",
  verification_uri: "https://huggingface.co/oauth/device",
  interval: 5,
  expires_in: 900,
};
const signal = () => new AbortController().signal;

test("signs in with a code, then works like a key", async (t) => {
  let tries = 0;
  const calls = fakeFetch(t, ({ url }) => {
    if (url.pathname === "/oauth/device") return start;
    if (url.pathname === "/oauth/revoke") return {};
    if (tries++ < 2) return { status: 400, error: "authorization_pending" };
    return { access_token: "hf_oauth_1", refresh_token: "r1", expires_in: 30 * 86400 };
  });
  const store = memoryStore();
  const keys = createSignIn(store, { clientId: "app", tick: 1 });
  const shown = [];
  await keys.signIn({ signal: signal(), onCode: (code) => shown.push(code) });
  assert.deepEqual(shown, [{ code: "ABCD-1234", page: start.verification_uri }]);
  assert.deepEqual(await keys.get("huggingface"), { key: "hf_oauth_1", signedIn: true });
  assert.equal(calls[0].form.get("client_id"), "app");
  assert.match(calls[0].form.get("scope"), /inference-api/);

  await keys.remove("huggingface");
  assert.equal(await keys.get("huggingface"), null);
  assert.equal(calls.at(-1).form.get("token"), "r1");
});

test("won't open a sign-in page on another site", async (t) => {
  fakeFetch(t, () => ({ ...start, verification_uri: "https://huggingface.co.evil.example/" }));
  const keys = createSignIn(memoryStore(), { clientId: "app", tick: 1 });
  const opened = [];
  await assert.rejects(
    keys.signIn({ signal: signal(), onCode: (code) => opened.push(code) }),
    /didn't start/,
  );
  assert.deepEqual(opened, []);
});

test("a no, a stop and an old code all end the sign-in", async (t) => {
  let reply = { status: 400, error: "access_denied" };
  fakeFetch(t, ({ url }) => (url.pathname === "/oauth/device" ? { ...start, expires_in: 0.2 } : reply));
  const keys = createSignIn(memoryStore(), { clientId: "app", tick: 1 });
  await assert.rejects(keys.signIn({ signal: signal(), onCode() {} }), /said no/);
  reply = { status: 400, error: "authorization_pending" };
  await assert.rejects(keys.signIn({ signal: signal(), onCode() {} }), /ran out/);
  const stop = new AbortController();
  const work = keys.signIn({ signal: stop.signal, onCode: () => stop.abort(new Error("stopped")) });
  await assert.rejects(work, /stopped/);
});

test("renews a sign-in once, and forgets it when it was taken back", async (t) => {
  const saved = (expires) => ({ key: JSON.stringify({ access: "old", refresh: "r1", expires }) });
  let reply = { access_token: "new", refresh_token: "r2", expires_in: 30 * 86400 };
  const calls = fakeFetch(t, () => reply);
  const store = memoryStore();
  const keys = createSignIn(store, { clientId: "app" });

  store.entries.huggingface = saved(Date.now() + 1000);
  const [a, b] = await Promise.all([keys.get("huggingface"), keys.get("huggingface")]);
  assert.deepEqual([a.key, b.key, calls.length], ["new", "new", 1]);
  assert.equal(JSON.parse(store.entries.huggingface.key).refresh, "r2");

  store.entries.huggingface = saved(Date.now() + 1000);
  reply = { status: 503 };
  assert.equal((await keys.get("huggingface")).key, "old");
  reply = { status: 400, error: "invalid_grant" };
  assert.equal(await keys.get("huggingface"), null);
  assert.equal(store.entries.huggingface, undefined);

  store.entries.huggingface = { key: "hf_pasted" };
  assert.equal((await keys.get("huggingface")).key, "hf_pasted");
});
