// Puts the browser together as a normal Windows app and starts it. Run it again
// to update the installed app. The logins, keys and settings live in another
// folder, so they stay.

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const electron = require("electron");
const { backUp } = require("./backup.cjs");
const { canStart, closeDoors, encryptLogins } = require("./encrypt-logins.cjs");

const NAME = "AI Agent Browser";
const PARTS = ["apps/desktop/electron", "apps/desktop/renderer/dist"];
const project = path.join(__dirname, "..");

/** Windows holds on to new files for a moment while it scans them for viruses. */
function rename(from, to) {
  for (let tries = 5; ; tries--) {
    try {
      return fs.renameSync(from, to);
    } catch (error) {
      if (tries === 0 || process.platform !== "win32") throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_000);
    }
  }
}

/** Builds the app in a folder and returns its program file. */
function build(folder) {
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 1_000 });
  fs.cpSync(path.dirname(electron), folder, { recursive: true });

  const plain = path.join(folder, path.basename(electron));
  // Only plain Electron can be tested like this, so it comes before the app goes in.
  const encrypted = encryptLogins(plain, canStart) !== "blocked";
  try {
    closeDoors(plain, canStart);
  } catch (error) {
    console.log(`Some extra protection is off: ${error.message}`);
  }
  fs.rmSync(path.join(folder, "resources/default_app.asar"), { force: true });

  const inside = path.join(folder, "resources/app");
  for (const part of PARTS) {
    fs.cpSync(path.join(project, part), path.join(inside, part), { recursive: true });
  }
  const { name, version, main } = require("../package.json");
  fs.writeFileSync(path.join(inside, "package.json"), JSON.stringify({ name, version, main }));

  // Electron sees by the new name that this is an installed app.
  const program = path.join(folder, `${NAME}${path.extname(electron)}`);
  rename(plain, program);
  return { program, encrypted };
}

function install(target) {
  const fresh = `${target}.new`;
  const old = `${target}.old`;
  const { program, encrypted } = build(fresh);

  // The old app goes only once the new one is complete.
  fs.rmSync(old, { recursive: true, force: true, maxRetries: 5, retryDelay: 1_000 });
  if (fs.existsSync(target)) rename(target, old);
  try {
    rename(fresh, target);
  } catch (error) {
    if (fs.existsSync(old)) rename(old, target);
    throw error;
  }
  // The one before stays, for "npm run go-back".
  return { program: path.join(target, path.basename(program)), encrypted };
}

/** Puts the app from before the last install back. */
function goBack(target) {
  const old = `${target}.old`;
  const aside = `${target}.new`;
  if (!fs.existsSync(old)) throw new Error("There is no version from before.");
  fs.rmSync(aside, { recursive: true, force: true, maxRetries: 5, retryDelay: 1_000 });
  rename(target, aside);
  try {
    rename(old, target);
  } catch (error) {
    rename(aside, target);
    throw error;
  }
  // Going back twice brings the newer one again.
  rename(aside, old);
  return path.join(target, `${NAME}${path.extname(electron)}`);
}

module.exports = { goBack, install };

if (require.main === module) {
  if (process.platform !== "win32") {
    console.error("This is only for Windows.");
    process.exit(1);
  }
  const target = path.join(process.env.LOCALAPPDATA, "Programs", NAME);
  if (process.argv.includes("--back")) {
    try {
      spawn(goBack(target), { detached: true, stdio: "ignore" }).unref();
      console.log("The version from before is opening.");
      process.exit(0);
    } catch (error) {
      console.error(error.message);
      process.exit(1);
    }
  }
  try {
    const saved = backUp(path.join(os.homedir(), "AI Agent Browser backup"));
    if (saved) console.log(`Saved a copy of the code: ${saved}`);
    console.log("Building the app. This copies about 300 MB.");
    const { program, encrypted } = install(target);
    if (!encrypted) console.log("Windows blocked login encryption, so saved logins aren't encrypted.");
    spawn(program, { detached: true, stdio: "ignore" }).unref();
    console.log(`Done. "${NAME}" is opening, and you'll find it in the Start menu.`);
  } catch (error) {
    const inUse = ["EBUSY", "EPERM", "EACCES"].includes(error.code);
    console.error(inUse ? "Close the browser first, then try again." : "That didn't work.");
    console.error(error.message);
    process.exit(1);
  }
}
