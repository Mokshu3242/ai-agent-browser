// Pages the user wants to hear about when they change. No model is needed for this,
// so nothing leaves the laptop.

const { randomUUID } = require("crypto");
const fs = require("fs");
const { offLimits, parseUrl } = require("./policy.cjs");

const LIMITS = { pages: 10, lines: 2_000, shown: 5 };
const EVERY = { hour: 3_600_000, day: 86_400_000 };

/** A line without what changes all the time, such as "5 minutes ago" or a clock. */
const steady = (line) =>
  line
    .toLowerCase()
    .replace(/\b(\d+|an?|just|few) ?(s|sec|m|min|h|hr|d|second|minute|hour|day|week|month|year)s? ago\b/g, "ago")
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?( ?[ap]m)?\b/g, "time")
    .replace(/\s+/g, " ")
    .trim();

function createWatch({ file, onChange = () => {}, now = Date.now }) {
  let pages = [];
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(saved)) pages = saved.filter((page) => parseUrl(page?.url) && Object.hasOwn(EVERY, page.every));
  } catch (error) {
    if (error.code !== "ENOENT") console.error("Watched pages:", error.message);
  }
  function save(next) {
    pages = next;
    fs.writeFileSync(`${file}.new`, JSON.stringify(pages), { mode: 0o600 });
    fs.renameSync(`${file}.new`, file);
    onChange();
  }
  const edit = (id, change) => save(pages.map((page) => (page.id === id ? { ...page, ...change } : page)));

  return {
    /** What the UI shows. The text of the page stays here. */
    list: () => pages.map(({ id, url, every, checked, changed, news, problem }) => ({ id, url, every, checked, changed, news, problem })),
    add(value, every) {
      const url = parseUrl(value);
      if (!url) throw new Error("That isn't a full web address.");
      if (offLimits(url.href)) throw new Error("Login pages and AI chats can't be watched.");
      if (!Object.hasOwn(EVERY, every)) throw new Error("Pick how often.");
      if (pages.some((page) => page.url === url.href)) throw new Error("You already watch this page.");
      if (pages.length >= LIMITS.pages) throw new Error("There are too many of these. Remove one first.");
      save([...pages, { id: randomUUID().slice(0, 8), url: url.href, every, checked: 0, changed: 0, news: [], problem: "", lines: null }]);
    },
    remove: (id) => save(pages.filter((page) => page.id !== id)),
    due: () => pages.find(({ checked, every }) => now() - checked >= EVERY[every]),
    /** Takes in what the page says now. Returns the new lines, or none the first time. */
    saw(id, text) {
      const page = pages.find((item) => item.id === id);
      if (!page) return [];
      const lines = [...new Set(text.split("\n").map((line) => line.trim()).filter(Boolean))].slice(0, LIMITS.lines);
      const old = page.lines && new Set(page.lines.map(steady));
      const news = old ? lines.filter((line) => !old.has(steady(line))).map((line) => line.slice(0, 200)) : [];
      edit(id, {
        checked: now(),
        problem: "",
        lines,
        ...(news.length > 0 && { changed: now(), news: news.slice(0, LIMITS.shown) }),
      });
      return news;
    },
    failed: (id, problem) => edit(id, { checked: now(), problem }),
  };
}

module.exports = { createWatch };
