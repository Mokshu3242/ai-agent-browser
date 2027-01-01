// What an agent can do about the models: look for them, pick another one for a job,
// and add one from Hugging Face. It never sees or changes API keys.

const { fence, fitText } = require("./assistant.cjs");

const JOB_NAMES = { control: "Control", read: "Reading", quick: "Quick jobs", look: "Looking" };
const GB = 1e9;
const EACH = 8;
// Only these and the user's own words are searched for online. Anything else could
// be something the agent read on a page.
const MODEL_WORDS =
  /^(llama|qwen|gemma|mistral|ministral|phi|deepseek|gpt-oss|granite|smollm|olmo|glm|coder?|coding|vision|vl|math|reasoning|instruct|chat|small|mini|\d{1,3}b)[0-9.]{0,4}$/;
const sizeOf = (bytes) => `${(bytes / GB).toFixed(1)} GB`;

/**
 * @param {object} input
 * @param {string} input.goal What the user asked for.
 * @param {ReturnType<import("./ollama.cjs").createOllama>} input.ollama
 * @param {object | null} input.cloud Null when the user keeps everything on this laptop.
 * @param {string[]} input.providers The ids of all cloud providers.
 * @param {Record<string, string>} input.choices What the user set for each job.
 * @param {ReturnType<import("./policy.cjs").createPolicy>} input.policy
 * @param {(words: string) => Promise<object[]>} input.search
 * @param {(id: string) => Promise<object>} input.versionsOf
 * @param {() => boolean} input.isDownloading
 * @param {(id: string, tag: string, job: string) => void} input.download Uses the model for the job once it is there.
 * @param {(job: string, model: string) => void} input.choose
 */
function createAgentModels({
  goal,
  ollama,
  cloud,
  providers,
  choices,
  policy,
  search,
  versionsOf,
  isDownloading,
  download,
  choose,
}) {
  const never = (why) => ({ verdict: "never", why });
  const installed = () => ollama.listModels().catch(() => []);

  async function find(text) {
    const words = text.toLowerCase().match(/[a-z0-9][a-z0-9.-]*/g)?.slice(0, 6) ?? [];
    const asked = new Set(goal.toLowerCase().match(/[a-z0-9][a-z0-9.-]*/g));
    const harmless = words.filter((word) => asked.has(word) || MODEL_WORDS.test(word));
    const matches = (name) => words.some((word) => name.toLowerCase().includes(word));
    const best = (all, nameOf) => {
      const fitting = all.filter((item) => matches(nameOf(item)));
      return (fitting.length > 0 ? fitting : all).slice(0, EACH);
    };
    const [here, online, more] = await Promise.all([
      installed(),
      cloud ? Promise.all(providers.map((id) => cloud.listModels(id).catch(() => []))) : [],
      harmless.length > 0 ? search(harmless.join(" ").slice(0, 60)).catch(() => []) : [],
    ]);
    const sees = ({ vision }) => (vision ? ", sees pictures" : "");
    const now = Object.entries(JOB_NAMES).map(([job, name]) => `Job "${job}" (${name}) uses ${choices[job] || "a model the app picks"}`);
    const lines = [
      ...now,
      ...best(here, ({ name }) => name).map((model) => `On this laptop: ${model.name}, ${sizeOf(model.size)}${sees(model)}`),
      ...best(online.flat(), ({ ref }) => ref).map((model) => `Cloud: ${model.ref}${model.free ? ", free" : ""}${sees(model)}`),
      ...more.slice(0, EACH).map(({ id }) => `Can be added: ${id}`),
    ];
    return { count: lines.length - now.length, text: lines.join("\n") };
  }

  async function check(step) {
    if (step.action === "find_models") return { verdict: "allow" };
    if (!Object.hasOwn(JOB_NAMES, step.job)) return never("The job is control, read, quick or look.");
    const job = { label: "For", value: JOB_NAMES[step.job] };

    if (step.action === "set_model") {
      const local = (await installed()).find(({ name }) => name === step.model);
      const online = local || !cloud ? null : await cloud.findModel(step.model).catch(() => null);
      const model = local ?? online;
      if (!model) return never("There is no such model here. Use find_models and copy the full name.");
      if (step.job === "look" && !model.vision) return never("That model can't see pictures.");
      return {
        ...policy.setModel({ cloud: online !== null }),
        title: "Change the model?",
        fields: [
          job,
          { label: "From", value: choices[step.job] || "Picked by the app" },
          { label: "To", value: online ? `${online.label}, ${online.provider}` : local.name },
        ],
      };
    }

    if (step.action === "add_model") {
      if (isDownloading()) return never("Another model is still downloading.");
      const { versions, best, vision } = await versionsOf(step.model);
      const version = versions.find(({ tag, fits }) => tag === best && fits);
      if (!version) return never("No version of this model fits this laptop.");
      if (step.job === "look" && !vision) return never("That model can't see pictures.");
      if ((await installed()).some(({ name }) => name === `hf.co/${step.model}:${best}`)) {
        return never(`It is already here. Use set_model with hf.co/${step.model}:${best}.`);
      }
      step.tag = best;
      return {
        ...policy.addModel(),
        title: "Download this model?",
        url: `https://huggingface.co/${step.model}`,
        fields: [{ label: "Model", value: step.model }, { label: "Size", value: sizeOf(version.size) }, job],
      };
    }
    return never("That isn't one of the actions.");
  }

  async function perform(step, maxTokens) {
    switch (step.action) {
      case "find_models": {
        const { count, text } = await find(step.text);
        return { forModel: `Models:\n${fence("models", fitText(text, maxTokens).text)}`, shown: `Found ${count}` };
      }
      case "set_model":
        choose(step.job, step.model);
        choices[step.job] = step.model;
        return "Changed. It counts from the next task";
      case "add_model":
        download(step.model, step.tag, step.job);
        return "The download started. It goes on by itself, and the job uses the model once it is there";
    }
  }

  return { check, perform };
}

module.exports = { createAgentModels, JOB_NAMES };
