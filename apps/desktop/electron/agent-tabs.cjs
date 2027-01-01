// The tabs an agent uses during one task. It may open tabs, go between them and
// close them. The tabs the user opened are theirs, so the policy decides on those.

const { createPage } = require("./actions.cjs");
const { fence } = require("./assistant.cjs");
const { offLimits, parseUrl } = require("./policy.cjs");

const MOST_TABS = 6;
const cleanTitle = (title) => title.replace(/\s+/g, " ").trim().slice(0, 80);

/**
 * @param {object} input
 * @param {object} input.home The tab that shows the task.
 * @param {ReturnType<import("./policy.cjs").createPolicy>} input.policy
 * @param {(contents: object) => void} input.onMove Called with the page it works in from now on.
 * @param {AbortSignal} [input.signal] Stops what it is doing in a page.
 * @param {object} input.browser What main.cjs lets it do with tabs.
 * @param {() => object[]} input.browser.list All tabs in the tab strip with a web page.
 * @param {() => object | null} input.browser.open Makes an empty tab, or null if there are too many.
 * @param {(from: object, to: object) => void} input.browser.follow Shows `to` if the user looks at `from`.
 * @param {(tab: object) => void} input.browser.hold Keeps a tab awake until `release`.
 * @param {(tab: object) => void} input.browser.release
 * @param {(tab: object) => void} input.browser.remove
 */
function createAgentTabs({ home, policy, onMove, browser, signal }) {
  const never = (why) => ({ verdict: "never", why });
  /** The tabs it uses, and whether it opened them itself. */
  const used = new Map();
  let current;
  let clicking = false;

  const contentsOf = (tab) => tab.view.webContents;
  const urlOf = (tab) => contentsOf(tab).getURL();
  const idOf = (tab) => `t${tab.id}`;
  const isMine = (tab) => used.get(tab)?.mine === true;
  const nameOf = (tab) => cleanTitle(contentsOf(tab).getTitle()) || parseUrl(urlOf(tab))?.host || "Empty tab";
  const isGone = (tab) => !tab.view.webContents || contentsOf(tab).isDestroyed();

  /** Tabs with a login or an AI chat are left out, as if they weren't there. */
  const visible = () => [
    ...new Set([...used.keys(), ...browser.list()].filter((tab) => !isGone(tab) && (tab === home || !offLimits(urlOf(tab))))),
  ];
  const isEmpty = (tab) => !parseUrl(urlOf(tab));
  const find = (id) => visible().find((tab) => idOf(tab) === id);

  function use(tab, mine) {
    if (!used.has(tab)) {
      used.set(tab, { mine, page: createPage(contentsOf(tab), { signal }) });
      browser.hold(tab);
    }
    const before = current;
    current = tab;
    onMove(contentsOf(tab));
    if (before && before !== tab) browser.follow(before, tab);
  }

  function describe(tab) {
    const notes = [
      tab === current && "you are here",
      tab === home ? "where the task started" : isMine(tab) ? "you opened it" : "the person's tab",
    ].filter(Boolean);
    return `[${idOf(tab)}] ${nameOf(tab)}, ${parseUrl(urlOf(tab))?.host ?? "empty"} (${notes.join(", ")})`;
  }

  function historyEntry(direction) {
    const { navigationHistory: history } = contentsOf(current);
    const step = direction === "back" ? -1 : 1;
    if (!(step < 0 ? history.canGoBack() : history.canGoForward())) return null;
    return history.getEntryAtIndex(history.getActiveIndex() + step);
  }

  function check(step, { cloud }) {
    const tab = step.id ? find(step.id) : null;
    switch (step.action) {
      case "new_tab": {
        // An agent that lost track opens the same site over and over.
        const open = [...used.keys()].find(
          (item) => !isGone(item) && (used.get(item).asked === step.url || urlOf(item) === step.url),
        );
        if (open) return never(`You already have this open in ${idOf(open)}${open === current ? ", where you are now. Read it there, and use done if it answers the task" : ". Use switch_tab"}.`);
        if ([...used.keys()].filter((item) => isMine(item) && !isGone(item)).length >= MOST_TABS) {
          return never(`It can have ${MOST_TABS} tabs of its own open. Close one first.`);
        }
        return { ...policy.open(step.url), title: `Open ${new URL(step.url).host} in a new tab?`, url: step.url };
      }
      case "list_tabs":
        // The names of other tabs say a lot about the person.
        return {
          ...policy.otherTabs({ cloud }),
          title: "Let the agent see the names of your open tabs?",
        };
      case "switch_tab":
        if (!tab) return never("There is no tab with this id. Use list_tabs.");
        if (tab === current) return never("You are already in this tab.");
        if (used.has(tab)) return { verdict: "allow", why: "" };
        if (tab.jobs > 0) return never("Something else is working in that tab.");
        step.seen = urlOf(tab);
        return { ...policy.useTab(urlOf(tab)), title: `Let the agent use your tab "${nameOf(tab)}"?`, url: urlOf(tab) || null };
      case "close_tab": {
        const all = step.ids.map(find);
        if (all.length === 0 || all.includes(undefined)) return never("There is no tab with this id. Use list_tabs.");
        if (all.includes(home)) return never("The tab with the task stays open. Leave it out.");
        const theirs = all.filter((item) => !isMine(item));
        if (theirs.some((item) => item.jobs > (used.has(item) ? 1 : 0))) return never("Something else is working in that tab.");
        if (theirs.length === 0) return { verdict: "allow", why: "" };
        return {
          ...policy.closeTab(),
          title: theirs.length === 1 ? "Close this tab of yours?" : `Close ${theirs.length} of your tabs?`,
          fields: theirs.map((item) => ({ label: parseUrl(urlOf(item))?.host ?? "Empty", value: nameOf(item) })),
        };
      }
      case "go": {
        if (!parseUrl(urlOf(current))) return never("No page is open yet.");
        if (step.direction === "reload") return { verdict: "allow", why: "" };
        const entry = historyEntry(step.direction);
        if (!entry) return never(`There is no page to go ${step.direction} to.`);
        return { ...policy.revisit(entry.url), title: `Go ${step.direction} to this page?`, url: entry.url };
      }
    }
    return never("That isn't one of the actions.");
  }

  async function perform(step) {
    switch (step.action) {
      case "new_tab": {
        const tab = isEmpty(current) ? current : browser.open();
        if (!tab) throw new Error("There are too many tabs open. Close one first.");
        policy.allowSite(step.url);
        if (tab !== current) use(tab, true);
        used.get(tab).asked = step.url;
        if (!(await used.get(tab).page.open(step.url))) {
          used.get(tab).asked = null;
          throw new Error("The page didn't load.");
        }
        return "Done";
      }
      case "list_tabs": {
        const all = visible();
        return { forModel: `Open tabs:\n${fence("tabs", all.map(describe).join("\n"))}`, shown: `Found ${all.length}` };
      }
      case "switch_tab": {
        const tab = find(step.id);
        if (!tab) throw new Error("That tab is closed.");
        // It was checked with another page in it.
        if (step.seen !== undefined && step.seen !== urlOf(tab)) throw new Error("That tab went to another page. Look at the tabs again.");
        policy.allowSite(urlOf(tab));
        use(tab, false);
        return "Done";
      }
      case "close_tab": {
        for (const tab of step.ids.map(find)) {
          if (!tab) continue;
          if (tab === current) use(home, false);
          if (used.has(tab)) browser.release(tab);
          used.delete(tab);
          browser.remove(tab);
        }
        return "Closed";
      }
      case "go": {
        if (step.direction === "reload") {
          // A plain reload could send a form for the second time.
          if (!(await used.get(current).page.open(urlOf(current)))) throw new Error("The page didn't load.");
          return "Done";
        }
        const entry = historyEntry(step.direction);
        if (!entry) throw new Error(`There is no page to go ${step.direction} to.`);
        policy.allowSite(entry.url);
        const { navigationHistory: history } = contentsOf(current);
        if (step.direction === "back") history.goBack();
        else history.goForward();
        return "Done";
      }
    }
  }

  use(home, false);
  /** Always the page of the tab it is in now. */
  const page = Object.fromEntries(
    Object.keys(used.get(home).page).map((name) => [name, (...args) => used.get(current).page[name](...args)]),
  );

  for (const name of ["click", "type"]) {
    const act = page[name];
    page[name] = async (...args) => {
      clicking = true;
      try {
        return await act(...args);
      } finally {
        clicking = false;
      }
    };
  }

  return {
    page,
    /** Marks other work in the page as the agent's own, such as filling in a form. */
    async act(work) {
      clicking = true;
      try {
        return await work();
      } finally {
        clicking = false;
      }
    },
    /** The clicks and keys right now are the agent's, not the user's. */
    isActing: () => clicking,
    isPressingEscape: () => page.isPressingEscape(),
    check,
    perform,
    nameOf: (id) => {
      const tab = find(id);
      return tab ? nameOf(tab) : "a tab that isn't there";
    },
    /** The tabs it uses, once there is more than one. */
    describe: () => {
      const mine = [...used.keys()].filter((tab) => !isGone(tab));
      return mine.length > 1 ? fence("tabs", mine.map(describe).join("\n")) : "";
    },
    uses: (contents) => [...used.keys()].some((tab) => !isGone(tab) && contentsOf(tab) === contents),
    isIn: (contents) => !isGone(current) && contentsOf(current) === contents,
    needs: (contents) => [home, current].some((tab) => isGone(tab) || contentsOf(tab) === contents),
    end() {
      for (const tab of used.keys()) {
        if (!isGone(tab)) browser.release(tab);
        // The user closed this one while the agent was in it.
        if (tab !== home && tab.background) browser.remove(tab);
      }
    },
  };
}

module.exports = { createAgentTabs };
