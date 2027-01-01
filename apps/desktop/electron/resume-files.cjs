// Keeps the PDFs of the résumés, locked like everything else about jobs. A page can only
// get a real file, so one is written out for a form and taken away again later.

const { createHash, randomUUID } = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

/** Longer than anyone takes for a form. The page reads the file when it is sent. */
const KEEP_MS = 24 * 3_600_000;
const OUT = "ai-agent-browser-forms";

function createResumeFiles({ folder, lock, unlock, out = path.join(os.tmpdir(), OUT) }) {
  const fileOf = (key) => path.join(folder, `${createHash("sha256").update(String(key)).digest("hex").slice(0, 40)}.locked`);
  /** Takes away what was written out for earlier forms. */
  function tidy(age = KEEP_MS) {
    let names = [];
    try {
      names = fs.readdirSync(out);
    } catch {
      return;
    }
    for (const name of names) {
      const place = path.join(out, name);
      try {
        if (Date.now() - fs.statSync(place).mtimeMs >= age) fs.rmSync(place, { recursive: true, force: true });
      } catch {
        // The page still has it open.
      }
    }
  }
  tidy();
  return {
    async write(key, data) {
      const locked = await lock(Buffer.from(data).toString("base64"));
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(`${fileOf(key)}.new`, locked, { mode: 0o600 });
      fs.renameSync(`${fileOf(key)}.new`, fileOf(key));
    },
    async read(key) {
      try {
        return Buffer.from(await unlock(fs.readFileSync(fileOf(key), "utf8")), "base64");
      } catch (error) {
        if (error.code !== "ENOENT") console.error("Résumé:", error.message);
        return null;
      }
    },
    remove: (key) => fs.rmSync(fileOf(key), { force: true }),
    /** A real file with a name that fits in a form. */
    async place(key, name) {
      tidy();
      const data = await this.read(key);
      if (!data) return null;
      const home = path.join(out, randomUUID());
      fs.mkdirSync(home, { recursive: true, mode: 0o700 });
      const file = path.join(home, path.basename(name));
      fs.writeFileSync(file, data, { mode: 0o600 });
      return { path: file, name: path.basename(name) };
    },
    tidy,
  };
}

module.exports = { createResumeFiles };
