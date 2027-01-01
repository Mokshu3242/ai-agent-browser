// Does what the user asks the browser for by words. See commands.cjs for how the
// words are understood. Nothing here is open to a web page or to an agent's task.

const { createJobTalk } = require("./job-talk.cjs");
const { JOB_COMMANDS, NAMES, NEEDS_YES, bestMatch, readCommand } = require("./commands.cjs");

/** What still makes sense while an agent works. Other words are meant for the agent. */
const DURING_A_TASK = ["new_tab", "next_tab", "previous_tab", "switch_tab", "show", "show_task", "zoom_in", "zoom_out", "zoom_reset", "mute", "unmute"];
const ON_A_PAGE = [
  "back", "forward", "reload", "zoom_in", "zoom_out", "zoom_reset", "scroll_down", "scroll_up", "scroll_top", "scroll_bottom",
  "find", "bookmark", "remove_bookmark", "mute", "unmute", "watch", "print",
];
const PLACES = { first: 0, "1st": 0, top: 0, best: 0, second: 1, "2nd": 1, third: 2, "3rd": 2, fourth: 3, fifth: 4 };
const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

/**
 * @param {object} browser What main.cjs can do with tabs, pages and the library.
 * @param {ReturnType<import("./jobs.cjs").createJobs>} jobs
 * @param {(texts: string[]) => void} [keep] Gets what must not go to a cloud model.
 */
function createControl({ browser, jobs, keep = () => {} }) {
  const jobTalk = createJobTalk({ jobs, browser, keep });
  const shown = (tab) => tab.title || "an empty tab";

  /** Gives back what to tell the user, and `ask` if it needs a yes first. */
  async function run(command, words = "", { sure = false } = {}) {
    const front = browser.front();
    if (ON_A_PAGE.includes(command) && !front?.url) return { say: "There is no page open here. Tell me which one to open." };
    if (NEEDS_YES.includes(command) && !sure) {
      const others = browser.tabs().length - 1;
      if (command === "close_other_tabs" && others < 1) return { say: "There are no other tabs." };
      return {
        say: command === "clear_history" ? "This deletes your whole history, and it can't be undone. Shall I?" : `This closes ${count(others, "other tab")}. Shall I?`,
        ask: { command, with: words, serious: command === "clear_history" },
      };
    }
    switch (command) {
      case "open":
        browser.open(words);
        return { say: `Opening ${new URL(words).host.replace(/^www\./, "")}.` };
      case "new_tab":
        return browser.newTab() ? { say: "Here is a new tab." } : { say: "You have too many tabs open. Close one first." };
      case "close_tab": {
        if (!words) {
          browser.close(front.id);
          return { say: `Closed ${shown(front)}.` };
        }
        const { tab } = findTabs(words);
        if (!tab) return { say: `I don't see a tab called "${words}".` };
        browser.close(tab.id);
        return { say: `Closed ${shown(tab)}.` };
      }
      case "close_other_tabs": {
        const others = browser.tabs().filter(({ id }) => id !== front.id);
        for (const { id } of others) browser.close(id);
        return { say: `Closed ${count(others.length, "tab")}. Say "reopen the tab" to get the last one back.` };
      }
      case "reopen_tab":
        return { say: browser.reopen() ? "It's back." : "There is no closed tab to bring back." };
      case "next_tab":
      case "previous_tab":
        if (browser.tabs().length < 2) return { say: "This is the only tab." };
        browser.step(command === "next_tab" ? 1 : -1);
        return { say: `This is ${shown(browser.front())}.` };
      case "switch_tab": {
        const { tab } = findTabs(words);
        if (!tab) return { say: `I don't see a tab called "${words}".` };
        browser.select(tab.id);
        return { say: `Here is ${shown(tab)}.` };
      }
      case "show_task":
        return { say: browser.showTask() ? "Here it is." : "No task is waiting for you." };
      case "back":
      case "forward":
        return { say: browser.go(command) ? "Done." : `There is nothing to go ${command} to.` };
      case "reload":
        browser.reload();
        return { say: "Loading it again." };
      case "zoom_in":
      case "zoom_out":
      case "zoom_reset":
        return { say: `Now at ${browser.zoom({ zoom_in: 1, zoom_out: -1, zoom_reset: 0 }[command])}%.` };
      case "scroll_down":
      case "scroll_up":
      case "scroll_top":
      case "scroll_bottom":
        return { say: (await browser.scroll(command.slice(7))) ? "Done." : "It doesn't go further." };
      case "find":
        if (!words) return { say: "Which words should I look for?" };
        browser.find(words);
        return { say: `Looking for "${words}" on this page.` };
      case "bookmark":
      case "remove_bookmark": {
        const on = command === "bookmark";
        if (front.bookmarked === on) return { say: on ? "It's in your bookmarks already." : "It isn't in your bookmarks." };
        browser.toggleBookmark();
        return { say: on ? "Saved in your bookmarks." : "Removed from your bookmarks." };
      }
      case "open_saved": {
        const page = browser.findSaved(words);
        if (!page) return { say: `I found nothing about "${words}" in your bookmarks and history.` };
        browser.open(page.url);
        return { say: `Opening ${page.title}.` };
      }
      case "show":
        if (!browser.showScreen(words)) return { say: "I have the screens Tasks, Agents, Skills, Memory, History, Jobs and Settings. Which one?" };
        return { say: "Here it is." };
      case "mute":
      case "unmute":
        browser.mute(command === "mute");
        return { say: command === "mute" ? "The sound is off." : "The sound is on." };
      case "watch":
        browser.watch();
        return { say: "I look at this page every hour, and tell you when it changes." };
      case "print":
        browser.print();
        return { say: "Opening the print window." };
      case "clear_history":
        browser.clearHistory();
        return { say: "Your history is gone." };
    }
    return null;
  }

  function findTabs(words) {
    const all = browser.tabs();
    const place = /^(?:the )?(\w+)$/i.exec(words)?.[1]?.toLowerCase();
    if (place && Object.hasOwn(PLACES, place) && !["best", "top"].includes(place)) return { tab: all[PLACES[place]] ?? null };
    return { tab: bestMatch(all, words, ({ title, url }) => `${title} ${URL.canParse(url) ? new URL(url).host : ""}`) };
  }

  return {
    /** Does it if the words are a plain request. Null if a model has to work it out. */
    async read(words, { busy = false } = {}) {
      if (/^(?:show me|show|go to|open|where is) (?:the |my )?(?:running |current )?task(?: that is waiting)?$/i.test(words.trim())) return run("show_task");
      if (/^open the page that changed$/i.test(words.trim())) return run("open_saved", "the page that changed");
      const found = readCommand(words);
      // "Find jobs on this page" is about the page.
      const aboutJobs = found?.command === "find" ? null : await jobTalk.read(words, { busy });
      if (aboutJobs) return aboutJobs;
      if (!found || JOB_COMMANDS.includes(found.command) || (busy && !DURING_A_TASK.includes(found.command))) return null;
      return run(found.command, found.with);
    },
    /** After the user said yes. */
    confirmed: ({ command, with: words }) => (NEEDS_YES.includes(command) ? run(command, String(words ?? "").slice(0, 200), { sure: true }) : null),
    /** One that a model picked. What needs a yes still does, and it can't apply when the user didn't say so. */
    async chosen(command, words, said, { busy = false } = {}) {
      if (!NAMES.includes(command) || (busy && !DURING_A_TASK.includes(command))) return null;
      const about = String(words ?? "").trim().slice(0, 200);
      return JOB_COMMANDS.includes(command) ? jobTalk.chosen(command, about, said) : run(command, about);
    },
    /** The job that is open on the Jobs screen. */
    lookAt: (id) => jobTalk.lookAt(id),
  };
}

module.exports = { createControl };
