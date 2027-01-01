// The open pages, kept in a file on this laptop so they are there next time.

const fs = require("fs");
const { parseUrl } = require("./policy.cjs");

const MOST = 20;
const WAIT_MS = 500;

function createTabStore({ file, current }) {
  let timer = null;
  let stopped = false;

  function write() {
    timer = null;
    // A crash halfway must not damage the file.
    fs.writeFileSync(`${file}.new`, JSON.stringify(current()), { mode: 0o600 });
    fs.renameSync(`${file}.new`, file);
  }
  function tryWrite() {
    try {
      write();
    } catch (error) {
      console.error("Open tabs:", error.message);
    }
  }

  return {
    save() {
      if (!stopped) timer ??= setTimeout(tryWrite, WAIT_MS);
    },
    /** Saves a last time. Closing the window closes every tab, and that isn't a change to keep. */
    stop() {
      clearTimeout(timer);
      if (!stopped) tryWrite();
      stopped = true;
    },
    read() {
      stopped = false;
      try {
        const saved = JSON.parse(fs.readFileSync(file, "utf8"));
        const pages = saved.pages
          .filter(({ url }) => parseUrl(url))
          .slice(0, MOST)
          .map(({ url, title }) => ({ url, title: String(title).slice(0, 200) }));
        return { pages, active: Math.max(0, Math.min(Number(saved.active) || 0, pages.length - 1)) };
      } catch {
        return { pages: [], active: 0 };
      }
    },
  };
}

module.exports = { createTabStore };
