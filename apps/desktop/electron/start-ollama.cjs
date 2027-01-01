// Starts the Ollama app on Windows when it doesn't run yet. Only from the one folder that
// its installer uses, without a shell, and never twice in a few minutes.

const fs = require("fs");
const path = require("path");
const { spawn: spawnProcess } = require("child_process");

const ADDRESS = "http://127.0.0.1:11434/api/tags";
const WAIT_MS = 30_000;
const PAUSE_MS = 5 * 60_000;
const LOOK_EVERY_MS = 500;

/** Whether something answers where Ollama listens. */
const answers = () => fetch(ADDRESS, { signal: AbortSignal.timeout(1_500) }).then(() => true, () => false);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The installed app and what to start it with, or null. Other systems start Ollama themselves. */
function findApp({ platform, env, exists }) {
  const home = env.LOCALAPPDATA;
  if (platform !== "win32" || !home || !path.win32.isAbsolute(home)) return null;
  const folder = path.win32.join(home, "Programs", "Ollama");
  const choices = [["ollama app.exe", []], ["ollama.exe", ["serve"]]];
  const found = choices.map(([name, args]) => ({ file: path.win32.join(folder, name), args })).find(({ file }) => exists(file));
  return found ? { ...found, folder } : null;
}

/**
 * @param {object} [input] Everything but `isOn` is only there for tests.
 * @param {() => Promise<boolean>} [input.isOn] Whether the user wants this.
 */
function createOllamaStarter({ isOn = async () => true, platform = process.platform, env = process.env, exists = fs.existsSync, spawn = spawnProcess, isUp = answers, sleep = wait, now = Date.now } = {}) {
  let startedAt = -Infinity;
  /** True once Ollama answers, while it is starting. */
  let starting = null;

  function start({ file, args, folder }) {
    startedAt = now();
    let hasFailed = false;
    const child = spawn(file, args, { cwd: folder, detached: true, stdio: "ignore", windowsHide: true, shell: false });
    child.on("error", (error) => {
      hasFailed = true;
      console.error("Ollama didn't start:", error.message);
    });
    child.unref();
    return (async () => {
      while (!hasFailed && now() - startedAt < WAIT_MS) {
        await sleep(LOOK_EVERY_MS);
        if (await isUp()) return true;
      }
      return false;
    })();
  }

  /** Starts it if that makes sense. Returns whether it is starting now. */
  async function begin() {
    if (starting) return true;
    if (now() - startedAt < PAUSE_MS || !(await isOn())) return false;
    const app = findApp({ platform, env, exists });
    if (!app) return false;
    // Someone else may have started it while this looked.
    if (await isUp()) return false;
    if (starting) return true;
    try {
      starting = start(app).finally(() => (starting = null));
    } catch (error) {
      console.error("Ollama didn't start:", error.message);
    }
    return starting !== null;
  }

  return {
    isUp,
    begin,
    /** Whether Ollama answers, after starting it if needed. Takes up to half a minute. */
    async ready() {
      if (await isUp()) return true;
      return (await begin()) ? (starting ?? isUp()) : isUp();
    },
  };
}

module.exports = { createOllamaStarter };
