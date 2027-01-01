// Run with "npm test". What an agent may do about the models.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createAgentModels } = require("../apps/desktop/electron/agent-models.cjs");
const { createPolicy } = require("../apps/desktop/electron/policy.cjs");

function start({ cloudOn = true, rules = {}, downloading = false } = {}) {
  const did = [];
  const searched = [];
  const online = [{ ref: "groq::big", label: "big", provider: "Groq", vision: false, free: false }];
  const models = createAgentModels({
    goal: "Find a model for Hindi",
    ollama: { listModels: async () => [{ name: "small:7b", size: 4e9, vision: false }] },
    cloud: cloudOn
      ? { listModels: async () => online, findModel: async (ref) => online.find((model) => model.ref === ref) ?? null }
      : null,
    providers: ["groq"],
    choices: {},
    policy: createPolicy({ goal: "", startUrl: "", onlyNamedSites: false, askEveryTime: false, rules, agentsOff: [] }),
    search: async (words) => {
      searched.push(words);
      return [{ id: "lab/hindi-GGUF" }];
    },
    versionsOf: async (id) => ({
      versions: [{ tag: "Q4_K_M", size: id.includes("huge") ? 40e9 : 4e9, fits: !id.includes("huge") }],
      best: "Q4_K_M",
      vision: false,
    }),
    isDownloading: () => downloading,
    download: (...args) => did.push(["download", ...args]),
    choose: (...args) => did.push(["choose", ...args]),
  });
  return { models, did, searched };
}
const set = (model, job = "read") => ({ action: "set_model", job, model });
const add = (model, job = "read") => ({ action: "add_model", job, model });

test("finds models, and only looks online for the user's words and model names", async () => {
  const { models, searched } = start();
  const { forModel } = await models.perform({ action: "find_models", text: "hindi qwen3 Account 88213" }, 1_000);
  assert.deepEqual(searched, ["hindi qwen3"]);
  for (const name of ["small:7b", "groq::big", "lab/hindi-GGUF"]) assert.match(forModel, new RegExp(name));
});

test("a model on this laptop is fine, a cloud model asks", async () => {
  const { models, did } = start();
  assert.equal((await models.check(set("small:7b"))).verdict, "allow");
  const online = await models.check(set("groq::big"));
  assert.equal(online.verdict, "ask");
  assert.deepEqual(online.fields.at(-1), { label: "To", value: "big, Groq" });
  assert.equal((await models.check(set("made-up"))).verdict, "never");
  assert.equal((await models.check(set("small:7b", "look"))).verdict, "never");
  await models.perform(set("small:7b"));
  assert.deepEqual(did, [["choose", "read", "small:7b"]]);
  assert.equal((await start({ cloudOn: false }).models.check(set("groq::big"))).verdict, "never");
  assert.equal((await start({ rules: { "Orchestrator/Change models": "never" } }).models.check(set("small:7b"))).verdict, "never");
});

test("a download always asks, and has to fit", async () => {
  const { models, did } = start();
  const step = add("lab/hindi-GGUF");
  const { verdict, fields } = await models.check(step);
  assert.equal(verdict, "ask");
  assert.deepEqual(fields[1], { label: "Size", value: "4.0 GB" });
  await models.perform(step);
  assert.deepEqual(did, [["download", "lab/hindi-GGUF", "Q4_K_M", "read"]]);
  assert.equal((await models.check(add("lab/huge-GGUF"))).verdict, "never");
  assert.equal((await start({ downloading: true }).models.check(add("lab/hindi-GGUF"))).verdict, "never");
});
