// Starts a pretend Ollama. Nothing on this computer is started.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createOllama } = require("../apps/desktop/electron/ollama.cjs");
const { createOllamaStarter } = require("../apps/desktop/electron/start-ollama.cjs");

const FOLDER = "C:\\Users\\sam\\AppData\\Local\\Programs\\Ollama";
function setUp({ files = ["ollama app.exe", "ollama.exe"], upAfter = 2_000, ...more } = {}) {
  const world = { time: 0, started: [], fails: false };
  const starter = createOllamaStarter({
    platform: "win32", env: { LOCALAPPDATA: "C:\\Users\\sam\\AppData\\Local" },
    exists: (file) => files.some((name) => file === `${FOLDER}\\${name}`),
    spawn: (file, args, options) => {
      world.started.push({ file, args, options, at: world.time });
      return { on: (_name, tell) => world.fails && tell(new Error("no")), unref: () => {} };
    },
    isUp: async () => world.started.length > 0 && world.time - world.started.at(-1).at >= upAfter,
    sleep: async (ms) => void (world.time += ms), now: () => world.time, ...more,
  });
  return { world, starter };
}

test("starts the installed app, quietly and only once", async () => {
  const { world, starter } = setUp();
  assert.deepEqual(await Promise.all([starter.ready(), starter.ready()]), [true, true]);
  assert.equal(world.started.length, 1);
  const [{ file, args, options }] = world.started;
  assert.deepEqual([file, args], [`${FOLDER}\\ollama app.exe`, []]);
  assert.deepEqual([options.shell, options.detached, options.windowsHide, options.stdio], [false, true, true, "ignore"]);
});

test("without the app it starts the server", async () => {
  const { world, starter } = setUp({ files: ["ollama.exe"] });
  assert.ok(await starter.ready());
  assert.deepEqual(world.started[0].args, ["serve"]);
});

test("leaves it alone when it runs, is switched off, isn't installed, or on other systems", async () => {
  for (const [more, up] of [[{ isUp: async () => true }, true], [{ isOn: async () => false }, false], [{ files: [] }, false], [{ platform: "darwin" }, false], [{ platform: "linux" }, false], [{ env: {} }, false], [{ env: { LOCALAPPDATA: "here" } }, false]]) {
    const { world, starter } = setUp(more);
    assert.equal(await starter.ready(), up);
    assert.equal(world.started.length, 0);
  }
});

test("gives up after half a minute, and tries again only minutes later", async () => {
  const { world, starter } = setUp({ upAfter: Infinity });
  assert.equal(await starter.ready(), false);
  assert.ok(world.time >= 30_000 && world.time < 32_000);
  assert.equal(await starter.begin(), false);
  world.time += 300_000;
  assert.equal(await starter.begin(), true);
  assert.equal(world.started.length, 2);
});

test("an app that can't be started doesn't keep anyone waiting", async () => {
  const { world, starter } = setUp({ upAfter: Infinity });
  world.fails = true;
  assert.equal(await starter.ready(), false);
  assert.ok(world.time < 2_000);
});

test("a question to Ollama waits for it, and a stop ends the wait", async () => {
  let asked = 0;
  const nobody = "http://127.0.0.1:9";
  await assert.rejects(createOllama(nobody, { wake: async () => ++asked > 0 }).listModels(), /isn't running/);
  assert.equal(asked, 1);
  const stop = new AbortController();
  const waiting = createOllama(nobody, { wake: () => new Promise(() => {}) }).chat?.({ model: "a", messages: [], signal: stop.signal });
  if (waiting) {
    setTimeout(() => stop.abort(new Error("stopped")), 50);
    await assert.rejects(waiting, /stopped/);
  }
});
