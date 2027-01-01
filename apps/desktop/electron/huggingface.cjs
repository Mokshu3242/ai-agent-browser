// Finds models on Hugging Face that Ollama can download. This needs no account.
// Only the search words and model names go there, never a page or a task.

const SITE = "https://huggingface.co";
const TIMEOUT_MS = 15_000;
const GB = 1e9;
// A laptop graphics card often has 8 GB, and the page needs room too.
const EASY_FIT_BYTES = 6.5 * GB;

const REPO = /^[A-Za-z0-9][\w.-]{0,95}\/[A-Za-z0-9][\w.-]{0,95}$/;
const TAG = /^\w[\w.-]{0,79}$/;
// How strongly a file is squeezed, such as "Q4_K_M".
const SQUEEZE = /(?:^|[-._])((?:UD-)?(?:IQ|Q|BF|F)\d+(?:_[A-Z0-9]+)*)\.gguf$/i;
// Parts of a bigger file. Ollama can't load those.
const PART = /-\d{5}-of-\d{5}\.gguf$/i;
const CHAT_KINDS = ["text-generation", "image-text-to-text", "any-to-any"];

class HuggingFaceError extends Error {}

async function getJson(path) {
  let response;
  try {
    response = await fetch(`${SITE}${path}`, {
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new HuggingFaceError("Hugging Face can't be reached. Check your internet.", {
      cause: error,
    });
  }
  if (response.status === 429) throw new HuggingFaceError("Hugging Face is busy. Wait a minute.");
  if (response.status === 401 || response.status === 404) {
    throw new HuggingFaceError("That model isn't public.");
  }
  if (!response.ok) throw new HuggingFaceError(`Hugging Face had a problem: ${response.status}`);
  return response.json();
}

/** Public chat models in the file type Ollama needs, most downloaded first. */
async function searchModels(words) {
  const query = new URLSearchParams({
    search: words,
    filter: "gguf",
    gated: "false",
    sort: "downloads",
    direction: "-1",
    limit: "40",
  });
  for (const field of ["downloads", "gated", "pipeline_tag"]) query.append("expand", field);

  const found = await getJson(`/api/models?${query}`);
  return found
    .filter(
      ({ id, gated, pipeline_tag: kind }) =>
        REPO.test(id) && !gated && (!kind || CHAT_KINDS.includes(kind)),
    )
    .slice(0, 15)
    .map(({ id, downloads }) => ({ id, downloads: Number(downloads) || 0 }));
}

/** The versions of one model, smallest first. */
async function listVersions(id) {
  if (!REPO.test(id)) throw new HuggingFaceError("That isn't a model name.");
  const files = (await getJson(`/api/models/${id}/tree/main`)).filter(
    ({ type, path }) => type === "file" && /\.gguf$/i.test(path),
  );
  const isEyes = ({ path }) => /mmproj/i.test(path);
  const eyes = files.filter(isEyes);
  const eyesSize = eyes.length > 0 ? Math.min(...eyes.map(({ size }) => size)) : 0;
  const whole = files.filter((file) => !isEyes(file) && !PART.test(file.path));

  const squeezes = whole.map(({ path }) => SQUEEZE.exec(path)?.[1]);
  const versions = whole
    .map(({ path, size }, index) => {
      const squeeze = squeezes[index];
      // The short name only works if it points to one file.
      const unique = squeeze && squeezes.filter((other) => other === squeeze).length === 1;
      return {
        tag: unique ? squeeze : path,
        // The part that sees pictures is a second file.
        size: size + eyesSize,
      };
    })
    .filter(({ tag }) => TAG.test(tag))
    .map((version) => ({ ...version, fits: version.size <= EASY_FIT_BYTES }))
    .sort((a, b) => a.size - b.size);

  // Q4_K_M is the usual balance between size and quality.
  const fitting = versions.filter(({ fits }) => fits);
  const best = fitting.find(({ tag }) => /^Q4_K_M$/i.test(tag)) ?? fitting.at(-1);
  return { versions, best: best?.tag ?? null, vision: eyes.length > 0 };
}

module.exports = { searchModels, listVersions, HuggingFaceError, SITE };
