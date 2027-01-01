// Makes Electron encrypt the cookies it saves, which is where website logins are.
// Runs before every start, because a fresh install of Electron has this off.
//
// The switch is one byte in Electron's own program file, a "fuse". Windows can
// refuse to run a changed program. Then this puts the byte back, and the app
// still works, only without encryption.
//
// Don't switch it off later: Electron can't read encrypted cookies after that.

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");

const MARK = "dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX";
const COOKIE_ENCRYPTION = 1;
const ON = "1".charCodeAt(0);
const OFF = "0".charCodeAt(0);

/** Where the switch is in the file. */
function findFuse(file) {
  const program = fs.readFileSync(file);
  const start = program.indexOf(MARK);
  if (start < 0 || program.indexOf(MARK, start + 1) >= 0) throw new Error("this Electron has no such switch");
  const [version, count] = program.subarray(start + MARK.length);
  if (version !== 1 || count <= COOKIE_ENCRYPTION) throw new Error("this Electron has no such switch");
  const position = start + MARK.length + 2 + COOKIE_ENCRYPTION;
  return { position, value: program[position] };
}

function setFuse(file, position, value) {
  const handle = fs.openSync(file, "r+");
  try {
    fs.writeSync(handle, Buffer.from([value]), 0, 1, position);
  } finally {
    fs.closeSync(handle);
  }
}

/** Returns "already on", "turned on" or "blocked". */
function encryptLogins(file, canStart) {
  const { position, value } = findFuse(file);
  if (value === ON) return "already on";
  if (value !== OFF) throw new Error("this Electron has no such switch");
  setFuse(file, position, ON);
  if (canStart(file)) return "turned on";
  setFuse(file, position, OFF);
  return "blocked";
}

const canStart = (file) =>
  spawnSync(file, ["--version"], { timeout: 30_000, windowsHide: true }).status === 0;

// The installed app never needs these: running as plain Node, taking Node's options from
// outside, and opening a debugger from the command line.
const NEVER_NEEDED = [0, 2, 3];

/** Turns off doors that other programs could use to get into the installed app. */
function closeDoors(file, start) {
  const { position } = findFuse(file);
  const first = position - COOKIE_ENCRYPTION;
  const program = fs.readFileSync(file);
  const changed = NEVER_NEEDED.map((index) => first + index).filter((at) => program[at] === ON);
  for (const at of changed) setFuse(file, at, OFF);
  if (changed.length === 0 || start(file)) return true;
  for (const at of changed) setFuse(file, at, ON);
  return false;
}

module.exports = { canStart, closeDoors, encryptLogins, findFuse };

if (require.main === module) {
  try {
    const result = encryptLogins(require("electron"), canStart);
    if (result === "turned on") console.log("Saved logins are encrypted from now on.");
    if (result === "blocked") console.log("The changed Electron didn't start, so it was put back. Saved logins aren't encrypted. The app still works.");
  } catch (error) {
    // The browser is more important than this.
    console.log(`Saved logins aren't encrypted: ${error.message}`);
  }
}
