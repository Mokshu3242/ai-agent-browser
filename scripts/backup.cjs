// Saves the whole project with its history in one file, outside the project folder.
// To get it back: git clone <that file> AI-Browser

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const KEEP = 5;
const project = path.join(__dirname, "..");

/** Returns the new file, or null if it didn't work. That never stops an install. */
function backUp(folder, from = project) {
  try {
    fs.mkdirSync(folder, { recursive: true });
    const name = `ai-browser-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.bundle`;
    const file = path.join(folder, name);
    const git = (...input) => spawnSync("git", input, { cwd: from, windowsHide: true, encoding: "utf8" });
    // Only what is committed. Keys and logins are never in there.
    const made = git("bundle", "create", file, "--all");
    if (made.status !== 0 || git("bundle", "verify", file).status !== 0) {
      fs.rmSync(file, { force: true });
      throw new Error(made.stderr || made.error?.message || "Git couldn't read it back.");
    }
    const all = fs.readdirSync(folder).filter((item) => /^ai-browser-[\d-]+\.bundle$/.test(item)).sort();
    for (const item of all.slice(0, -KEEP)) fs.rmSync(path.join(folder, item));
    return file;
  } catch (error) {
    console.log(`There is no new backup: ${String(error.message).trim()}`);
    return null;
  }
}

module.exports = { backUp };

if (require.main === module) {
  const file = backUp(path.join(os.homedir(), "AI Agent Browser backup"));
  if (file) console.log(`Saved: ${file}`);
}
