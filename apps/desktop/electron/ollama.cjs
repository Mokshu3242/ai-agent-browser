// Talks to the Ollama server on this laptop, and nowhere else.

const DEFAULT_URL = "http://127.0.0.1:11434";

const GB = 1024 ** 3;
// Bigger models are left for the user to pick, because a laptop graphics
// card with 8 GB also needs room for the page itself.
const EASY_FIT_BYTES = 6.5 * GB;

// The best one for this app that fits a graphics card with 8 GB: it uses tools
// well, sees pictures, and can do every job, so Ollama never has to swap.
// Looked up on December 31, 2026. The scores are the maker's own.
const BEST_MODEL = { name: "ornith-1.5:9b", size: 6.6e9 };

// Every request uses the same window. A different size would make Ollama
// load the model again.
const CONTEXT_TOKENS = 8192;

// Loading a model takes longer than most answers, so it stays ready for a while.
const KEEP_ALIVE = "30m";

const LOAD_TIMEOUT_MS = 180_000;
/** Ollama may have to start first. */
const START_TIMEOUT_MS = 35_000;
const STALL_TIMEOUT_MS = 60_000;

// Checking a big file at the end can take a while without any news.
const PULL_STALL_MS = 300_000;

class OllamaError extends Error {}

function explain(details) {
  // Ollama 0.34.2 has this fault with Hugging Face.
  if (/blocked redirect/i.test(details)) {
    return "This version of Ollama can't download from Hugging Face. Update Ollama and try again.";
  }
  if (/no space|not enough space/i.test(details)) return "Your disk is full.";
  return `Ollama had a problem: ${details.slice(0, 200)}`;
}

/**
 * @param {string} [baseUrl]
 * @param {{ wake?: () => Promise<boolean> }} [input] `wake` tries to start Ollama when it doesn't answer, and says if it runs.
 */
function createOllama(baseUrl = DEFAULT_URL, { wake = async () => false } = {}) {
  /** Waits for Ollama, but not longer than the one who asked. */
  const wokeUp = (signal) =>
    new Promise((resolve) => {
      signal?.addEventListener("abort", () => resolve(false), { once: true });
      wake().then(resolve, () => resolve(false));
    });

  async function request(path, body, signal, isAgain = false) {
    let response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method: body ? "POST" : "GET",
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal,
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      if (!isAgain && (await wokeUp(signal))) return request(path, body, signal, true);
      if (signal?.aborted) throw signal.reason;
      throw Object.assign(new OllamaError("Ollama isn't running. Start it and try again.", { cause: error }), { isDown: true });
    }

    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      if (response.status === 404 && body?.model) {
        throw new OllamaError(`${body.model} isn't installed in Ollama.`);
      }
      throw new OllamaError(explain(String(details.error ?? response.status)));
    }
    return response;
  }

  /** Models that think before they answer. */
  const thinkers = new Set();

  async function capabilitiesOf(model) {
    if (model.capabilities) return model.capabilities;
    // Older versions of Ollama only say this one model at a time.
    const response = await request("/api/show", { model: model.name }, AbortSignal.timeout(3000));
    return (await response.json()).capabilities ?? ["completion"];
  }

  /** Chat models stored on this laptop. */
  async function listModels() {
    const response = await request("/api/tags", null, AbortSignal.timeout(START_TIMEOUT_MS));
    const { models } = await response.json();

    // Ollama lists cloud models too. Those send pages to ollama.com.
    const local = models.filter(
      (model) => !model.remote_host && !model.remote_model && !/[:-]cloud$/.test(model.name),
    );
    const described = await Promise.all(
      local.map(async (model) => {
        const capabilities = await capabilitiesOf(model);
        if (capabilities.includes("thinking")) thinkers.add(model.name);
        return {
          name: String(model.name),
          size: Number(model.size) || 0,
          vision: capabilities.includes("vision"),
          chat: capabilities.includes("completion"),
        };
      }),
    );
    return described.filter((model) => model.chat).map(({ chat: _chat, ...model }) => model);
  }

  /** A model on this laptop that turns speech into text, or null. */
  async function findListener() {
    const response = await request("/api/tags", null, AbortSignal.timeout(3000)).catch(() => null);
    if (!response) return null;
    const { models } = await response.json();
    for (const model of models) {
      if (model.remote_host || model.remote_model || /[:-]cloud$/.test(model.name)) continue;
      const capabilities = await capabilitiesOf(model).catch(() => []);
      if (capabilities.includes("audio")) return String(model.name);
    }
    return null;
  }

  /** Turns a WAV recording into text. The recording stays on this laptop. */
  async function hear(model, wav) {
    const form = new FormData();
    form.set("model", model);
    form.set("file", new Blob([wav], { type: "audio/wav" }), "speech.wav");
    let response;
    try {
      // The first time, the model has to load.
      response = await fetch(`${baseUrl}/v1/audio/transcriptions`, { method: "POST", body: form, signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    } catch (error) {
      throw new OllamaError("Ollama didn't answer. Try again.", { cause: error });
    }
    const json = await response.json().catch(() => ({}));
    if (response.status === 404) throw new OllamaError("This version of Ollama can't listen yet. Update Ollama and try again.");
    if (!response.ok) throw new OllamaError(explain(String(json.error?.message ?? response.status)));
    return String(json.text ?? "").trim();
  }

  // One chat at a time, because the models share one graphics card. Waiting here
  // also keeps the time limits fair, since they start when it is your turn.
  let queue = Promise.resolve();
  function chat(input) {
    const result = queue.then(() => {
      input.signal.throwIfAborted();
      return chatNow(input);
    });
    queue = result.catch(() => {});
    // Stop has to work while waiting too.
    return new Promise((resolve, reject) => {
      const stop = () => reject(input.signal.reason);
      if (input.signal.aborted) stop();
      input.signal.addEventListener("abort", stop, { once: true });
      result.then(resolve, reject).finally(() => input.signal.removeEventListener("abort", stop));
    });
  }

  /** Loads a model before it is needed. Without messages, Ollama does nothing else. */
  async function warm(model) {
    const work = queue.then(() =>
      request("/api/chat", { model, messages: [], stream: false, keep_alive: KEEP_ALIVE, options: { num_ctx: CONTEXT_TOKENS } }, AbortSignal.timeout(LOAD_TIMEOUT_MS)),
    );
    queue = work.catch(() => {});
    await work;
  }

  /** Runs one chat and returns the whole answer. Closing the signal stops the model. */
  async function chatNow({ model, messages, format, maxTokens, signal, onText }) {
    const stall = new AbortController();
    const giveUp = () => stall.abort(new OllamaError(`${model} took too long to answer.`));
    let timer = setTimeout(giveUp, LOAD_TIMEOUT_MS);
    const either = AbortSignal.any([signal, stall.signal]);

    try {
      const response = await request(
        "/api/chat",
        {
          model,
          messages,
          format,
          stream: true,
          keep_alive: KEEP_ALIVE,
          // Thinking would use up the room for the answer. This one can only do less of it.
          ...(thinkers.has(model) && { think: /gpt-oss/.test(model) ? "low" : false }),
          // Fail instead of quietly dropping the start of the page.
          truncate: false,
          options: { num_ctx: CONTEXT_TOKENS, num_predict: maxTokens + (thinkers.has(model) ? 1_000 : 0), temperature: 0.2 },
        },
        either,
      );

      const decoder = new TextDecoder();
      let buffer = "";
      let answer = "";
      let finished = false;

      for await (const chunk of response.body) {
        clearTimeout(timer);
        timer = setTimeout(giveUp, STALL_TIMEOUT_MS);

        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const part = JSON.parse(line);
          if (part.error) throw new OllamaError(`Ollama had a problem: ${part.error}`);
          const text = part.message?.content ?? "";
          answer += text;
          if (text) onText?.(text);
          if (part.done) finished = true;
          // Half of a JSON answer is of no use.
          if (format && part.done_reason === "length") throw new OllamaError(`${model} wrote more than fits. Try a smaller question.`);
        }
      }

      if (!finished) throw new OllamaError(`${model} stopped before it finished.`);
      if (!answer.trim()) throw new OllamaError(`${model} gave no answer.`);
      return answer.trim();
    } catch (error) {
      if (either.aborted) throw either.reason;
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Downloads a model. Stopping keeps what is there, so a later try goes on from it. */
  async function pull(model, { signal, onProgress }) {
    const stall = new AbortController();
    const giveUp = () => stall.abort(new OllamaError("The download stopped moving. Try again."));
    let timer = setTimeout(giveUp, PULL_STALL_MS);
    const either = AbortSignal.any([signal, stall.signal]);
    /** @type {Map<string, { total: number, completed: number }>} */
    const parts = new Map();

    try {
      const response = await request("/api/pull", { model, stream: true }, either);
      const decoder = new TextDecoder();
      let buffer = "";
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const part = JSON.parse(line);
          if (part.error) throw new OllamaError(explain(String(part.error)));
          if (part.status === "success") return;
          if (part.digest && part.total) {
            const before = parts.get(part.digest);
            // Ollama repeats the last number while a download hangs.
            if (before?.completed !== part.completed) {
              clearTimeout(timer);
              timer = setTimeout(giveUp, PULL_STALL_MS);
            }
            parts.set(part.digest, { total: part.total, completed: part.completed ?? 0 });
          }
          const sum = (key) => [...parts.values()].reduce((all, item) => all + item[key], 0);
          onProgress({ done: sum("completed"), total: sum("total") });
        }
      }
      throw new OllamaError("The download stopped before it was finished. Try again.");
    } catch (error) {
      if (either.aborted) throw either.reason;
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return { listModels, chat, warm, pull, findListener, hear };
}

/**
 * Picks a model for each job from what is installed. This goes by size and
 * abilities only. It is a starting point, not a measured result.
 */
function pickModels(models) {
  const best = models.find(({ name }) => name === BEST_MODEL.name);
  if (best) return { control: best.name, read: best.name, quick: best.name, look: best.vision ? best.name : (models.find(({ vision }) => vision)?.name ?? null) };

  // Downloads the user added are theirs to pick. They may not suit any job.
  const known = models.filter((model) => !/^(hf\.co|huggingface\.co)\//.test(model.name));
  const bySize = [...(known.length > 0 ? known : models)].sort(
    (a, b) => b.size - a.size || a.name.length - b.name.length || a.name.localeCompare(b.name),
  );
  const fits = (model) => model.size <= EASY_FIT_BYTES;
  const text = bySize.filter((model) => !model.vision);

  // A text model is quicker, but a tiny one is no match for a big one that also sees.
  const all = bySize.find(fits) ?? bySize.at(-1);
  const plain = text.find(fits) ?? text.at(-1);
  const read = plain && (plain.size > EASY_FIT_BYTES || plain.size * 2 >= all.size) ? plain : all;
  const vision = bySize.filter((model) => model.vision);
  const look = vision.find(fits) ?? vision.at(-1);

  return {
    // Same model as reading, so the usual question needs no swap.
    control: read?.name ?? null,
    read: read?.name ?? null,
    quick: text.at(-1)?.name ?? read?.name ?? null,
    look: look?.name ?? null,
  };
}

module.exports = { BEST_MODEL, createOllama, pickModels, OllamaError, EASY_FIT_BYTES, CONTEXT_TOKENS };
