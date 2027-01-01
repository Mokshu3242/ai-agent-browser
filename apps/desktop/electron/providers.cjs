// Cloud models the user can add with their own API key. Requests go straight
// to these addresses. A redirect is refused, so a key can't end up elsewhere.

const { setTimeout: sleep } = require("timers/promises");

const LIST_TIMEOUT_MS = 15_000;
const ANSWER_TIMEOUT_MS = 90_000;
const HEAR_TIMEOUT_MS = 30_000;
// Fast and free first. Both use Whisper.
// Free models that can run an agent, for when another company's limit is used up.
const SPARES = {
  groq: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  cloudflare: ["@cf/openai/gpt-oss-120b", "@cf/openai/gpt-oss-20b"],
};
const LISTENERS = ["groq", "cloudflare"];
// Free plans allow a few requests a minute. Waiting is better than giving up, but not for long.
const MAX_WAIT_SECONDS = 180;
const REST_MS = 5 * 60_000;

// Many cloud models think before they answer, and that counts as output.
const THINKING_TOKENS = 4_000;

class ProviderError extends Error {
  /** How long the provider asked to wait, or 0. */
  waitSeconds = 0;
}

/** Gemini writes the time to wait in its answer, such as "retryDelay": "34s". */
function secondsToWait(response, json) {
  const first = Array.isArray(json) ? json[0] : json;
  const details = Array.isArray(first?.error?.details) ? first.error.details : [];
  const written = details.map((item) => parseFloat(item?.retryDelay)).find((seconds) => seconds > 0);
  const seconds = Number(response.headers.get("retry-after")) || written || 0;
  return response.status === 429 && seconds > 0 && seconds <= 120 ? Math.ceil(seconds) : 0;
}

const bearer = (key) => ({ authorization: `Bearer ${key}` });

const openAiList = (json) => json.data;

/**
 * Free first. `pageTokens` is how much of a page one request may carry.
 * Free limits and data rules were checked in December 2026.
 */
const PROVIDERS = {
  cloudflare: {
    name: "Cloudflare",
    about: "Free up to a daily limit. Doesn't train on what you send.",
    keyPage: "https://dash.cloudflare.com/profile/api-tokens",
    needsAccount: true,
    base: (account) => `https://api.cloudflare.com/client/v4/accounts/${account}/ai`,
    list: "/models/search?task=Text%20Generation&per_page=200",
    chat: "/v1/chat/completions",
    hearing: {
      path: "/run/@cf/openai/whisper-large-v3-turbo",
      input: (wav) => ({ body: { audio: Buffer.from(wav).toString("base64") } }),
      read: (json) => json.result?.text,
    },
    pageTokens: 20_000,
    readModels: (json) =>
      json.result
        .filter(({ name }) => !/guard|lora/.test(name))
        .map(({ name, properties = [] }) => ({
          id: name,
          label: name.split("/").at(-1),
          vision:
            name.includes("vision") ||
            properties.some((item) => item.property_id === "vision" && item.value === "true"),
        })),
  },
  groq: {
    name: "Groq",
    about: "Free plan with a small daily limit. Doesn't keep what you send by default.",
    keyPage: "https://console.groq.com/keys",
    base: () => "https://api.groq.com/openai/v1",
    list: "/models",
    chat: "/chat/completions",
    hearing: {
      path: "/audio/transcriptions",
      input(wav) {
        const form = new FormData();
        form.set("model", "whisper-large-v3-turbo");
        form.set("file", new Blob([wav], { type: "audio/wav" }), "voice.wav");
        return { form };
      },
      read: (json) => json.text,
    },
    maxTokensField: "max_completion_tokens",
    // The free plan allows 8,000 tokens a minute, thinking included.
    pageTokens: 3_500,
    thinkingTokens: 1_000,
    extra: (id) => (id.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
    readModels: (json) =>
      openAiList(json)
        // Compound models search the web by themselves, so they are left out.
        .filter(({ id, active }) => active !== false && !/whisper|tts|orpheus|guard|compound/.test(id))
        .map(({ id }) => ({ id, vision: /qwen3\.8|muse-spark|llama-4|vision/.test(id) })),
  },
  gemini: {
    name: "Gemini",
    about: "Some models are free. On the free tier, Google can use your pages and people may read them.",
    keyPage: "https://aistudio.google.com/apikey",
    base: () => "https://generativelanguage.googleapis.com/v1beta/openai",
    list: "/models",
    chat: "/chat/completions",
    pageTokens: 20_000,
    readModels: (json) =>
      openAiList(json)
        .map(({ id }) => id.replace(/^models\//, ""))
        .filter(
          (id) =>
            id.startsWith("gemini-") &&
            !/embedding|image|tts|audio|live|robotics|computer-use/.test(id),
        )
        .map((id) => ({ id, vision: true })),
  },
  openrouter: {
    name: "OpenRouter",
    about: "Has free models with a small daily limit. Passes your request on to other companies.",
    keyPage: "https://openrouter.ai/settings/keys",
    base: () => "https://openrouter.ai/api/v1",
    // The model list is public, so the key needs its own check.
    check: "https://openrouter.ai/api/v1/key",
    list: "/models",
    chat: "/chat/completions",
    pageTokens: 20_000,
    readModels: (json) =>
      openAiList(json)
        .filter(({ architecture }) => architecture.output_modalities.join() === "text")
        .map(({ id, architecture }) => ({
          id,
          vision: architecture.input_modalities.includes("image"),
          free: id.endsWith(":free"),
        })),
  },
  huggingface: {
    name: "Hugging Face",
    about: "Free accounts have to buy credits first. Passes your request on to other companies.",
    keyPage: "https://huggingface.co/settings/tokens",
    base: () => "https://router.huggingface.co/v1",
    check: "https://huggingface.co/api/whoami-v2",
    list: "/models",
    chat: "/chat/completions",
    pageTokens: 20_000,
    readModels: (json) =>
      openAiList(json)
        .filter(({ providers }) => providers.some(({ status }) => status === "live"))
        .map(({ id, architecture, providers }) => ({
          id,
          vision: Boolean(architecture?.input_modalities?.includes("image")),
          free: providers.some(({ is_free: free }) => free === true),
        })),
  },
  openai: {
    name: "ChatGPT (OpenAI)",
    about: "Paid per use, apart from any ChatGPT plan. Doesn't train on what you send by default.",
    keyPage: "https://platform.openai.com/api-keys",
    base: () => "https://api.openai.com/v1",
    list: "/models",
    chat: "/chat/completions",
    maxTokensField: "max_completion_tokens",
    pageTokens: 20_000,
    extra: () => ({ store: false }),
    // OpenAI only lists names, so this goes by how the models are called.
    readModels: (json) =>
      openAiList(json)
        .map(({ id }) => id)
        .filter(
          (id) =>
            /^(gpt-|o\d)/.test(id) &&
            !/audio|realtime|image|tts|transcribe|search|instruct|codex|-pro|deep-research|live/.test(id),
        )
        .map((id) => ({ id, vision: !/^gpt-3|^gpt-4(-\d{4})?$|^o\d-mini/.test(id) })),
  },
  claude: {
    name: "Claude",
    about: "Paid per use, apart from any Claude plan. Doesn't train on what you send by default.",
    keyPage: "https://platform.claude.com/settings/keys",
    base: () => "https://api.anthropic.com/v1",
    headers: (key) => ({ "x-api-key": key, "anthropic-version": "2026-10-21" }),
    list: "/models?limit=1000",
    chat: "/messages",
    pageTokens: 20_000,
    readModels: (json) =>
      json.data.map(({ id, display_name: label, capabilities }) => ({
        id,
        label,
        vision: capabilities?.image_input?.supported === true,
        lowEffort: capabilities?.effort?.low?.supported === true,
      })),
    body: claudeBody,
    readPart: readClaudePart,
  },
};

const formatNote = (format) =>
  `Reply with one JSON object and nothing else. It must match this JSON schema:\n${JSON.stringify(format)}`;

/** The request most providers take. Messages come in the shape Ollama uses. */
function openAiBody({ provider, model, messages, format, maxTokens }) {
  const converted = messages.map(({ role, content, images }) => ({
    role,
    content: images
      ? [
          { type: "text", text: content },
          ...images.map((data) => ({
            type: "image_url",
            image_url: { url: `data:image/jpeg;base64,${data}` },
          })),
        ]
      : content,
  }));
  if (format) converted[0].content += `\n${formatNote(format)}`;
  return {
    model: model.id,
    messages: converted,
    stream: true,
    [provider.maxTokensField ?? "max_tokens"]: maxTokens,
    ...provider.extra?.(model.id),
  };
}

function claudeBody({ model, messages, format, maxTokens }) {
  const [system, ...rest] = messages;
  return {
    model: model.id,
    max_tokens: maxTokens,
    stream: true,
    system: format ? `${system.content}\n${formatNote(format)}` : system.content,
    messages: rest.map(({ role, content, images }) => ({
      role,
      content: images
        ? [
            ...images.map((data) => ({
              type: "image",
              source: { type: "base64", media_type: "image/jpeg", data },
            })),
            { type: "text", text: content },
          ]
        : content,
    })),
    ...(model.lowEffort && { output_config: { effort: "low" } }),
  };
}

function readOpenAiPart(part) {
  const choice = part.choices?.[0];
  return { text: choice?.delta?.content ?? "", end: choice?.finish_reason };
}

function readClaudePart(part) {
  return {
    text: part.delta?.type === "text_delta" ? part.delta.text : "",
    end: part.type === "message_delta" ? part.delta.stop_reason : null,
  };
}

/** Finds the message in any of the error shapes these providers use. */
function errorText(json) {
  const first = Array.isArray(json) ? json[0] : json;
  const found = first?.error?.message ?? first?.errors?.[0]?.message ?? first?.error ?? first?.message;
  return typeof found === "string" ? found.replace(/\s+/g, " ").slice(0, 200) : "";
}

function explain(provider, response, details, seconds) {
  const { name } = provider;
  const { status } = response;
  if (status === 401 || /api key/i.test(details)) return `${name} didn't accept the API key.`;
  if (status === 403 && /\b(paid|plan|upgrade|billing|subscri)/i.test(details)) return `This model needs a paid ${name} plan.`;
  if (status === 403) return `${name} didn't allow this. Check what your key may do.`;
  if (status === 402) return `Your ${name} account has no credit left.`;
  if (status === 413) return `This page is too big for your ${name} plan.`;
  if (status === 429) {
    return seconds > 0
      ? `You reached your ${name} limit. Try again in ${seconds} seconds.`
      : `You reached your ${name} limit. Try again later or pick another model.`;
  }
  return `${name} had a problem: ${details || status}`;
}

/** Ollama names never hold "::", so the two can't be mixed up. */
const toRef = (providerId, modelId) => `${providerId}::${modelId}`;

function splitRef(ref) {
  const at = String(ref).indexOf("::");
  if (at < 0) return null;
  const providerId = ref.slice(0, at);
  return Object.hasOwn(PROVIDERS, providerId) ? { providerId, modelId: ref.slice(at + 2) } : null;
}

/** The JSON object in an answer, in case the model wrapped it in other text. */
const onlyJson = (text) => text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);

/** @param {{ get: (id: string) => Promise<{ key: string, account?: string } | null> }} keys */
function createCloud(keys, { wait = sleep } = {}) {
  /** @type {Map<string, object[]>} */
  const cache = new Map();
  /** Companies whose limit is used up, and until when to leave them alone. */
  const usedUp = new Map();

  async function request(provider, { key, account }, target, { body, form, signal }) {
    const url = target.startsWith("https:") ? target : `${provider.base(account)}${target}`;
    let response;
    try {
      response = await fetch(url, {
        method: body || form ? "POST" : "GET",
        headers: {
          ...(provider.headers ?? bearer)(key),
          ...(body && { "content-type": "application/json" }),
        },
        body: form ?? (body && JSON.stringify(body)),
        redirect: "error",
        signal,
      });
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      throw Object.assign(
        new ProviderError(`${provider.name} can't be reached. Check your internet.`, { cause: error }),
        { isTemporary: true },
      );
    }
    if (response.ok) return response;

    const json = await response.json().catch(() => null);
    const details = errorText(json).replaceAll(key, "***");
    const seconds = secondsToWait(response, json);
    const error = new ProviderError(explain(provider, response, details, seconds));
    error.waitSeconds = seconds;
    // With a bad key, no other model of this provider works either.
    error.isBadKey = response.status === 401 || /api key/i.test(details);
    // Nothing more to get from this provider for now.
    error.isUsedUp = response.status === 429 || response.status === 402;
    error.isTemporary = response.status >= 500;
    throw error;
  }

  async function load(providerId, login) {
    const provider = PROVIDERS[providerId];
    const timeout = new AbortController();
    const timer = setTimeout(
      () => timeout.abort(new ProviderError(`${provider.name} took too long to answer.`)),
      LIST_TIMEOUT_MS,
    );
    const options = { signal: timeout.signal };
    try {
      // A sign-in was checked a moment ago, when it was made.
      if (provider.check && !login.signedIn) await request(provider, login, provider.check, options);
      const response = await request(provider, login, provider.list, options);
      const json = await response.json();
      let models;
      try {
        models = provider.readModels(json);
      } catch (error) {
        throw new ProviderError(`${provider.name} sent a model list this app can't read.`, {
          cause: error,
        });
      }
      return models
        .map((model) => ({
          ...model,
          ref: toRef(providerId, model.id),
          label: model.label ?? model.id,
          free: model.free === true,
          providerId,
          provider: provider.name,
          pageTokens: provider.pageTokens,
        }))
        .sort((a, b) => b.free - a.free || a.label.localeCompare(b.label));
    } finally {
      clearTimeout(timer);
    }
  }

  /** Models of one provider. Empty if there is no key for it. */
  async function listModels(providerId) {
    if (!cache.has(providerId)) {
      const login = await keys.get(providerId);
      if (!login) return [];
      cache.set(providerId, await load(providerId, login));
    }
    return cache.get(providerId);
  }

  async function findModel(ref) {
    const parts = splitRef(ref);
    if (!parts) return null;
    return (await listModels(parts.providerId)).find((model) => model.ref === ref) ?? null;
  }

  /**
   * Runs one chat and returns the whole answer. Takes the same input as Ollama's.
   * Waits when the provider says it is too soon, and tells `onWait` about it.
   */
  async function chat({ onWait, ...input }) {
    let waited = 0;
    for (;;) {
      try {
        return await chatOnce(input);
      } catch (error) {
        const seconds = error.waitSeconds ?? 0;
        if (seconds === 0 || waited + seconds > MAX_WAIT_SECONDS) throw error;
        waited += seconds;
        onWait?.({ provider: PROVIDERS[input.model.providerId].name, seconds });
        await wait(seconds * 1_000, null, { signal: input.signal });
      }
    }
  }

  async function chatOnce({ model, messages, format, maxTokens, signal, onText }) {
    const provider = PROVIDERS[model.providerId];
    const known = usedUp.get(model.providerId);
    // Asking again would only cost time.
    if (known && known.until > Date.now()) throw known.error;
    const login = await keys.get(model.providerId);
    if (!login) throw new ProviderError(`There is no API key for ${provider.name}.`);

    const stall = new AbortController();
    const giveUp = () => stall.abort(new ProviderError(`${model.label} took too long to answer.`));
    let timer = setTimeout(giveUp, ANSWER_TIMEOUT_MS);
    const either = AbortSignal.any([signal, stall.signal]);

    try {
      const response = await request(provider, login, provider.chat, {
        signal: either,
        body: (provider.body ?? openAiBody)({
          provider,
          model,
          messages,
          format,
          maxTokens: maxTokens + (provider.thinkingTokens ?? THINKING_TOKENS),
        }),
      });

      const decoder = new TextDecoder();
      let buffer = "";
      let answer = "";
      let end = null;

      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop();
        for (const line of lines) {
          // Some send empty lines to keep the connection open. Those are no answer.
          if (!line.startsWith("data:")) continue;
          clearTimeout(timer);
          timer = setTimeout(giveUp, ANSWER_TIMEOUT_MS);
          const data = line.slice(5).trim();
          if (!data || data === "[DONE]") continue;

          const json = JSON.parse(data);
          if (json.error) {
            const details = errorText(json).replaceAll(login.key, "***");
            throw new ProviderError(`${provider.name} had a problem: ${details}`);
          }
          const part = (provider.readPart ?? readOpenAiPart)(json);
          answer += part.text;
          if (part.text) onText?.(part.text);
          end = part.end ?? end;
        }
      }

      if (end === "refusal" || end === "content_filter") {
        throw new ProviderError(`${model.label} declined to answer this.`);
      }
      if (!end || !answer.trim()) {
        throw new ProviderError(`${model.label} stopped before it finished.`);
      }
      return format ? onlyJson(answer) : answer.trim();
    } catch (error) {
      if (either.aborted) throw either.reason;
      if (error.isUsedUp && !error.waitSeconds) usedUp.set(model.providerId, { error, until: Date.now() + REST_MS });
      if (error instanceof ProviderError) throw error;
      throw Object.assign(
        new ProviderError(`The connection to ${provider.name} broke. Try again.`, { cause: error }),
        { isTemporary: true },
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** The provider that turns speech into text, or null if none has a key. */
  async function findListener(without = []) {
    for (const id of LISTENERS) {
      if (without.includes(id)) continue;
      if (await keys.get(id)) return { id, name: PROVIDERS[id].name };
    }
    return null;
  }

  /** Turns a WAV recording into text. */
  async function hear(providerId, wav) {
    const login = await keys.get(providerId);
    if (!login || !LISTENERS.includes(providerId)) throw new ProviderError("There is no API key for this.");
    const provider = PROVIDERS[providerId];
    const response = await request(provider, login, provider.hearing.path, {
      ...provider.hearing.input(wav),
      signal: AbortSignal.timeout(HEAR_TIMEOUT_MS),
    });
    return String(provider.hearing.read(await response.json()) ?? "").trim();
  }

  /**
   * A model for when another one fails, or null. Only from these providers, and only with a key.
   * The user's own choices come first.
   */
  async function findSpare(providerIds, { choices = [], without = [], vision = false } = {}) {
    for (const ref of choices) {
      const providerId = splitRef(ref ?? "")?.providerId;
      if (!providerIds.includes(providerId) || without.includes(ref)) continue;
      const found = await findModel(ref).catch(() => null);
      if (found && (!vision || found.vision)) return found;
    }
    // These can't look at pictures.
    if (vision) return null;
    for (const [id, names] of Object.entries(SPARES)) {
      if (!providerIds.includes(id)) continue;
      const models = await listModels(id).catch(() => []);
      const found = names.map((name) => models.find(({ ref }) => ref === `${id}::${name}` && !without.includes(ref))).find(Boolean);
      if (found) return found;
    }
    return null;
  }

  return {
    listModels,
    findModel,
    findSpare,
    chat,
    findListener,
    hear,
    /** Tries a key before it is saved. Throws if the provider refuses it. */
    async check(providerId, login) {
      usedUp.delete(providerId);
      cache.set(providerId, await load(providerId, login));
    },
    forget: (providerId) => cache.delete(providerId),
  };
}

module.exports = { createCloud, splitRef, PROVIDERS, ProviderError };
