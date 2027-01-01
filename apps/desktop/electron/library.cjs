// The user's history and bookmarks, in a file on this laptop. Models never get to see it.

const fs = require("fs");
const { offLimits, parseUrl } = require("./policy.cjs");
const { cleanUrl } = require("./observe.cjs");

const LIMITS = { history: 3_000, bookmarks: 1_000, days: 90, shown: 300 };
const DAY_MS = 86_400_000;

/** A page can hold a login or a code in its address. Then only the page itself is kept. */
function safeUrl(value) {
  const url = parseUrl(value);
  if (!url || offLimits(value)) return null;
  url.username = "";
  url.password = "";
  url.hash = "";
  return cleanUrl(url.href) === url.href ? url.href : `${url.origin}${url.pathname}`;
}
/** A page without a title is called by its address, and that can hold the same code. */
function nameOf(title, value, url) {
  const name = String(title ?? "").trim().slice(0, 200);
  const { search } = new URL(value);
  return name && !(search.length > 1 && name.includes(search.slice(1, 20))) ? name : url;
}

function createLibrary({ file, onChange = () => {}, now = Date.now }) {
  let data;
  let timer = null;

  function read() {
    if (data) return data;
    data = { history: [], bookmarks: [] };
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      const good = (list) => (Array.isArray(list) ? list.filter((item) => parseUrl(item?.url) && typeof item.title === "string") : []);
      data = { history: good(saved.history), bookmarks: good(saved.bookmarks) };
    } catch (error) {
      if (error.code !== "ENOENT") console.error("History:", error.message);
    }
    data.history = data.history.filter(({ time }) => time > now() - LIMITS.days * DAY_MS);
    return data;
  }
  function write() {
    clearTimeout(timer);
    timer = null;
    try {
      // A crash halfway must not damage the file.
      fs.writeFileSync(`${file}.new`, JSON.stringify(read()), { mode: 0o600 });
      fs.renameSync(`${file}.new`, file);
    } catch (error) {
      console.error("History:", error.message);
    }
  }
  function changed() {
    timer ??= setTimeout(write, 500);
    onChange();
  }

  return {
    /** Each address is there once, with the last time. */
    visit(value, title) {
      const url = safeUrl(value);
      if (!url) return;
      const all = read();
      all.history = [
        { url, title: nameOf(title, value, url), time: now() },
        ...all.history.filter((item) => item.url !== url),
      ].slice(0, LIMITS.history);
      changed();
    },
    isBookmarked: (value) => read().bookmarks.some(({ url }) => url === safeUrl(value)),
    toggleBookmark(value, title) {
      const url = safeUrl(value);
      if (!url) return false;
      const all = read();
      const without = all.bookmarks.filter((item) => item.url !== url);
      const isNew = without.length === all.bookmarks.length;
      all.bookmarks = isNew ? [{ url, title: nameOf(title, value, url), time: now() }, ...without].slice(0, LIMITS.bookmarks) : without;
      changed();
      return isNew;
    },
    remove(kind, value) {
      if (!["history", "bookmarks"].includes(kind)) throw new Error("Unknown list");
      const all = read();
      all[kind] = all[kind].filter(({ url }) => url !== value);
      changed();
    },
    clearHistory() {
      read().history = [];
      write();
      onChange();
    },
    /** Pages with all these words, bookmarks first. */
    find(words, most = LIMITS.shown) {
      const parts = String(words).toLowerCase().split(/\s+/).filter(Boolean);
      const fits = ({ url, title }) => parts.every((part) => `${title} ${url}`.toLowerCase().includes(part));
      const { bookmarks, history } = read();
      return { bookmarks: bookmarks.filter(fits).slice(0, most), history: history.filter(fits).slice(0, most) };
    },
    count: () => ({ history: read().history.length, bookmarks: read().bookmarks.length }),
    /** Writes what is still waiting. */
    stop: () => timer && write(),
  };
}

module.exports = { createLibrary, LIMITS };
