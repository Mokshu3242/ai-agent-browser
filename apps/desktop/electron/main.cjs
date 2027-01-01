const { readFile, stat, statfs, writeFile, rename } = require("fs/promises");
const {
  dialog,
  clipboard,
  Notification,
  Menu,
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  safeStorage,
  screen,
  net,
  powerSaveBlocker,
  session,
  shell,
} = require("electron");
const fs = require("fs");
const path = require("path");
const { setTimeout: sleep } = require("timers/promises");
const { runTask, LIMITS: TASK_LIMITS } = require("./agent.cjs");
const { runTeam, suitsTeam } = require("./team.cjs");
const { askAboutPage, cloudProviders, createRelay, pickTeam, LIMITS, NO_LOCAL_MODEL } = require("./assistant.cjs");
const { createPrivacy, talk, LIMITS: TALK_LIMITS } = require("./brain.cjs");
const { listVersions, searchModels } = require("./huggingface.cjs");
const { createKeyStore } = require("./keys.cjs");
const { createSignIn } = require("./signin.cjs");
const { createLogins } = require("./logins.cjs");
const { observePage } = require("./observe.cjs");
const { createOllamaStarter } = require("./start-ollama.cjs");
const { BEST_MODEL, createOllama, pickModels } = require("./ollama.cjs");
const { ruleValue, RULES, createPolicy, isAiChat, isPrivateHost, offLimits, onlyReading } = require("./policy.cjs");
const { createAgentModels } = require("./agent-models.cjs");
const { createAgentTabs } = require("./agent-tabs.cjs");
const { createAppActions } = require("./app-actions.cjs");
const { createControl } = require("./control.cjs");
const { isAboutThem } = require("./job-talk.cjs");
const { bestMatch, readMemo } = require("./commands.cjs");
const { readDocument } = require("./document.cjs");
const { fillApplication } = require("./apply.cjs");
const { createForm } = require("./form.cjs");
const { putResume, wantsResume, LOOK_MS } = require("./resume-offer.cjs");
const { isPrivateAddress } = require("./boards.cjs");
const { googleFor, isGoogle, isOpen: isOpenJob, jobOn, jobsInResults, ownPage, RESULTS } = require("./page-job.cjs");
const { createJobs } = require("./jobs.cjs");
const { toHtml } = require("./latex.cjs");
const { createPageFetch } = require("./page-fetch.cjs");
const { printPdf } = require("./print-pdf.cjs");
const { createResumeFiles } = require("./resume-files.cjs");
const { createPage } = require("./actions.cjs");
const { createKnowledge, hideSecrets } = require("./knowledge.cjs");
const { createSites, siteOf } = require("./sites.cjs");
const { createWatch } = require("./watch.cjs");
const { createLibrary } = require("./library.cjs");
const { createTabStore } = require("./tab-store.cjs");
const { addToStartMenu, serveUi, UI_SCHEME } = require("./installed.cjs");
const { createCloud, PROVIDERS } = require("./providers.cjs");
const { createTaskLog } = require("./tasklog.cjs");

// While developing, the UI comes from Vite. The installed app brings its own.
const UI_URL = app.isPackaged ? `${UI_SCHEME}://browser/` : "http://localhost:5173/";
const MAX_TABS = 20;
// Further right than any screen is wide.
const OUTSIDE = 20_000;

// Windows allows no spaces in this.
const APP_ID = "AIAgentBrowser.Desktop";
const ICON = path.join(__dirname, "icon.ico");
// Matches the top bar in the design, so the window buttons blend in.
const TOP_BAR = { color: "#131217", symbolColor: "#aaa4b6", height: 45 };

const isDev = !app.isPackaged;
/** Answers the app's own UI, and nobody else. */
function handle(channel, work) {
  ipcMain.handle(channel, (event, ...input) => {
    const ui = mainWindow?.webContents;
    const isUi = ui && event.sender === ui && event.senderFrame === ui.mainFrame && event.senderFrame.url.startsWith(UI_URL);
    if (!isUi) throw new Error("Not allowed");
    return work(event, ...input);
  });
}

const ERR_ABORTED = -3;
const LOAD_ERRORS = {
  ERR_NAME_NOT_RESOLVED: "couldn't be found. Check the address.",
  ERR_CONNECTION_REFUSED: "refused to connect. Is it running?",
  ERR_CONNECTION_TIMED_OUT: "took too long to answer.",
  ERR_INTERNET_DISCONNECTED: "can't be reached. You seem to be offline.",
};

/** Starts the Ollama app when it is needed. The user can switch that off in Settings. */
const ollamaStarter = createOllamaStarter({ isOn: async () => (await readSettingsCopy())["ollama.start"] !== "false" });
const ollama = createOllama(undefined, { wake: () => ollamaStarter.ready() });
const keys = createSignIn(
  createKeyStore({
    file: path.join(app.getPath("userData"), "provider-keys.json"),
    safeStorage,
  }),
);
const cloud = createCloud(keys);
const taskLog = createTaskLog(path.join(app.getPath("userData"), "task-log.jsonl"));
const knowledge = createKnowledge({
  file: path.join(app.getPath("userData"), "knowledge.json"),
  onChange: () => sendToUi("knowledge:changed", knowledge.get()),
});

let mainWindow;
let nextTabId = 1;
let activeTabId = null;

// Where the page goes, in window pixels. Null while the UI shows a screen
// of its own, because a page view is always drawn on top of the UI.
let pageArea = null;

/**
 * The questions and tasks being worked on, by id. For a task, `tabs` are the tabs
 * the agent uses. Local models still take turns, see ollama.cjs.
 */
const runs = new Map();
/** Stops the thinking after a task. */
let learning = null;
/** The task with its agent in this page right now. */
const agentAt = (contents) => [...runs.values()].find((run) => run.tabs?.isIn(contents));
const agentIn = (contents) => [...runs.values()].find((run) => run.tabs?.uses(contents));
/** The task whose rules this page has to follow. None while the user has taken over. */
const guardOf = (contents) => {
  const run = agentIn(contents);
  return run && !run.taken ? run : undefined;
};

/**
 * A tab holds a web page, or one of the app's own screens. Those have no view.
 * `jobs` counts what still works on the page. `background` means the user closed
 * the tab while that was going on, so it is out of the tab strip but not gone.
 */
const tabs = new Map();
/** The page tab the user looked at last. */
let lastPageId = null;

const SCREENS = {
  tasks: "Tasks",
  agents: "Agents",
  skills: "Skills",
  memory: "Memory",
  library: "History and bookmarks",
  jobs: "Jobs",
  settings: "Settings",
  example: "Example task",
};

function isAllowedUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function sendToUi(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

/** The task that an agent does in this tab, if it was started in another one. */
function helpingIn(tabId, contents) {
  const run = agentAt(contents);
  return run && run.homeId !== tabId ? { runId: run.id, tabId: run.homeId } : null;
}

function getState() {
  return {
    activeId: activeTabId,
    tabs: [...tabs.values()].map((tab) => {
      const { id, view, screen, background, todo } = tab;
      if (screen) {
        return {
          id,
          screen,
          title: SCREENS[screen],
          url: "",
          loading: false,
          canGoBack: false,
          canGoForward: false,
          aiChat: false,
          background: false,
          todo: false,
          helping: null,
        };
      }
      const contents = view.webContents;
      return {
        id,
        screen: null,
        background,
        todo: todo !== null,
        title: tab.waiting?.title ?? contents.getTitle().slice(0, 200),
        url: tab.waiting?.url ?? contents.getURL(),
        loading: contents.isLoading(),
        canGoBack: contents.navigationHistory.canGoBack(),
        canGoForward: contents.navigationHistory.canGoForward(),
        aiChat: isAiChat(contents.getURL()),
        helping: helpingIn(id, contents),
        bookmarked: library.isBookmarked(contents.getURL()),
        resumes: tab.offer?.url === contents.getURL() ? tab.offer.list : null,
        zoom: Math.round(contents.getZoomFactor() * 100),
      };
    }),
  };
}

function update() {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  // A page that isn't in front must not keep the keyboard. Hiding it loses the keyboard to nobody.
  const hasKeyboard = [...tabs.values()].some(
    (tab) => tab.view?.webContents?.isFocused() && (tab.id !== activeTabId || pageArea === null),
  );

  for (const tab of tabs.values()) {
    if (!tab.view) continue;
    const inFront = tab.id === activeTabId && pageArea !== null;
    if (inFront) {
      tab.area = pageArea;
      const [width, height] = mainWindow.getContentSize();
      tab.view.setBounds(tab.full ? { x: 0, y: 0, width, height } : pageArea);
    } else if (tab.jobs > 0) {
      // A hidden page stops drawing and can't be clicked. So a page that is still
      // being worked on stays visible, but outside the window.
      const { width, height } = tab.area ?? { width: 1000, height: 700 };
      tab.view.setBounds({ x: OUTSIDE, y: 0, width, height });
    }
    tab.view.setVisible(inFront || tab.jobs > 0);
  }

  if (hasKeyboard) mainWindow.webContents.focus();
  sendToUi("browser:state", getState());
  tabStore.save();
}

const library = createLibrary({
  file: path.join(app.getPath("userData"), "library.json"),
  onChange: () => sendToUi("library:changed"),
});
const watch = createWatch({
  file: path.join(app.getPath("userData"), "watch.json"),
  onChange: () => sendToUi("watch:changed", watch.list()),
});
const windowFile = () => path.join(app.getPath("userData"), "window.json");

/** Where the window was last time, if that is still on a screen. */
function readWindow() {
  try {
    const { x, y, width, height, isBig } = JSON.parse(fs.readFileSync(windowFile(), "utf8"));
    if (![x, y, width, height].every(Number.isInteger)) return {};
    const area = screen.getDisplayMatching({ x, y, width, height }).workArea;
    const isThere = x < area.x + area.width - 100 && x + width > area.x + 100 && y >= area.y - 10 && y < area.y + area.height - 50;
    return { bounds: { width, height, ...(isThere && { x, y }) }, isBig: isBig === true };
  } catch {
    return {};
  }
}
/** On a scaled screen Windows can make the window a bit bigger than asked. Without this it grows at each start. */
let grew = { width: 0, height: 0 };
function saveWindow() {
  try {
    const { x, y, width, height } = mainWindow.getNormalBounds();
    fs.writeFileSync(windowFile(), JSON.stringify({ x, y, width: width - grew.width, height: height - grew.height, isBig: mainWindow.isMaximized() }));
  } catch (error) {
    console.error("Window:", error.message);
  }
}

/** Files the user downloads from pages, newest first. Forgotten when the app closes. */
const files = [];
let nextFile = 1;
const shownFiles = () => files.map(({ id, name, state, done, total, from }) => ({ id, name, state, done, total, from }));

function followDownload(item, from) {
  const file = { id: nextFile++, item, name: item.getFilename(), state: "working", done: 0, total: item.getTotalBytes(), from, path: "" };
  let told = 0;
  const tell = () => {
    Object.assign(file, { done: item.getReceivedBytes(), total: item.getTotalBytes(), path: item.getSavePath() });
    if (file.path) file.name = path.basename(file.path);
    sendToUi("files:changed", shownFiles());
  };
  files.unshift(file);
  files.splice(50);
  tell();
  item.on("updated", (_event, state) => {
    if (state === "interrupted") file.state = "paused";
    else file.state = item.isPaused() ? "paused" : "working";
    if (Date.now() - told < 300) return;
    told = Date.now();
    tell();
  });
  item.once("done", (_event, state) => {
    file.state = state === "completed" ? "done" : state === "cancelled" ? "stopped" : "failed";
    tell();
    file.item = null;
    if (file.state === "done") sendToUi("browser:notice", `Downloaded ${file.name}. Press Ctrl and J to see it.`);
    if (file.state === "failed") sendToUi("browser:notice", `${file.name} didn't download. Try again.`);
  });
}

const tabStore = createTabStore({
  file: path.join(app.getPath("userData"), "tabs.json"),
  current() {
    const pages = [...tabs.values()].filter(({ view, background, waiting }) => view && !background && (waiting || isAllowedUrl(view.webContents?.getURL() ?? "")));
    return {
      pages: pages.map(({ view, waiting }) => waiting ?? { url: view.webContents.getURL(), title: view.webContents.getTitle().slice(0, 200) }),
      active: pages.findIndex(({ id }) => id === lastPageId),
    };
  },
});
const sites = createSites(path.join(app.getPath("userData"), "site-permissions.json"));

/** The app's own UI may use the microphone, and nothing else. */
const isOwnMicrophone = (contents, name, media = []) =>
  contents !== null &&
  contents === mainWindow?.webContents &&
  name === "media" &&
  media.length > 0 &&
  media.every((kind) => kind === "audio");

// Electron grants permissions by default. Here a site only gets what the user
// turned on for it, and never while an agent is working in the page.
function lockDownSession(targetSession) {
  // Another site inside a frame doesn't get what the page itself may use.
  const allows = (contents, name, origin, details, media) =>
    contents !== null &&
    contents !== mainWindow?.webContents &&
    details.isMainFrame === true &&
    siteOf(origin) === siteOf(contents.getURL()) &&
    !guardOf(contents) &&
    sites.mayUse(origin, name, media);
  // Only a click in the page can ask for this, and Esc ends it.
  const isFullscreen = (contents, name) =>
    name === "fullscreen" && contents !== null && contents !== mainWindow?.webContents && !guardOf(contents);

  targetSession.setPermissionRequestHandler((contents, name, callback, details) => {
    const allowed =
      isOwnMicrophone(contents, name, details.mediaTypes) ||
      isFullscreen(contents, name) ||
      allows(contents, name, details.requestingUrl, details, details.mediaTypes);
    if (!allowed && name === "media" && !guardOf(contents)) {
      const host = URL.canParse(details.requestingUrl) ? new URL(details.requestingUrl).host : "A site";
      sendToUi("browser:notice", `${host} wants your camera or microphone. The icon next to the address lets you allow it.`);
    }
    callback(allowed);
  });
  targetSession.setPermissionCheckHandler(
    (contents, name, origin, details) =>
      isOwnMicrophone(contents, name, [details.mediaType]) ||
      isFullscreen(contents, name) ||
      allows(contents, name, origin, details, [details.mediaType]),
  );
  targetSession.setDevicePermissionHandler(() => false);

  // An allowed download still asks where to save it.
  targetSession.on("will-download", (event, item, contents) => {
    const opener = [...tabs.values()].find((tab) => tab.view?.webContents === contents)?.openerId;
    // A link that opens a new tab leaves that tab without an address.
    const from = contents?.getURL() || tabs.get(opener)?.view?.webContents.getURL() || "";
    if (contents && !guardOf(contents) && sites.may(from, "downloads")) {
      followDownload(item, URL.canParse(from) ? new URL(from).host : "");
      return;
    }
    event.preventDefault();
    sendToUi(
      "browser:notice",
      `Download blocked: ${item.getFilename()}. The icon next to the address lets you allow downloads from this site.`,
    );
  });
}

function blockUnsafeNavigation(event, url) {
  if (!isAllowedUrl(url)) event.preventDefault();
}

/** While an agent works in a page, the page can't take it just anywhere. */
function guardAgent(contents, event, url) {
  const run = guardOf(contents);
  if (!run || !event.isMainFrame || run.policy.mayLandOn(url)) return;
  event.preventDefault();
  if (!run.tabs.isIn(contents)) return;
  run.notice = `The page tried to go to ${URL.canParse(url) ? new URL(url).host : "a bad address"}. That was blocked.`;
}

function hasRoomForTab() {
  if (tabs.size < MAX_TABS) return true;
  sendToUi("browser:notice", `You can have ${MAX_TABS} tabs open. Close one first.`);
  return false;
}

/** `todo` is the task to start in the tab, and `quiet` leaves the user where they are.
 * `waiting` is a page from last time, that loads later.
 * `popup` is what Electron made when a page opened a window, and `openerId` that page's tab. */
function createTab({ url, popup, openerId = null, todo = null, quiet = false, waiting = null } = {}) {
  if (!hasRoomForTab()) return null;

  const view = new WebContentsView({
    ...(popup && { webContents: popup.webContents }),
    webPreferences: {
      ...popup?.webPreferences,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // A page that asks one question after another can be stopped.
      safeDialogs: true,
    },
  });
  const tab = {
    id: nextTabId++,
    view,
    screen: null,
    stopped: false,
    openerId,
    jobs: 0,
    background: false,
    area: pageArea,
    todo,
    waiting,
    full: false,
    byAgent: false,
    onlyRead: false,
  };
  const contents = view.webContents;

  view.setBorderRadius(11);
  view.setVisible(false);
  mainWindow.contentView.addChildView(view);
  tabs.set(tab.id, tab);
  if (!quiet) activate(tab);

  // New windows open as a tab, so the address is always in view. The two pages stay
  // linked, because "Continue with Google" and the like report back that way.
  contents.setWindowOpenHandler(({ url: target, disposition }) => {
    const run = guardOf(contents);
    if (run) {
      if (run.tabs.isIn(contents)) run.notice = `The page tried to open a new tab: ${target.slice(0, 300)}`;
      return { action: "deny" };
    }
    // Login pop-ups often start empty and get their address a moment later.
    const allowed = isAllowedUrl(target) || target === "" || target === "about:blank";
    // A window that opens by itself is an ad most of the time. A frame doesn't report its clicks here.
    const isInFrame = contents.focusedFrame !== null && contents.focusedFrame !== contents.mainFrame;
    if (allowed && Date.now() - usedAt > POPUP_MS && !isInFrame) {
      const host = URL.canParse(contents.getURL()) ? new URL(contents.getURL()).host : "This page";
      sendToUi("browser:notice", `${host} tried to open a pop-up by itself. It was blocked. If you wanted it, click there again.`);
      return { action: "deny" };
    }
    if (!allowed || !hasRoomForTab()) return { action: "deny" };
    return {
      action: "allow",
      outlivesOpener: true,
      createWindow: (options) => createTab({ popup: options, openerId: tab.id, quiet: disposition === "background-tab" }).view.webContents,
    };
  });
  listenForKeys(contents);
  /** When the user last clicked or typed in the page. */
  let usedAt = 0;
  contents.on("input-event", (_event, { type }) => {
    if (["mouseDown", "mouseUp", "keyDown", "rawKeyDown", "touchEnd", "gestureTap"].includes(type)) usedAt = Date.now();
    if (type === "mouseDown" || type === "mouseWheel") userActs(contents);
  });
  contents.on("will-prevent-unload", (event) => {
    // Without this, a page with unsaved changes just stays, and nothing says why.
    const run = guardOf(contents);
    if (run) {
      run.notice = "The page has changes that aren't saved, so it stayed open.";
      return;
    }
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: "question",
      message: "Leave this page?",
      detail: "What you changed here isn't saved.",
      buttons: ["Leave", "Stay"],
      defaultId: 1,
      cancelId: 1,
    });
    if (choice === 0) event.preventDefault();
  });
  contents.on("render-process-gone", (_event, { reason }) => {
    if (reason === "clean-exit") return;
    sendToUi("browser:notice", "This page crashed. Press reload to open it again.");
  });
  contents.on("enter-html-full-screen", () => {
    tab.full = true;
    update();
  });
  contents.on("leave-html-full-screen", () => {
    tab.full = false;
    update();
  });
  contents.on("context-menu", (_event, params) => showPageMenu(tab, params));
  contents.on("will-redirect", blockUnsafeNavigation);
  contents.on("will-navigate", blockUnsafeNavigation);
  for (const eventName of ["will-redirect", "will-navigate"]) {
    contents.on(eventName, (event, target) => guardAgent(contents, event, target));
  }
  // A login pop-up closes itself when it is done.
  contents.on("close", () => removeTab(tab.id));
  contents.on("destroyed", () => {
    for (const run of runs.values()) if (run.tabs?.needs(contents)) run.stop.abort();
  });

  contents.on("did-start-loading", () => {
    tab.stopped = false;
    update();
  });
  for (const eventName of [
    "did-stop-loading",
    "did-navigate",
    "did-navigate-in-page",
    "page-title-updated",
  ]) {
    contents.on(eventName, update);
  }

  contents.on("found-in-page", (_event, { activeMatchOrdinal, matches, finalUpdate }) => {
    if (finalUpdate) sendToUi("browser:found", { tabId: tab.id, current: activeMatchOrdinal, total: matches });
  });
  // The title comes a moment after the page. What an agent opens isn't the user's history.
  const remember = () => {
    if (!guardOf(contents)) library.visit(contents.getURL(), contents.getTitle());
  };
  contents.on("did-stop-loading", remember);
  contents.on("did-navigate-in-page", (_event, _url, isMainFrame) => isMainFrame && remember());

  contents.on("did-fail-load", (_event, code, name, failedUrl, isMainFrame) => {
    // Pressing stop also ends in a failed load, and so does a login pop-up that
    // closes itself when it is done. That is not an error. The name can be empty.
    if (!isMainFrame || code === ERR_ABORTED || tab.stopped) return;
    if (!URL.canParse(failedUrl)) return;

    const reason = LOAD_ERRORS[name] ?? (name ? `didn't load (${name}).` : "didn't load all the way. Try again.");
    sendToUi("browser:notice", `${new URL(failedUrl).host} ${reason}`);
    if (name === "ERR_NAME_NOT_RESOLVED" && tab.id === activeTabId && !guardOf(contents)) {
      const words = new URL(failedUrl).hostname.replace(/^www\.|\.[a-z]+$/g, "").replace(/[-.]+/g, " ");
      suggest({ text: `I couldn't find ${new URL(failedUrl).hostname}. Shall I search for "${words}" instead?`, ideas: [`Search for ${words}`] });
    }
  });

  if (url) load(tab, url);
  update();
  return tab;
}

function load(tab, url) {
  // Failures are reported by did-fail-load, which also covers clicked links.
  tab.view.webContents.loadURL(url).catch(() => {});
}

function activate(tab) {
  activeTabId = tab.id;
  if (tab.waiting) {
    // A tab from last time loads when the user first looks at it.
    const { url } = tab.waiting;
    tab.waiting = null;
    load(tab, url);
  }
  if (tab.view) {
    lastPageId = tab.id;
    tab.background = false;
    tab.view.webContents.setAudioMuted(false);
  }
}

/** Opens one of the app's own screens, or goes to its tab if it is open. */
function openScreen(screen) {
  let tab = [...tabs.values()].find((item) => item.screen === screen);
  if (!tab) {
    if (!hasRoomForTab()) return;
    tab = { id: nextTabId++, view: null, screen, openerId: activeTabId, jobs: 0, background: false };
    tabs.set(tab.id, tab);
  }
  activate(tab);
  update();
}

/** Moves on from a tab that is leaving the tab strip. */
function leaveTab(tab, neighbour) {
  if (activeTabId !== tab.id) return update();
  const opener = tabs.get(tab.openerId);
  const next = opener && !opener.background ? opener : tabs.get(neighbour);
  if (!next) return createTab();
  activate(next);
  update();
}

function neighbourOf(id) {
  const ids = [...tabs.values()].filter((tab) => !tab.background).map((tab) => tab.id);
  const index = ids.indexOf(id);
  return ids[index + 1] ?? ids[index - 1];
}

/** The pages that were closed, newest last. Forgotten when the app closes. */
const closedPages = [];

/** Takes a tab away for good, and stops what was going on in it. */
function removeTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  const neighbour = neighbourOf(id);
  const url = tab.view?.webContents?.getURL() ?? "";
  if (isAllowedUrl(url) && !tab.background) closedPages.push(url);
  if (closedPages.length > 20) closedPages.shift();
  tabs.delete(id);
  if (tab.view) {
    mainWindow.contentView.removeChildView(tab.view);
    tab.view.webContents?.close();
  }
  leaveTab(tab, neighbour);
}

/** What the close button does. Work in the page goes on in the background. */
function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab?.jobs) return removeTab(id);
  const neighbour = neighbourOf(id);
  tab.background = true;
  tab.view.webContents.setAudioMuted(true);
  leaveTab(tab, neighbour);
}

/** Keeps the page of a tab awake, until `release`. */
function hold(tab) {
  tab.jobs += 1;
  tab.view?.webContents.setBackgroundThrottling(false);
  update();
}

function release(tab) {
  const webContents = tab.view?.webContents;
  tab.jobs -= 1;
  if (tab.jobs === 0 && webContents && !webContents.isDestroyed()) webContents.setBackgroundThrottling(true);
  update();
}

async function keepAwake(tab, work) {
  hold(tab);
  try {
    return await work();
  } finally {
    release(tab);
  }
}

/** What an agent may do with tabs. Whether it may is up to its policy. */
const agentBrowser = {
  list: () => [...tabs.values()].filter((tab) => tab.view && !tab.background),
  open: () => createTab({ quiet: true }),
  hold,
  release,
  remove: (tab) => removeTab(tab.id),
  /** The user goes along if they were watching. */
  follow(from, to) {
    if (activeTabId === from.id) activate(to);
    update();
  },
};

/** Goes to the box for the agent in the tab where its task is. */
function tellAgent({ byVoice, chat = false }) {
  const front = tabs.get(activeTabId);
  const home = front?.view && tabs.get(agentAt(front.view.webContents)?.homeId);
  if (home && home !== front) activate(home);
  update();
  mainWindow.webContents.focus();
  sendToUi("agent:tell", { tabId: activeTabId, byVoice, chat });
}

/** The logo opens the conversation, also when no page is open. */
handle("talk:open", (_event, byVoice) => tellAgent({ byVoice: byVoice === true, chat: true }));

/** A window this soon after a click is one the user wanted. */
const POPUP_MS = 5_000;
const TIMED_CHECK_MS = Number(!app.isPackaged && process.env.TIMED_CHECK_MS) || 30_000;
const USER_PAUSE_MS = 5_000;
const ANSWER_MS = 10 * 60_000;
let warmedAt = 0;
/** Many pages fill in their text a moment after they load. */
const WATCH_SETTLE_MS = 2_000;

/** The user's own clicks and keys in a page come first. */
function userActs(contents) {
  const run = agentAt(contents);
  if (run && !run.tabs.isActing()) run.userAt = Date.now();
}

async function waitForUser(run) {
  const { signal } = run.stop;
  if (!run.taken && run.userAt <= run.userSeen) return false;
  if (!run.taken) sendToUi("assistant:event", { runId: run.id, type: "paused" });
  while (run.taken || Date.now() - run.userAt < USER_PAUSE_MS) await sleep(200, null, { signal });
  run.userSeen = run.userAt;
  return true;
}

/**
 * Pressing Esc twice stops the agent in the tab in front. Ctrl and Space go to
 * the box where the user tells it what to do. With Shift, it listens right away.
 */
function listenForKeys(contents) {
  let last = 0;
  contents.on("before-input-event", (event, { type, key, code, control, alt, shift, meta, isAutoRepeat }) => {
    if (type === "keyDown" && code === "Space" && control && !alt) {
      event.preventDefault();
      if (!isAutoRepeat) tellAgent({ byVoice: shift });
      return;
    }
    if (type !== "keyDown" || agentAt(contents)?.tabs.isPressingEscape()) return;
    const shortcut = shortcutFor({ key, control, alt, shift, meta });
    if (shortcut) {
      event.preventDefault();
      if (!isAutoRepeat || key === "Tab") shortcut();
      return;
    }
    if (!["Escape", "Control", "Shift", "Alt", "Meta"].includes(key)) userActs(contents);
    if (isAutoRepeat) return;
    const now = Date.now();
    const twice = key === "Escape" && now - last < 1_000;
    last = key === "Escape" ? now : 0;
    if (!twice) return;
    const front = tabs.get(activeTabId);
    const run = [...runs.values()].find(
      ({ homeId, tabs: used }) => homeId === activeTabId || (front?.view && used?.isIn(front.view.webContents)),
    );
    run?.stop.abort();
  });
}

/** The right-click menu of a page. */
function showPageMenu(tab, { linkURL, selectionText, isEditable, editFlags, srcURL, mediaType }) {
  const contents = tab.view.webContents;
  const items = [];
  if (isAllowedUrl(linkURL)) {
    items.push(
      { label: "Open link in new tab", click: () => createTab({ url: linkURL, openerId: tab.id, quiet: true }) },
      { label: "Copy link", click: () => clipboard.writeText(linkURL) },
      { type: "separator" },
    );
  }
  if (mediaType === "image" && isAllowedUrl(srcURL)) {
    items.push({ label: "Open image in new tab", click: () => createTab({ url: srcURL, openerId: tab.id }) }, { type: "separator" });
  }
  if (isEditable) {
    items.push(
      { label: "Cut", enabled: editFlags.canCut, click: () => contents.cut() },
      { label: "Copy", enabled: editFlags.canCopy, click: () => contents.copy() },
      { label: "Paste", enabled: editFlags.canPaste, click: () => contents.paste() },
    );
  } else if (selectionText.trim()) {
    items.push({ label: "Copy", click: () => contents.copy() });
  }
  if (items.length === 0) {
    const { navigationHistory: history } = contents;
    items.push(
      { label: "Back", enabled: history.canGoBack(), click: () => history.goBack() },
      { label: "Forward", enabled: history.canGoForward(), click: () => history.goForward() },
      { label: "Reload", click: () => contents.reload() },
      { type: "separator" },
      { label: "Find in page", click: openFind },
      { label: "Tell me when this page changes", click: () => watchPage(contents.getURL()) },
      { label: "Print", click: () => contents.print({}, () => {}) },
    );
  }
  Menu.buildFromTemplate(items).popup({ window: mainWindow });
}

/** Watches a page, and says so. */
function watchPage(url) {
  try {
    watch.add(url, "hour");
    sendToUi("browser:notice", "I'll look at this page every hour, and tell you when it changes. You can stop it on the Tasks screen.");
    void checkPages();
  } catch (error) {
    sendToUi("browser:notice", error.message);
  }
}

/** The watched page that changed last. */
let changedPage = null;
/** Something the app says by itself, in the conversation. The UI holds it back while the user types. */
const suggest = (tip) => sendToUi("talk:tip", tip);

let checking = false;
/** Looks at the watched pages that are due, one after another, in a tab nobody sees. */
async function checkPages() {
  if (checking || !mainWindow) return;
  checking = true;
  try {
    for (let page = watch.due(); page && mainWindow; page = watch.due()) await checkPage(page);
  } finally {
    checking = false;
  }
}
async function checkPage({ id, url }) {
  const view = new WebContentsView({ webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, safeDialogs: true } });
  const contents = view.webContents;
  contents.setAudioMuted(true);
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event, target) => {
    if (!isAllowedUrl(target)) event.preventDefault();
  });
  // A page only draws itself when it is in the window, so it is far outside the visible part.
  view.setBounds({ x: OUTSIDE, y: 0, width: 1200, height: 900 });
  mainWindow.contentView.addChildView(view);
  try {
    const timeout = sleep(20_000, null, { ref: false });
    await Promise.race([contents.loadURL(url).catch(() => {}), timeout]);
    await sleep(WATCH_SETTLE_MS);
    if (contents.isDestroyed()) return;
    const isSame = URL.canParse(contents.getURL()) && new URL(contents.getURL()).host === new URL(url).host;
    if (!isSame || offLimits(contents.getURL())) throw new Error("The page went somewhere else. Maybe you have to sign in.");
    const { text } = await observePage(contents, { screenshot: false });
    if (!text) throw new Error("There was nothing to read.");
    const news = watch.saw(id, text);
    if (news.length > 0) {
      notify(`${new URL(url).host} changed`, news[0], null);
      suggest({ text: `${new URL(url).host} changed since I last looked.`, ideas: ["Open the page that changed"] });
      changedPage = url;
    }
  } catch (error) {
    watch.failed(id, error.message.slice(0, 200));
  } finally {
    if (mainWindow) mainWindow.contentView.removeChildView(view);
    if (!contents.isDestroyed()) contents.close();
  }
}

/** The team reads with none of the user's logins, and keeps nothing afterwards. */
const TEAM_SESSION = "team";
function teamSession() {
  const own = session.fromPartition(TEAM_SESSION);
  own.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  own.setPermissionCheckHandler(() => false);
  own.removeAllListeners("will-download");
  own.on("will-download", (event) => event.preventDefault());
  return own;
}

/** Reads one page for the team, where nobody sees it. Stops at once with `signal`. */
async function readForTeam(url, policy, signal) {
  signal.throwIfAborted();
  if (!mainWindow || !isAllowedUrl(url)) throw new Error("That page can't open.");
  const view = new WebContentsView({ webPreferences: { session: teamSession(), contextIsolation: true, nodeIntegration: false, sandbox: true, safeDialogs: true } });
  const contents = view.webContents;
  contents.setAudioMuted(true);
  contents.setBackgroundThrottling(false);
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  for (const eventName of ["will-navigate", "will-redirect"]) {
    contents.on(eventName, (event, target) => {
      if (!isAllowedUrl(target) || (event.isMainFrame && !policy.mayLandOn(target))) event.preventDefault();
    });
  }
  // A page only draws itself when it is in the window, so it is far outside the visible part.
  view.setBounds({ x: OUTSIDE, y: 0, width: 1200, height: 900 });
  mainWindow.contentView.addChildView(view);
  try {
    const page = createPage(contents, { signal });
    if (!(await page.open(url))) throw new Error("It didn't load.");
    await page.settle();
    return await observePage(contents, { screenshot: false });
  } finally {
    if (mainWindow) mainWindow.contentView.removeChildView(view);
    if (!contents.isDestroyed()) contents.close();
  }
}

/** The text of a job posting that only shows up after the page drew itself. */
async function readForJobs(url) {
  const { hostname, protocol } = new URL(url);
  const { endpoints } = await net.resolveHost(hostname);
  if (protocol !== "https:" || endpoints.some(({ address }) => isPrivateAddress(address))) throw new Error("That page isn't on the web.");
  const isWeb = (target) => URL.canParse(target) && new URL(target).protocol === "https:" && !isPrivateHost(new URL(target).hostname);
  const { text } = await readForTeam(url, { mayLandOn: isWeb }, AbortSignal.timeout(25_000));
  return text;
}

/** Lets a team find it out. Null if one agent should do it, also when the team didn't get anywhere. */
async function tryTeam(run, shared, { goal, settings, models }) {
  if (settings.team === false || run.onlyRead || run.isJob || !suitsTeam(goal)) return null;
  const policy = onlyReading(createPolicy({
    goal,
    startUrl: "",
    onlyNamedSites: settings.onlyNamedSites === true,
    askEveryTime: settings.askEveryTime === true,
    rules: knowledge.rules(),
    agentsOff: knowledge.off(),
  }));
  const said = [];
  try {
    return await runTeam({
      ...shared,
      goal,
      policy,
      models,
      readPage: (url) => readForTeam(url, policy, run.stop.signal),
      confirm: (card) => askUser(run, { type: "action-approval", card }),
      log: (entry) => taskLog.add({ task: run.id, type: "action", ...entry }),
      takeWords: () => {
        const words = run.words.splice(0);
        said.push(...words);
        return words;
      },
      // The team doesn't work in the user's page, so only "Take over" holds it up.
      waitForUser: async () => run.taken && waitForUser(run),
    });
  } catch (error) {
    run.stop.signal.throwIfAborted();
    // The next one has to hear this too.
    run.words.unshift(...said);
    shared.onEvent({ type: "team", board: null });
    shared.onEvent({ type: "step", title: "Go on with one agent", why: "", site: "" });
    shared.onEvent({ type: "result", ok: true, result: error.message });
    return null;
  }
}

/** Goes to the next tab, or the one before. */
function stepTab(by) {
  const shown = [...tabs.values()].filter((tab) => !tab.background);
  const index = shown.findIndex(({ id }) => id === activeTabId);
  activate(shown.at((index + by) % shown.length));
  update();
}

const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
/** Makes the page in front bigger or smaller. 0 puts it back to normal. */
function zoom(by, contents = tabs.get(activeTabId)?.view?.webContents) {
  if (!contents) return;
  const now = contents.getZoomFactor();
  const next = by === 0 ? 1 : by > 0 ? ZOOMS.find((step) => step > now + 0.01) : ZOOMS.findLast((step) => step < now - 0.01);
  if (next) contents.setZoomFactor(next);
  update();
  return Math.round(contents.getZoomFactor() * 100);
}

function toggleBookmark() {
  const contents = tabs.get(activeTabId)?.view?.webContents;
  if (!contents || !isAllowedUrl(contents.getURL())) return;
  library.toggleBookmark(contents.getURL(), contents.getTitle());
  update();
}

function openFind() {
  if (!tabs.get(activeTabId)?.view) return;
  mainWindow.webContents.focus();
  sendToUi("browser:find", activeTabId);
}

/** The usual keys of a browser. */
function shortcutFor({ key, control, alt, shift, meta }) {
  if (meta) return null;
  const page = tabs.get(activeTabId)?.view?.webContents;
  if (alt && !control && key === "ArrowLeft") return () => page?.navigationHistory.canGoBack() && page.navigationHistory.goBack();
  if (alt && !control && key === "ArrowRight") return () => page?.navigationHistory.canGoForward() && page.navigationHistory.goForward();
  if (key === "F5" && !alt) return () => page?.reload();
  if (!control || alt) return null;
  if (key === "Tab") return () => stepTab(shift ? -1 : 1);
  if (key === "+" || key === "=") return () => zoom(1);
  if (key === "-" || key === "_") return () => zoom(-1);
  if (key === "0") return () => zoom(0);
  if (/^[1-9]$/.test(key) && !shift) {
    return () => {
      const shown = [...tabs.values()].filter((tab) => !tab.background);
      const tab = key === "9" ? shown.at(-1) : shown[Number(key) - 1];
      if (!tab) return;
      activate(tab);
      update();
    };
  }
  const name = key.toLowerCase();
  if (shift) return name === "t" ? reopenTab : null;
  if (name === "t") {
    return () => {
      const tab = createTab();
      // Its address bar is there a moment later.
      if (tab) setTimeout(() => activeTabId === tab.id && sendToUi("browser:focus-address", tab.id), 150);
    };
  }
  if (name === "f") return openFind;
  if (name === "p") return () => page?.print({}, () => {});
  if (name === "d") return toggleBookmark;
  if (name === "h" || name === "j") return () => openScreen("library");
  if (name === "w") return () => closeTab(activeTabId);
  if (name === "r") return () => page?.reload();
  if (name === "l") {
    return () => {
      if (!page) showLastPage();
      mainWindow.webContents.focus();
      sendToUi("browser:focus-address", activeTabId);
    };
  }
  return null;
}

/** Opens the page that was closed last. */
function reopenTab() {
  const url = closedPages.pop();
  if (url) createTab({ url });
  return url !== undefined;
}

function createWindow() {
  const { bounds, isBig } = readWindow();
  const size = { width: 1440, height: 900, ...bounds };
  mainWindow = new BrowserWindow({
    ...size,
    minWidth: 1000,
    minHeight: 650,
    title: "AI Agent Browser",
    icon: ICON,
    backgroundColor: TOP_BAR.color,
    titleBarStyle: "hidden",
    titleBarOverlay: TOP_BAR,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (process.platform === "win32") {
    mainWindow.setAppDetails({ appId: APP_ID, appIconPath: ICON, appIconIndex: 0 });
  }

  mainWindow.removeMenu();
  lockDownSession(mainWindow.webContents.session);

  // Only the app's own UI may run in this window, because it has the preload.
  listenForKeys(mainWindow.webContents);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(UI_URL)) event.preventDefault();
  });

  const real = mainWindow.getNormalBounds();
  const extra = (now, asked) => (now - asked > 0 && now - asked < 20 ? now - asked : 0);
  grew = { width: extra(real.width, size.width), height: extra(real.height, size.height) };
  if (isBig) mainWindow.maximize();

  mainWindow.on("close", (event) => {
    const isWorking = [...runs.values()].some((run) => run.tabs);
    if (isWorking) {
      const choice = dialog.showMessageBoxSync(mainWindow, {
        type: "question",
        message: "An agent is still working. Close anyway?",
        detail: "Closing stops its task.",
        buttons: ["Close", "Keep open"],
        defaultId: 1,
        cancelId: 1,
      });
      if (choice !== 0) return event.preventDefault();
    }
    tabStore.stop();
    library.stop();
    saveWindow();
  });
  mainWindow.on("closed", () => {
    for (const run of runs.values()) run.stop.abort();
    learning?.abort();
    const open = [...tabs.values()];
    // Forget the tabs first, so closing them doesn't try to change the closed window.
    tabs.clear();
    for (const { view } of open) view?.webContents?.close();
    activeTabId = null;
    pageArea = null;
    mainWindow = null;
  });

  mainWindow.webContents.on("render-process-gone", (_event, { reason }) => {
    if (reason === "clean-exit") return;
    // Nobody can watch or answer an agent without this window.
    for (const run of runs.values()) run.stop.abort();
    mainWindow?.webContents.reload();
  });

  const last = tabStore.read();
  for (const page of last.pages) createTab({ waiting: page, quiet: true });
  const front = [...tabs.values()][last.active];
  if (front) activate(front);
  else createTab();
  mainWindow.loadURL(UI_URL);
}

function activePage() {
  const tab = tabs.get(activeTabId);
  if (!tab?.view) throw new Error("Open a page first.");
  return tab;
}

const activeContents = () => activePage().view.webContents;

handle("browser:get-state", () => getState());

handle("browser:navigate", (_event, value) => {
  if (typeof value !== "string" || value.length > 2048 || !isAllowedUrl(value)) {
    throw new Error("Invalid navigation request");
  }
  load(activePage(), value);
});

handle("browser:back", () => {
  const history = activeContents().navigationHistory;
  if (history.canGoBack()) history.goBack();
});

handle("browser:forward", () => {
  const history = activeContents().navigationHistory;
  if (history.canGoForward()) history.goForward();
});

handle("browser:reload", () => activeContents().reload());

handle("browser:stop", () => {
  activePage().stopped = true;
  activeContents().stop();
});

handle("browser:find", (_event, text, { back = false, again = false } = {}) => {
  const contents = activeContents();
  const words = String(text).slice(0, 200);
  if (words) contents.findInPage(words, { forward: !back, findNext: !again });
  else contents.stopFindInPage("clearSelection");
});
handle("browser:stop-find", () => activeContents().stopFindInPage("keepSelection"));
handle("browser:zoom", (_event, by) => zoom(Math.sign(Number(by) || 0)));
handle("browser:print", () => activeContents().print({}, () => {}));

handle("library:toggle", toggleBookmark);
handle("library:find", (_event, words, most) => library.find(String(words).slice(0, 200), Math.min(Number(most) || 300, 300)));
handle("library:remove", (_event, kind, url) => {
  library.remove(kind, url);
  update();
});
handle("library:clear", () => library.clearHistory());
handle("library:open", (_event, url) => {
  if (typeof url !== "string" || !isAllowedUrl(url)) throw new Error("Invalid address");
  createTab({ url });
});

handle("files:list", shownFiles);
handle("files:stop", (_event, id) => files.find((file) => file.id === id)?.item?.cancel());
// Shows the file in its folder. This app never runs a file.
handle("files:show", (_event, id) => {
  const file = files.find((item) => item.id === id);
  if (file?.state === "done") shell.showItemInFolder(file.path);
});

handle("browser:new-tab", () => {
  createTab();
});

// Plain shortcuts. The user signs in there, and agents stay out.
const SHORTCUTS = { claude: "https://claude.ai/", chatgpt: "https://chatgpt.com/" };

handle("browser:open-shortcut", (_event, id) => {
  if (!Object.hasOwn(SHORTCUTS, id)) throw new Error("Unknown shortcut");
  const { host } = new URL(SHORTCUTS[id]);
  // Go back to the tab that already has it.
  for (const tab of tabs.values()) {
    const url = tab.view?.webContents.getURL() ?? "";
    if (URL.canParse(url) && new URL(url).host === host) {
      activate(tab);
      update();
      return;
    }
  }
  createTab({ url: SHORTCUTS[id] });
});

handle("browser:select-tab", (_event, id) => {
  if (!tabs.has(id)) return;
  activate(tabs.get(id));
  update();
});

handle("browser:open-screen", (_event, screen) => {
  if (!Object.hasOwn(SCREENS, screen)) throw new Error("Unknown screen");
  openScreen(screen);
});

/** Back to the last web page. */
function showLastPage() {
  const pages = [...tabs.values()].filter((tab) => tab.view && !tab.background);
  const tab = pages.find(({ id }) => id === lastPageId) ?? pages.at(-1);
  if (!tab) {
    createTab();
    return;
  }
  activate(tab);
  update();
}
handle("browser:open-page", showLastPage);

/** Cookies this page can use, and those of the sites below it. Only counted, never shown. */
async function cookiesOf(page) {
  const { cookies } = session.defaultSession;
  const lists = [await cookies.get({ url: page }), await cookies.get({ domain: new URL(page).hostname })];
  return [...new Map(lists.flat().map((item) => [`${item.domain}${item.path} ${item.name}`, item])).values()];
}

handle("site:get-info", async () => {
  const url = activeContents().getURL();
  if (!isAllowedUrl(url)) return null;
  return {
    host: new URL(url).host,
    // A page with a bad certificate never opens here.
    secure: url.startsWith("https:"),
    permissions: siteOf(url) ? sites.permissions(url) : [],
    cookies: (await cookiesOf(url)).length,
  };
});

handle("site:set-permission", (_event, permission, on) => {
  sites.set(activeContents().getURL(), permission, on);
});

handle("site:clear-data", async () => {
  const contents = activeContents();
  const url = contents.getURL();
  if (!isAllowedUrl(url)) return;
  for (const { domain, path: cookiePath, name, secure } of await cookiesOf(url)) {
    const scheme = secure ? "https" : "http";
    await session.defaultSession.cookies.remove(`${scheme}://${domain.replace(/^\./, "")}${cookiePath}`, name);
  }
  await session.defaultSession.clearStorageData({ origin: new URL(url).origin });
  if (!contents.isDestroyed()) contents.reload();
});

handle("site:list", () => sites.list());
handle("site:reset", (_event, site) => {
  if (!siteOf(site)) throw new Error("Unknown site");
  sites.reset(site);
});

handle("browser:remove-tab", (_event, id) => removeTab(id));

handle("browser:close-tab", (_event, id) => closeTab(id));

handle("browser:set-page-area", (_event, area) => {
  if (area === null) {
    pageArea = null;
  } else {
    const { x, y, width, height } = area;
    if (![x, y, width, height].every((n) => Number.isFinite(n) && n >= 0)) {
      throw new Error("Invalid page area");
    }
    pageArea = {
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(width),
      height: Math.round(height),
    };
  }
  update();
});

handle("browser:observe-page", async () => {
  const tab = activePage();
  const contents = tab.view.webContents;
  if (!isAllowedUrl(contents.getURL())) return { error: "Open a page first." };

  try {
    return await keepAwake(tab, () => observePage(contents));
  } catch (error) {
    return { error: error.message };
  }
});

/** Keeps them, because a message without a reference can lose its click. */
const messages = new Set();

/** A Windows message, for when the user isn't looking at this window. */
function notify(title, body, tabId) {
  if (!mainWindow || mainWindow.isFocused()) return;
  // Windows can hold a message back, such as with Do not disturb. The taskbar still shows this.
  mainWindow.flashFrame(true);
  if (!Notification.isSupported()) return;
  const message = new Notification({ title, body: body.slice(0, 120), icon: ICON });
  messages.add(message);
  message.on("close", () => messages.delete(message));
  message.on("click", () => {
    messages.delete(message);
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    // A finished task at a set time has closed its tab. Its answer is on the Tasks screen.
    const tab = tabs.get(tabId);
    if (!tab) return openScreen("tasks");
    activate(tab);
    update();
  });
  message.on("failed", (_event, error) => {
    messages.delete(message);
    console.error("Message:", error);
  });
  message.show();
}

/** Shows the user a card and waits for their yes or no. */
function askUser(run, card) {
  return new Promise((resolve, reject) => {
    const { signal } = run.stop;
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    run.decide = (allowed) => {
      run.decide = null;
      resolve(allowed);
    };
    sendToUi("assistant:event", { runId: run.id, ...card });
    if (run.tabs) notify("The agent needs your OK", run.goal, run.homeId);
  });
}

/** Starts a question or a task about the page in this tab. */
async function startRun(tab, input, work) {
  if (typeof input.runId !== "string") throw new Error("Invalid run");
  const run = { id: input.runId, homeId: tab.id, stop: new AbortController(), decide: null, notice: null, words: [], userAt: 0, userSeen: 0, taken: false };
  runs.set(run.id, run);

  // The UI remembers which providers the user said yes to.
  const { cloudOn, approved } = input.privacy;
  try {
    const shared = {
      ollama,
      /** Only a company the user already said yes to. */
      findSpare: async ({ companies, refs, vision }) =>
        cloudOn === true
          ? cloud.findSpare(approved.filter((id) => !companies.includes(id)), {
              choices: Object.values(input.choices),
              without: refs,
              vision,
            })
          : null,
      cloud: cloudOn === true ? cloud : null,
      choices: { ...input.choices },
      signal: run.stop.signal,
      onEvent: (event) => sendToUi("assistant:event", { runId: run.id, ...event }),
      isApproved: (id) => cloudOn === true && approved.includes(id),
      confirmCloud: async (providers) => {
        const unasked = providers.filter(({ id }) => !approved.includes(id));
        // Nobody may be there, so it stays on this laptop.
        if (run.onlyRead) return unasked.length === 0;
        return unasked.length === 0 || askUser(run, { type: "approval", providers: unasked });
      },
    };
    // The laptop shouldn't fall asleep in the middle of it.
    const awake = powerSaveBlocker.start("prevent-app-suspension");
    try {
      return await keepAwake(tab, () => work(run, shared));
    } finally {
      powerSaveBlocker.stop(awake);
    }
  } catch (error) {
    return run.stop.signal.aborted ? { stopped: true } : { error: error.message };
  } finally {
    runs.delete(run.id);
    run.tabs?.end();
    update();
  }
}

handle("assistant:ask", (_event, input) => {
  const { question } = input;
  if (typeof question !== "string" || !question.trim()) throw new Error("Invalid question");
  const tab = activePage();
  const contents = tab.view.webContents;
  if (!isAllowedUrl(contents.getURL())) return { error: "Open a page first." };
  const reason = offLimits(contents.getURL());
  if (reason) return { error: "This page is about a login or an AI chat, so models don't get to see it." };

  return startRun(tab, input, (_run, { confirmCloud, ...shared }) =>
    askAboutPage({
      ...shared,
      question: question.trim().slice(0, LIMITS.questionChars),
      history: input.history.map((turn) => ({
        question: String(turn.question),
        answer: String(turn.answer),
      })),
      observe: () => observePage(contents),
      confirm: confirmCloud,
    }),
  );
});

/** Loads the model that starts most work, so the first answer comes sooner. */
handle("models:warm", async (_event, choices) => {
  if (Date.now() - warmedAt < 60_000) return;
  warmedAt = Date.now();
  const team = await pickTeam({ ollama, cloud: null, choices: { ...choices } }).catch(() => null);
  const isCloudChoice = String(choices?.control ?? "").includes("::");
  if (!isCloudChoice && team?.models.control) await ollama.warm(team.models.control.name).catch(() => {});
});

/** Windows locks these for this user, like the keys. */
const lockText = async (text) => {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error("Windows can't encrypt this right now, so it isn't kept.");
  return (await safeStorage.encryptStringAsync(text)).toString("base64");
};
const unlockText = async (text) => (await safeStorage.decryptStringAsync(Buffer.from(text, "base64"))).result;

/** Asks a model on this laptop. Nothing about the person goes anywhere else. */
async function localChat({ signal = new AbortController().signal, ...request }) {
  const team = await pickTeam({ ollama, cloud: null, choices: localOnly(lastChoices) });
  return team.chat({ ...request, signal, model: team.local.read });
}

/** Jobs and the résumés. */
const jobs = createJobs({
  file: path.join(app.getPath("userData"), "jobs.json"),
  lock: lockText,
  unlock: unlockText,
  files: createResumeFiles({ folder: path.join(app.getPath("userData"), "resumes"), lock: lockText, unlock: unlockText }),
  print: (tex, title) => printPdf(toHtml(tex, title)),
  fetch: (url, options) => net.fetch(url, options),
  openPage: createPageFetch((options) => net.request(options)),
  resolve: async (host) => (await net.resolveHost(host)).endpoints.map(({ address }) => address),
  readPage: readForJobs,
  chat: localChat,
  onChange: () => sendToUi("jobs:changed"),
});

/** Fills in the form of a job in a new tab, and asks before it is sent. */
async function applyFor(id) {
  // Two tabs with the same form could send it twice.
  const isOpen = (tab) => tab.todo?.jobId === String(id) || (tab.job?.id === String(id) && tab.view && agentIn(tab.view.webContents));
  if ([...tabs.values()].some(isOpen)) throw new Error("I'm filling in this one already.");
  if (!hasRoomForTab()) throw new Error("Close a tab first.");
  const { goal, byHand, details, ...application } = await jobs.application(String(id));
  createTab({ todo: { kind: "job", goal, details, jobId: String(id), byHand, application } });
}

const pageTabs = () => [...tabs.values()].filter(({ background }) => !background);
const urlOf = (tab) => tab.waiting?.url ?? tab.view?.webContents.getURL() ?? "";
const nameOf = (tab) => (tab.screen ? SCREENS[tab.screen] : (tab.waiting?.title ?? tab.view.webContents.getTitle()).slice(0, 80));
const frontContents = () => tabs.get(activeTabId)?.view?.webContents;

/** The job that the Jobs screen opens next, or "" for its list. */
let jobToShow = null;
const privacy = createPrivacy();
/** Keeps the PDF without a window that needs a click. Never over another file. */
async function savePdf(id) {
  const { name, pdf } = await jobs.pdfOf(id);
  if (!pdf) throw new Error("There is no PDF of this one yet.");
  const { name: base, ext } = path.parse(name);
  for (let number = 1; number < 200; number++) {
    const file = number === 1 ? name : `${base} (${number})${ext}`;
    try {
      await writeFile(path.join(app.getPath("downloads"), file), pdf, { flag: "wx" });
      return file;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  throw new Error("Your Downloads have too many files with this name.");
}

const control = createControl({
  jobs,
  keep: privacy.keep,
  browser: {
    front() {
      const tab = tabs.get(activeTabId);
      if (!tab) return null;
      const url = urlOf(tab);
      return { id: tab.id, screen: tab.screen, title: nameOf(tab), url: isAllowedUrl(url) ? url : "", bookmarked: library.isBookmarked(url) };
    },
    tabs: () => pageTabs().map((tab) => ({ id: tab.id, title: nameOf(tab), url: urlOf(tab) })),
    newTab: () => createTab() !== null,
    open(url) {
      const tab = tabs.get(activeTabId);
      if (tab?.view && !urlOf(tab) && tab.jobs <= 1 && !agentIn(tab.view.webContents)) load(tab, url);
      else createTab({ url });
    },
    close: closeTab,
    reopen: reopenTab,
    step: stepTab,
    select(id) {
      activate(tabs.get(id));
      update();
    },
    /** To the task that waits for an answer, or else one that is going on. */
    showTask() {
      const all = [...runs.values()].filter((run) => run.tabs);
      const run = all.find((item) => item.decide || item.answer) ?? all[0];
      const tab = tabs.get(run?.homeId);
      if (!tab) return false;
      activate(tab);
      update();
      return true;
    },
    go(way) {
      const history = frontContents().navigationHistory;
      if (!(way === "back" ? history.canGoBack() : history.canGoForward())) return false;
      if (way === "back") history.goBack();
      else history.goForward();
      return true;
    },
    reload: () => frontContents().reload(),
    zoom: (by) => zoom(by),
    async scroll(way) {
      if (way === "up" || way === "down") return createPage(frontContents()).scroll(way);
      const end = way === "top" ? "0" : "document.documentElement.scrollHeight";
      await frontContents().executeJavaScriptInIsolatedWorld(999, [{ code: `scrollTo({ top: ${end}, behavior: "instant" })` }]);
      return true;
    },
    find: (words) => sendToUi("browser:find-words", { tabId: activeTabId, words }),
    toggleBookmark,
    findSaved(words) {
      if (/^the page that changed$/i.test(words)) return changedPage && { url: changedPage, title: new URL(changedPage).host };
      const { bookmarks, history } = library.find("", 300);
      const inName = ({ title, url }) => `${title} ${url}`;
      return bestMatch(bookmarks, words, inName) ?? bestMatch(history, words, inName);
    },
    showScreen(screen) {
      if (!Object.hasOwn(SCREENS, screen)) return false;
      openScreen(screen);
      return true;
    },
    mute(off) {
      frontContents().setAudioMuted(off);
      update();
    },
    watch: () => watchPage(frontContents().getURL()),
    print: () => frontContents().print({}, () => {}),
    clearHistory: () => library.clearHistory(),
    lookCloser: () => void jobs.lookCloser().catch((error) => console.error("Jobs:", error.message)),
    apply: applyFor,
    searchGoogle,
    attach: (key, host) => attachResume(tabs.get(activeTabId), key, host),
    savePdf,
    showJob(id) {
      jobToShow = id;
      openScreen("jobs");
      sendToUi("jobs:changed");
    },
    tell: (tip) => suggest(tip),
  },
});

/** Looks if the page in front wants a résumé, so that the user can put theirs in with one press. */
let isLooking = false;
async function lookForForm() {
  const tab = tabs.get(activeTabId);
  const contents = tab?.view?.webContents;
  if (isLooking || !contents || !mainWindow?.isVisible() || mainWindow.isMinimized()) return;
  isLooking = true;
  try {
    const url = contents.getURL();
    let list = null;
    if (isAllowedUrl(url) && !agentIn(contents) && tab.offerOff !== url) {
      const known = await jobs.resumesFor({ url, title: contents.getTitle() });
      if (known.list.length > 0 && (await wantsResume(contents, known.job !== null))) list = known.list;
    }
    if (contents.isDestroyed() || contents.getURL() !== url || tab.offerOff === url) return;
    if (JSON.stringify(tab.offer?.list ?? null) === JSON.stringify(list) && (!list || tab.offer.url === url)) return;
    tab.offer = list && { url, list };
    update();
  } catch (error) {
    console.error("Résumé:", error.message);
  } finally {
    isLooking = false;
  }
}
/** Only when the user presses the button, or says yes. `host` is the site they saw then. */
async function attachResume(tab, key, host) {
  const contents = tab?.view?.webContents;
  if (!contents) throw new Error("There is no page open.");
  if (agentIn(contents)) throw new Error("An agent is working on this page. Wait until it's done, or stop it.");
  const isSamePage = () => !contents.isDestroyed() && URL.canParse(contents.getURL()) && new URL(contents.getURL()).host.replace(/^www\./, "") === host;
  const file = await jobs.resumeFile(key);
  if (!isSamePage()) throw new Error("The page changed in the meantime, so I didn't put anything in.");
  const site = await putResume(contents, file);
  tab.offerOff = contents.getURL();
  tab.offer = null;
  update();
  return `${file.name} is in the form on ${site}. Look at it before you send it.`;
}
handle("jobs:attach", (_event, tabId, key, host) => answer(async () => ({ done: await attachResume(tabs.get(tabId), String(key), String(host)) })));

/** Reads the job on the page that the user has open, and puts it on their list. Only when they press the button. */
async function savePageJob(tab) {
  const contents = tab?.view?.webContents;
  const at = contents?.getURL() ?? "";
  if (!/^https:/.test(at)) throw new Error("There is no job open here.");
  if (agentIn(contents)) throw new Error("An agent is working on this page. Wait until it's done, or stop it.");
  const own = ownPage(at);
  if (!own) throw new Error("Open one of these jobs first, then press Save this job.");
  if (!isOpenJob(at, own)) {
    // A list shows the job only on the side, so the user's tab goes to the job.
    await contents.loadURL(own).catch(() => {});
    await createPage(contents, { signal: AbortSignal.timeout(15_000) }).settle().catch(() => {});
  }
  const url = contents.getURL();
  if (new URL(url).host !== new URL(own).host || offLimits(url)) throw new Error("The page went somewhere else. Maybe you have to sign in first.");
  const { text } = await observePage(contents, { screenshot: false });
  const [data, site] = await contents.executeJavaScriptInIsolatedWorld(997, [{ code: `[[...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 20).map((item) => item.textContent.slice(0, 200000)), document.querySelector('meta[property="og:site_name"]')?.content ?? ""]` }]);
  const job = jobOn({ url, title: contents.getTitle(), text, data, site: String(site).slice(0, 100) });
  if (!job) throw new Error("I couldn't find a job on this page. You can add it by hand in Jobs, under Your list.");
  const saved = await jobs.addJob({ url: ownPage(url) || url }, job);
  return `Saved ${saved.title} at ${saved.company}. It's in Jobs, under Your list.${saved.against.length > 0 ? ` Watch out: ${saved.against.slice(0, 2).join(". ")}.` : ""}`;
}
/** Searches on Google in a tab that the user sees, once each time they ask, and reads that one page of results. */
async function searchGoogle({ title = "", place = "" } = {}) {
  const { wishes } = await jobs.get();
  const kind = title || wishes.titles.split(",")[0].trim();
  if (!kind) throw new Error("Tell me first what kind of job you want, in About you.");
  if (title && !wishes.titles.toLowerCase().includes(title.toLowerCase())) await jobs.setAbout({ wishes: { titles: [title, wishes.titles].filter(Boolean).join(", ").slice(0, 300) } });
  const url = googleFor(kind, place || wishes.places.replace(/,?\s*\bremote\b/gi, "").trim());
  const words = (link) => new URL(link).searchParams.get("q");
  // The user may have gone to the next page there, or shown Google that they are a person.
  let tab = [...tabs.values()].find(({ view }) => view && !agentIn(view.webContents) && isGoogle(view.webContents.getURL()) && words(view.webContents.getURL()) === words(url));
  if (tab) activate(tab);
  else {
    if (!hasRoomForTab()) throw new Error("There are too many tabs open. Close one first.");
    tab = createTab({ url });
    await sleep(500);
  }
  update();
  const contents = tab.view.webContents;
  const page = createPage(contents, { signal: AbortSignal.timeout(20_000) });
  for (let i = 0; i < 60 && !contents.isDestroyed() && contents.isLoading(); i++) await sleep(250);
  if (contents.isDestroyed()) throw new Error("You closed the search, so I stopped.");
  await page.settle().catch(() => {});
  const at = contents.getURL();
  if (!isGoogle(at) || new URL(at).pathname !== "/search") throw new Error("Google wants to know that you are a person, or asks for your OK. Do that in its tab, then press Search Google again.");
  const results = await contents.executeJavaScriptInIsolatedWorld(997, [{ code: RESULTS }]);
  const done = await jobs.addFromSearch(jobsInResults(results));
  openScreen("jobs");
  return done;
}
handle("jobs:save-page", (_event, tabId) => answer(async () => ({ done: await savePageJob(tabs.get(tabId)) })));
handle("jobs:no-attach", (_event, tabId) => {
  const tab = tabs.get(tabId);
  if (!tab?.view) return;
  tab.offerOff = tab.view.webContents.getURL();
  tab.offer = null;
  update();
});

/** Things that need no model: a plain request to the browser, and "remember that ...". */
handle("talk:command", (_event, input) =>
  answer(async () => {
    const words = String(input.words).trim().slice(0, TALK_LIMITS.words);
    if (input.sure) return control.confirmed(input.sure);
    const memo = input.busy === true || isAboutThem(words) ? null : readMemo(words);
    if (memo) return { say: knowledge.addNote({ text: memo, by: "you" }) ? "I'll remember that." : "I know that already." };
    return control.read(words, { busy: input.busy === true });
  }),
);

/** What is open right now, for the model that talks. A company only gets how many. */
async function aroundHere(isCloud) {
  const open = pageTabs();
  const front = tabs.get(activeTabId);
  const { found, best, saved, filled, applied, interview } = await jobs.summary();
  const counts = `Jobs on their list: ${found} found, ${saved} saved, ${filled} filled in, ${applied} applied, ${interview} with an interview.`;
  if (isCloud) return `${open.length} tabs are open.${found + saved + applied > 0 ? ` ${counts}` : ""}`;
  return [
    front?.screen && `They look at the ${SCREENS[front.screen]} screen of the browser.`,
    `Open tabs: ${open.slice(0, 12).map(nameOf).filter(Boolean).join("; ")}`,
    found + saved + applied > 0 && counts,
    best && `Best new match: ${best.title} at ${best.company}, ${best.points} of 100.`,
  ].filter(Boolean).join("\n");
}

/** What to say when the browser opens. Made here, without a model. */
handle("talk:brief", async () => {
  const hour = new Date().getHours();
  const { name, found, best, filled, interview } = await jobs.summary();
  const waiting = [...runs.values()].filter((run) => run.decide || run.answer).length;
  const todo = knowledge.get().todo.length;
  const changed = watch.list().filter((page) => page.changed > Date.now() - 86_400_000);
  if (changed.length > 0) changedPage = changed[0].url;
  const many = (number, one) => `${number} ${one}${number === 1 ? "" : "s"}`;
  const news = [
    waiting > 0 && `${many(waiting, "task")} wait${waiting === 1 ? "s" : ""} for your answer`,
    changed.length > 0 && `${changed.length === 1 ? new URL(changed[0].url).host : many(changed.length, "page")} changed since yesterday`,
    filled > 0 && `${many(filled, "application")} ${filled === 1 ? "is" : "are"} filled in but not sent`,
    interview > 0 && `you have ${many(interview, "interview")} coming up`,
    found > 0 && `${many(found, "job")} on your list, the best one at ${best.company}`,
    todo > 0 && `${many(todo, "task")} on your to-do list`,
  ].filter(Boolean).slice(0, 3);
  const first = name.split(" ")[0];
  const hello = `Good ${hour < 5 ? "night" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}${first ? `, ${first}` : ""}.`;
  return {
    text: news.length > 0 ? `${hello} ${news.join(", ").replace(/, ([^,]*)$/, " and $1").replace(/^./, (letter) => letter.toUpperCase())}. What shall we do?` : `${hello} What shall we do?`,
    ideas: [
      waiting > 0 && "Show the task",
      changed.length > 0 && "Open the page that changed",
      found + filled + interview > 0 && "Show my jobs",
    ].filter(Boolean).slice(0, 2),
  };
});

handle("jobs:get", async (_event, openId) => {
  const id = String(openId ?? "").slice(0, 300);
  control.lookAt(id);
  const show = jobToShow;
  jobToShow = null;
  return { ...(await jobs.get(id)), show };
});
handle("jobs:set-resume", (_event, text, name) => answer(async () => ({ done: await jobs.addResume({ name: String(name ?? ""), text: String(text) }) })));
handle("jobs:pick-resume", () =>
  answer(async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: "Pick your résumés",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Résumé", extensions: ["pdf", "docx", "tex", "txt", "md"] }],
    });
    if (canceled) return {};
    const problems = [];
    // The code first, because the PDF of the same résumé then finds it.
    for (const file of filePaths.slice(0, 20).sort((a, b) => Number(/\.tex$/i.test(b)) - Number(/\.tex$/i.test(a)))) {
      const name = path.basename(file);
      try {
        if ((await stat(file)).size > 15_000_000) throw new Error("That file is too big for a résumé.");
        const data = await readFile(file);
        const isPdf = /\.pdf$/i.test(name);
        await jobs.addResume({ name, text: /\.tex$/i.test(name) ? data.toString("utf8") : await readDocument(data, name), pdf: isPdf ? data : null });
      } catch (error) {
        problems.push(`${name}: ${error.message}`);
      }
    }
    if (problems.length > 0) throw new Error(problems.join(" "));
    return {};
  }),
);
/** The UI itself has no right to the clipboard. */
handle("clipboard:copy", (_event, text) => clipboard.writeText(String(text).slice(0, 200_000)));
/** The PDF of a résumé, to look at or to keep. */
handle("jobs:save-pdf", (_event, id) =>
  answer(async () => {
    const { name, pdf } = await jobs.pdfOf(String(id));
    if (!pdf) throw new Error("There is no PDF of this one yet.");
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, { title: "Save the PDF", defaultPath: path.join(app.getPath("downloads"), name), filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (!canceled) await writeFile(filePath, pdf);
    return {};
  }),
);
const jobWork = {
  "set-about": (about) => jobs.setAbout({ ...about }),
  "add-source": (given, name) => jobs.addSource(String(given), String(name ?? "")),
  "add-job": (job) => jobs.addJob({ ...job }),
  "set-text": (id, text) => jobs.setText(String(id), String(text ?? "")),
  "set-filters": (filters) => jobs.setFilters({ ...filters }),
  "set-source": (key, on) => jobs.setSource(String(key), on === true),
  "remove-company": (company) => jobs.removeCompany(String(company)),
  look: async () => {
    await jobs.look();
    void jobs.lookCloser().catch((error) => console.error("Jobs:", error.message));
  },
  "search-google": async () => {
    jobs.setSearch(true);
    try {
      const { added, known } = await searchGoogle();
      jobs.setSearch(false, added > 0 ? `I added ${added} ${added === 1 ? "job" : "jobs"} from Google. They say New.` : known > 0 ? "I had all of those already. Go to the next page on Google and press this again, then I read that one too." : "I saw nothing on Google that fits. Try another kind of job.");
    } catch (error) {
      jobs.setSearch(false, error.message);
      // They are looking at Google now, and not at the Jobs screen.
      if (!pageTabs().some(({ id, screen }) => screen === "jobs" && id === activeTabId)) sendToUi("browser:notice", error.message);
    }
  },
  "look-closer": () => jobs.lookCloser(),
  stop: () => jobs.stop(),
  "set-stage": (id, stage) => jobs.setStage(String(id), String(stage)),
  remove: (id) => jobs.remove(String(id)),
  write: (id) => jobs.write(String(id)),
  prepare: async (id, resumeId) => {
    const made = await jobs.prepare(String(id), String(resumeId ?? ""));
    const tab = pageTabs().find(({ screen }) => screen === "jobs");
    if (made) notify("Your résumé is ready", "Look at what I changed, then I can fill in the application.", tab?.id);
  },
  "save-tex": (id, tex) => jobs.saveTex(String(id), String(tex)),
  "undo-change": (id, change) => jobs.undoChange(String(id), String(change)),
  "change-resume": (id, change) => jobs.changeResume(String(id), { ...change }),
  "remove-resume": (id) => jobs.removeResume(String(id)),
  "save-answer": (question, text, old, company) => jobs.saveAnswer(String(question), String(text), String(old ?? ""), String(company ?? "")),
  "set-entry": (id, given) => jobs.setEntry(String(id ?? ""), { ...given }),
  "hide-entry": (id, hidden) => jobs.hideEntry(String(id), hidden === true),
  "add-lines": (id, text) => jobs.addLines(String(id), String(text)),
  "set-line": (id, old, text) => jobs.setLine(String(id), String(old), String(text ?? "")),
  "set-skill": (old, name) => jobs.setSkill(String(old ?? ""), String(name ?? "")),
  "add-text": (text, isNew) => jobs.addText(String(text), isNew === true),
  "database-text": () => jobs.databaseText(),
  "list-projects": (owner) => jobs.listProjects(String(owner ?? "")),
  "read-project": (link) => jobs.readProject(String(link)),
  "add-project": ({ id, name, link, lines }) => jobs.addProject({ id: String(id ?? ""), name: String(name), link: String(link), lines: Array.isArray(lines) ? lines.slice(0, 40) : [] }),
  "fill-about": () => jobs.fillAbout(),
  "save-letter": (id, letter) => jobs.saveLetter(String(id), letter),
  apply: applyFor,
};
handle("jobs:do", (_event, name, ...input) =>
  answer(async () => {
    if (!Object.hasOwn(jobWork, name)) throw new Error("Unknown action");
    const done = await jobWork[name](...input);
    // Only these have something to show.
    return ["list-projects", "read-project", "add-text", "database-text"].includes(name) ? { done } : {};
  }),
);

/** Once a day it looks for new jobs by itself, if the user wants that. */
async function checkJobs() {
  if (!mainWindow || !(await jobs.isDue())) return;
  const before = new Set((await jobs.summary()).ids);
  try {
    await jobs.look();
  } catch (error) {
    console.error("Jobs:", error.message);
    return;
  }
  const good = (await jobs.get()).found.filter((job) => !before.has(job.id) && job.points >= 60);
  if (good.length === 0) return;
  const text = `I found ${good.length} new job${good.length === 1 ? "" : "s"} that fit${good.length === 1 ? "s" : ""} you. The best is ${good[0].title} at ${good[0].company}.`;
  privacy.keep([text]);
  suggest({ text, ideas: ["Show my jobs"] });
  notify("New jobs for you", text, null);
}

/** One turn of the conversation with the user. What they ask for starts as a task in the UI. */
handle("talk:say", (_event, input) => {
  const words = String(input.words).trim().slice(0, TALK_LIMITS.words);
  if (!words) throw new Error("Invalid words");
  const tab = tabs.get(input.tabId);
  if (!tab) throw new Error("Unknown tab");
  const contents = tab.view?.webContents;
  lastChoices = { ...input.choices };
  const canSee = contents && isAllowedUrl(contents.getURL()) && !offLimits(contents.getURL());
  // What is said during an application can be an answer for it.
  const from = tab.job && input.work ? { ...input, choices: localOnly(input.choices), privacy: { cloudOn: false, approved: [] } } : input;
  return startRun(tab, from, async (run, shared) => {
    const [team, page] = await Promise.all([
      pickTeam(shared),
      // A page that hangs shouldn't hold up a "hello".
      canSee ? Promise.race([observePage(contents, { screenshot: false }), sleep(2_500, null)]).catch(() => null) : null,
    ]);
    run.stop.signal.throwIfAborted();
    let model = team.models.control;
    let mayUseCloud = true;
    if (model.provider && !(await shared.confirmCloud(cloudProviders(team.models, ["control"])))) {
      model = team.local.control;
      mayUseCloud = false;
      if (!model) throw new Error(NO_LOCAL_MODEL);
    }
    run.stop.signal.throwIfAborted();
    const relay = createRelay({ team, findSpare: shared.findSpare });
    for (;;) {
      shared.onEvent({ type: "talk-model", model: model.label, provider: model.provider });
      try {
        const current = model;
        const isCloud = Boolean(model.provider);
        const turn = {
          words,
          history: Array.isArray(input.history) ? input.history : [],
          page,
          known: knowledge.forTask(words, 300, { cloud: isCloud }),
          work: String(input.work ?? "").slice(0, 600),
        };
        const seen = isCloud ? privacy.forCloud(turn, await jobs.get(), Boolean(tab.job)) : turn;
        const { command, with: about, ...reply } = await talk({
          chat: (request) => team.chat({ ...request, model: current }),
          ...seen,
          around: await aroundHere(isCloud),
          pageTokens: model.pageTokens,
          onSay: (text) => shared.onEvent({ type: "talk-text", text }),
          signal: run.stop.signal,
        });
        if (reply.do !== "browser") {
          const note = privacy.note(seen.held ?? []);
          if (note) shared.onEvent({ type: "talk-text", text: ` ${note}` });
          return { ...reply, say: [reply.say, note].filter(Boolean).join(" ") };
        }
        const done = await control.chosen(command, about, words, { busy: Boolean(input.work) }).catch((error) => ({ say: error.message }));
        return { ...reply, do: "nothing", ...(done ?? { say: "I can't do that one from here. Tell me what you want in other words." }) };
      } catch (error) {
        run.stop.signal.throwIfAborted();
        const other = await relay.next(model, error, { job: "control", mayUseCloud });
        if (!other) throw error;
        model = other;
      }
    }
  });
});

/** The button that sends an application. */
const SENDS = /\b(submit|send)\b|^\s*apply( now)?\s*$/i;
/** The models the UI last asked for. */
let lastChoices = {};
const localOnly = (choices) => Object.fromEntries(Object.entries({ ...choices }).filter(([, model]) => !String(model).includes("::")));

/** What an agent may do with the browser itself, in the tab where it works. */
function useBrowser(run, command) {
  const tab = [...tabs.values()].find((item) => item.view && run.tabs.isIn(item.view.webContents));
  const contents = tab?.view.webContents;
  if (!contents || !isAllowedUrl(contents.getURL())) return "There is no page open here";
  if (command === "bookmark") {
    if (library.isBookmarked(contents.getURL())) return "It was a bookmark already";
    library.toggleBookmark(contents.getURL(), contents.getTitle());
  }
  if (command === "watch") watch.add(contents.getURL(), "hour");
  if (command === "mute") contents.setAudioMuted(true);
  if (command === "zoom_in" || command === "zoom_out") zoom(command === "zoom_in" ? 1 : -1, contents);
  update();
  return "Done";
}

handle("agent:start", async (_event, input) => {
  let goal = String(input.goal).trim().slice(0, TASK_LIMITS.goalChars);
  if (!goal) throw new Error("Invalid task");
  const tab = tabs.get(input.tabId);
  if (!tab?.view) throw new Error("Unknown tab");
  const contents = tab.view.webContents;
  const reason = offLimits(contents.getURL());
  if (reason) return { error: `${reason} Sign in yourself, then start the task again.` };
  if (agentIn(contents)) return { error: "An agent is already working on this page." };

  const isFromTab = goal === tab.goal;
  const onlyRead = tab.onlyRead && isFromTab;
  const job = isFromTab ? tab.job : null;
  let wasSent = false;
  let isClosed = false;
  lastChoices = { ...input.choices };
  // Only models on this laptop get to see the résumé.
  const from = job ? { ...input, choices: localOnly(input.choices), privacy: { cloudOn: false, approved: [] } } : input;
  const result = await startRun(tab, from, async (run, shared) => {
    run.goal = goal;
    run.isJob = Boolean(job);
    run.onlyRead = onlyRead;
    const policy = createPolicy({
      goal,
      byAgent: tab.byAgent && isFromTab,
      startUrl: contents.getURL(),
      onlyNamedSites: onlyRead || input.settings.onlyNamedSites === true,
      askEveryTime: input.settings.askEveryTime === true,
      rules: knowledge.rules(),
      agentsOff: knowledge.off(),
    });
    run.policy = onlyRead ? onlyReading(policy) : policy;
    run.tabs = createAgentTabs({ home: tab, policy: run.policy, onMove: update, browser: agentBrowser, signal: run.stop.signal });
    const models = createAgentModels({
      ...shared,
      goal,
      providers: Object.keys(PROVIDERS),
      policy: run.policy,
      search: searchModels,
      versionsOf: listVersions,
      isDownloading: () => download?.state === "working",
      choose: chooseModel,
      download(id, tag, job) {
        void startDownload(id, tag).then((state) => {
          if (state === "done") chooseModel(job, `hf.co/${id}:${tag}`);
          else if (state === "failed") sendToUi("browser:notice", `The model didn't download. ${download?.error ?? ""}`);
        });
      },
    });
    taskLog.add({ task: run.id, type: "start", goal: hideSecrets(goal.slice(0, 300)) });
    if (job?.application) {
      // At a second try the answers and the résumé can be newer, and the file may be gone.
      if (job.filled) Object.assign(job.application, await jobs.application(job.id));
      job.filled ??= new Map();
      const form = createForm(contents, { signal: run.stop.signal });
      const acting = Object.fromEntries(Object.entries(form).map(([name, work]) => [name, name === "url" ? work : (...args) => run.tabs.act(() => work(...args))]));
      const done = await fillApplication({
        ...job.application,
        filled: job.filled,
        form: acting,
        page: run.tabs.page,
        policy: run.policy,
        askEveryTime: input.settings.askEveryTime === true,
        askPerson: async (question, how) => {
          const said = await askPerson(run, question, how);
          privacy.keep([question, said]);
          return said;
        },
        confirm: (card) => askUser(run, { type: "action-approval", card }),
        chat: localChat,
        remember: ({ question, answer: said }) => jobs.remember(question, said, job.application.job.company),
        onEvent: shared.onEvent,
        log: (entry) => taskLog.add({ task: run.id, type: "action", ...entry }),
        signal: run.stop.signal,
        waitForUser: () => waitForUser(run),
        takeWords: () => run.words.splice(0),
      });
      if (!done.noForm) {
        wasSent = done.sent || done.isApplied === true;
        isClosed = done.isClosed === true;
        return { answer: done.answer, isPartial: done.isPartial, learn: null };
      }
      // Some pages are made in a way that plain code can't read. Then an agent tries it.
      goal = job.byHand;
    }
    const byTeam = await tryTeam(run, shared, { goal, settings: tab.byAgent && isFromTab ? { team: false } : input.settings, models });
    if (byTeam) return { ...byTeam, learn: null };
    return runTask({
      ...shared,
      goal,
      page: run.tabs.page,
      onlyRead,
      policy: run.policy,
      app: createAppActions({ knowledge, policy: run.policy, listTasks: listPastTasks, tabs: run.tabs, models, openScreen, useBrowser: (command) => useBrowser(run, command), onlyRead }),
      confirm: (card) => askUser(run, { type: "action-approval", card }),
      log: (entry) => {
        if (entry.approved && entry.action === "click" && SENDS.test(entry.target) && !/^(Not|You|Stopped)/.test(entry.result)) wasSent = true;
        return taskLog.add({ task: run.id, type: "action", ...entry });
      },
      takeWords: () => run.words.splice(0),
      askPerson: (question, how) => askPerson(run, question, how),
      details: job?.details ?? "",
      context: isFromTab && tab.byAgent ? "" : privacy.hint(input.context ?? ""),
      waitForUser: () => waitForUser(run),
      takeNotice: () => {
        const { notice } = run;
        run.notice = null;
        return notice;
      },
    });
  });
  if (job && mainWindow && !job.application?.job.wasSent && ("answer" in result || wasSent)) await jobs.setStage(job.id, wasSent ? "applied" : isClosed ? "closed" : "filled").catch(() => {});
  if (tab.todoId && isFromTab) {
    // A failed one stays on the list, and one the user stopped too.
    if (mainWindow) knowledge.endTodo(tab.todoId, "answer" in result ? "done" : "stopped" in result ? "stopped" : "failed");
    tab.todoId = null;
  }
  const end = "answer" in result ? (result.isPartial ? "Finished in part" : "Finished") : "stopped" in result ? "You stopped it" : result.error;
  taskLog.add({ task: input.runId, type: "end", result: end, answer: result.answer && hideSecrets(result.answer) });

  if (!("stopped" in result)) notify("answer" in result ? (result.isPartial ? "The agent did a part of it" : "The agent is done") : "The agent didn't finish", goal, tab.id);
  // The answer is under Earlier, so its tab can go, unless the user is looking at it.
  if (onlyRead && activeTabId !== tab.id) setTimeout(removeTab, 1_000, tab.id);

  if (job) privacy.keep([result.answer, result.error]);
  const { learn, ...shown } = result;
  // After a Stop or a problem, the next one waits for the user.
  void learnFrom(job ? null : learn).then(() => {
    // One that didn't work must not hold up the rest.
    if (!("stopped" in result)) startNextTask();
  });
  return shown;
});

/** Thinks back on a finished task. The user already has the answer by then. */
async function learnFrom(learn) {
  if (!learn) return;
  learning?.abort();
  const stop = new AbortController();
  learning = stop;
  try {
    await learn(stop.signal);
  } catch (error) {
    if (!stop.signal.aborted) console.error("Learning:", error.message);
  }
  if (learning === stop) learning = null;
}

/**
 * The agent wants to know something from the user. "" if they don't answer.
 * With `yourTurn` the page is theirs until then, to sign in for example.
 */
function askPerson(run, question, { choices = [], yourTurn = false } = {}) {
  return new Promise((resolve, reject) => {
    const { signal } = run.stop;
    if (signal.aborted) return reject(signal.reason);
    const end = (words) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      run.answer = null;
      if (yourTurn) {
        run.taken = false;
        run.userAt = Date.now() - USER_PAUSE_MS;
        run.userSeen = run.userAt;
      }
      sendToUi("assistant:event", { runId: run.id, type: "question", text: "", choices: [] });
      resolve(words);
    };
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(end, ANSWER_MS, "");
    signal.addEventListener("abort", stop, { once: true });
    run.answer = end;
    if (yourTurn) run.taken = true;
    sendToUi("assistant:event", { runId: run.id, type: "question", text: question, choices });
    // It can hold an answer about the person, and others may see the screen.
    notify("The agent has a question", run.isJob ? run.goal : question, run.homeId);
  });
}

/** Tells a working agent something more. */
handle("agent:say", (_event, runId, text) => {
  const run = runs.get(runId);
  // An answer for a form can be a few sentences.
  const words = String(text).trim().slice(0, run?.answer ? 3_000 : 500);
  if (!words || !run?.tabs) return;
  if (run.isJob) privacy.keep([words]);
  if (run.answer) return run.answer(words);
  run.words.push(words);
  sendToUi("assistant:event", { runId, type: "said", text: words });
});

/** The user takes the page over, for a login for example, or gives it back. */
handle("agent:take-over", (_event, runId, on) => {
  const run = runs.get(runId);
  if (!run?.tabs) return {};
  if (on === true) {
    run.taken = true;
    sendToUi("assistant:event", { runId, type: "taken" });
    return {};
  }
  const reason = offLimits(run.tabs.page.url());
  if (reason) return { error: "Finish here first. The agent can't go on while this page is open." };
  run.userAt = Date.now() - USER_PAUSE_MS;
  run.taken = false;
  return {};
});

/** The company that would turn speech into text, or null without a key for one. */
const ON_LAPTOP = "laptop";
handle("voice:who", async () => {
  // A model here hears it without sending it anywhere.
  if (await ollama.findListener()) return { id: ON_LAPTOP, name: "this laptop", isLocal: true };
  return cloud.findListener();
});

const MAX_RECORDING_BYTES = 8_000_000;
handle("voice:hear", (_event, providerId, wav, privacy) =>
  answer(async () => {
    if (providerId === ON_LAPTOP) {
      if (!(wav instanceof Uint8Array) || wav.length > MAX_RECORDING_BYTES) throw new Error("That recording is too long.");
      const model = await ollama.findListener();
      if (!model) throw new Error("The model that listens is gone. Try again.");
      return { text: (await ollama.hear(model, wav)).slice(0, TASK_LIMITS.goalChars) };
    }
    if (privacy?.cloudOn !== true || !privacy.approved?.includes(providerId)) throw new Error("You didn't allow that.");
    if (!(wav instanceof Uint8Array) || wav.length > MAX_RECORDING_BYTES) throw new Error("That recording is too long.");
    const text = await cloud.hear(String(providerId), wav).catch(async (error) => {
      const other = await cloud.findListener([providerId]);
      if (!other || !privacy.approved.includes(other.id)) throw error;
      return cloud.hear(other.id, wav);
    });
    return { text: text.slice(0, TASK_LIMITS.goalChars) };
  }),
);

/** The UI keeps which model does what, so it makes the change. */
const chooseModel = (job, model) => sendToUi("models:choose", { job, model });

const isOnItsOwn = () =>
  ruleValue(knowledge.rules(), RULES.startTasks) === "allow" && !knowledge.off().includes("Planner");

/** Starts a task whose time has come, one at a time. */
function startTimedTask() {
  if (!mainWindow || isBusy() || tabs.size >= MAX_TABS) return;
  const item = knowledge.takeDue();
  if (item) createTab({ todo: { ...item, kind: "timed" }, quiet: true });
}

/** A task that waits for the user doesn't hold up the others. */
const isBusy = () => [...runs.values()].some((run) => run.tabs && !run.decide) || [...tabs.values()].some((tab) => tab.todo);

/** Starts what an agent put on the list, one at a time, if the user lets it. */
function startNextTask() {
  if (!mainWindow || !isOnItsOwn()) return;
  const next = knowledge.nextTodo();
  if (!isBusy() && next) createTab({ todo: next.id, quiet: true });
}

handle("knowledge:get", () => knowledge.get());
handle("knowledge:import", (_event, old) => knowledge.importOld({ ...old }));
handle("knowledge:add-note", (_event, text) => answer(() => ({ added: knowledge.addNote({ text, by: "you" }) })));
handle("knowledge:remove-note", (_event, id) => knowledge.removeNote(id));
handle("knowledge:save-skill", (_event, { name, when, steps }) =>
  answer(() => {
    knowledge.saveSkill({ name, when, steps, by: "you" });
    return { saved: true };
  }),
);
handle("knowledge:set-skill", (_event, id, on) => knowledge.setSkill(id, on === true));
handle("knowledge:remove-skill", (_event, id) => knowledge.removeSkill(id));
handle("knowledge:set-agent", (_event, name, on) => knowledge.setAgent(name, on === true));
handle("knowledge:set-rule", (_event, key, value) => {
  knowledge.setRule(key, value);
  startNextTask();
});
handle("timed:add", (_event, { goal, time, days }) =>
  answer(() => {
    knowledge.addTimed({ goal, time: String(time), days: String(days) });
    return {};
  }),
);
handle("watch:list", () => watch.list());
handle("watch:add", (_event, { url, every }) =>
  answer(() => {
    watch.add(String(url), String(every));
    void checkPages();
    return {};
  }),
);
handle("watch:remove", (_event, id) => watch.remove(id));

/** What this app keeps about the user, and how much. */
handle("data:list", async () => {
  const { notes, skills } = knowledge.get();
  return [
    { id: "history", amount: library.count().history },
    { id: "bookmarks", amount: library.count().bookmarks },
    { id: "tasks", amount: (await taskLog.list()).length },
    { id: "notes", amount: notes.length },
    { id: "skills", amount: skills.filter(({ by }) => by !== "app").length },
    { id: "jobs", amount: (await jobs.list()).length + (await jobs.get()).resumes.length },
    { id: "cookies", amount: (await session.defaultSession.cookies.get({})).length },
    { id: "cache", amount: await session.defaultSession.getCacheSize(), isSize: true },
  ];
});
const CLEAR = {
  history: () => library.clearHistory(),
  tasks: () => taskLog.clear(),
  notes: () => knowledge.clearNotes(),
  jobs: () => jobs.clear(),
  cache: () => session.defaultSession.clearCache(),
  // The app's own settings are in the same place, and they stay.
  cookies: () =>
    session.defaultSession.clearData({
      dataTypes: ["cookies", "fileSystems", "indexedDB", "localStorage", "serviceWorkers", "webSQL"],
      excludeOrigins: [UI_URL.slice(0, -1)],
    }),
};
handle("data:clear", async (_event, id) => {
  if (!Object.hasOwn(CLEAR, id)) throw new Error("Unknown data");
  await CLEAR[id]();
});

/** Whether there is a newer Electron of the same kind. It only looks, and the user decides. */
let newestEngine = null;
async function findUpdate() {
  const response = await net.fetch("https://registry.npmjs.org/electron", {
    headers: { accept: "application/vnd.npm.install-v1+json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("The list of versions didn't load. Try again later.");
  const parts = (version) => version.split(".").map(Number);
  const now = parts(process.versions.electron);
  const newest = Object.keys((await response.json()).versions)
    .filter((version) => /^\d+\.\d+\.\d+$/.test(version) && parts(version)[0] === now[0])
    .sort((a, b) => parts(a)[1] - parts(b)[1] || parts(a)[2] - parts(b)[2])
    .at(-1);
  const [, minor, patch] = parts(newest ?? process.versions.electron);
  newestEngine = minor > now[1] || (minor === now[1] && patch > now[2]) ? newest : null;
  return newestEngine;
}
handle("app:about", () => ({ version: app.getVersion(), engine: process.versions.electron, chrome: process.versions.chrome, newest: newestEngine }));
handle("app:find-update", () => answer(async () => ({ newest: await findUpdate() })));

const WEEK_MS = 7 * 86_400_000;
/** Looks once a week, a while after the start. */
async function checkForUpdate() {
  const file = path.join(app.getPath("userData"), "update-check.json");
  try {
    const { time, newest, engine } = JSON.parse(fs.readFileSync(file, "utf8"));
    if (engine === process.versions.electron) newestEngine = newest ?? null;
    if (Date.now() - time < WEEK_MS) return;
  } catch {
    // It never looked before.
  }
  try {
    const newest = await findUpdate();
    fs.writeFileSync(file, JSON.stringify({ time: Date.now(), newest, engine: process.versions.electron }));
    if (newest) sendToUi("browser:notice", `There is a safer version of the engine (Electron ${newest}). Settings, About says how to get it.`);
  } catch (error) {
    console.error("Update check:", error.message);
  }
}

handle("timed:remove", (_event, id) => knowledge.removeTimed(id));
handle("todo:start", (_event, id) => {
  createTab({ todo: id });
});
handle("todo:remove", (_event, id) => {
  knowledge.takeTodo(id);
});
/** Gives a new tab the task it was opened for, once. */
handle("todo:take", (_event, tabId) => {
  const tab = tabs.get(tabId);
  if (!tab?.todo) return null;
  // One from the list may be written by an agent. The user wrote the others.
  const isFromList = typeof tab.todo !== "object";
  const item = isFromList ? knowledge.startTodo(tab.todo) : tab.todo;
  tab.onlyRead = item?.kind === "timed";
  tab.todoId = isFromList ? (item?.id ?? null) : null;
  tab.job = item?.kind === "job" ? { id: item.jobId, details: item.details, byHand: item.byHand, application: item.application } : null;
  tab.todo = null;
  tab.byAgent = isFromList;
  tab.goal = item?.goal;
  update();
  return item ? { goal: item.goal, context: String(item.context ?? "") } : null;
});

/** A task the user started while no page was open next to the conversation. */
handle("agent:start-in-tab", (_event, { goal, context }) => {
  const words = String(goal).trim().slice(0, TASK_LIMITS.goalChars);
  if (!words) throw new Error("Invalid task");
  return createTab({ todo: { kind: "you", goal: words, context: String(context ?? "").slice(0, 2_000) } }) !== null;
});

// The ones still going have a place of their own on the Tasks screen.
const listPastTasks = async () => (await taskLog.list()).filter(({ id }) => !runs.has(id));

handle("agent:list-tasks", listPastTasks);
handle("agent:remove-task", (_event, id) => taskLog.remove(String(id)));
handle("agent:clear-tasks", () => taskLog.clear());

handle("assistant:decide", (_event, runId, allowed) => {
  runs.get(runId)?.decide?.(allowed === true);
});

handle("assistant:stop", (_event, runId) => {
  runs.get(runId)?.stop.abort();
});

function checkProvider(id) {
  if (!Object.hasOwn(PROVIDERS, id)) throw new Error("Unknown provider");
}

// The UI learns that a key exists and how it ends, never the key itself.
handle("providers:list", () =>
  Promise.all(
    Object.entries(PROVIDERS).map(async ([id, { name, about, needsAccount }]) => {
      const login = await keys.get(id);
      return {
        id,
        name,
        about,
        needsAccount: needsAccount === true,
        keyEnd: login ? login.key.slice(-4) : null,
        signedIn: login?.signedIn === true,
        canSignIn: id === "huggingface" && keys.available,
      };
    }),
  ),
);

handle("providers:list-models", async (_event, id) => {
  checkProvider(id);
  try {
    const models = await cloud.listModels(id);
    return { models: models.map(({ ref, label, vision, free }) => ({ ref, label, vision, free })) };
  } catch (error) {
    return { error: error.message };
  }
});

handle("providers:save-key", async (_event, id, input) => {
  checkProvider(id);
  const key = String(input.key).trim();
  const account = String(input.account ?? "").trim();
  if (!/^[\x21-\x7e]{8,500}$/.test(key)) return { error: "That doesn't look like an API key." };
  if (PROVIDERS[id].needsAccount && !/^[0-9a-f]{32}$/i.test(account)) {
    return { error: "The account ID should be 32 letters and numbers." };
  }

  const login = { key, account };
  try {
    await cloud.check(id, login);
    await keys.set(id, login);
    return { saved: true };
  } catch (error) {
    cloud.forget(id);
    return { error: error.message };
  }
});

handle("providers:remove-key", async (_event, id) => {
  checkProvider(id);
  await keys.remove(id);
  cloud.forget(id);
});

// Opens in the user's normal browser, where they are already signed in.
handle("providers:open-key-page", (_event, id) => {
  checkProvider(id);
  return shell.openExternal(PROVIDERS[id].keyPage);
});

handle("ollama:list-models", async () => {
  try {
    // The screen says that it is starting, and asks again.
    if (!(await ollamaStarter.isUp())) {
      return { running: false, starting: await ollamaStarter.begin(), models: [], picks: pickModels([]) };
    }
    const models = await ollama.listModels();
    return { running: true, models, picks: pickModels(models) };
  } catch {
    return { running: false, models: [], picks: pickModels([]) };
  }
});

/** Turns a thrown error into something the UI can show. */
async function answer(work) {
  try {
    return await work();
  } catch (error) {
    return { error: error.message };
  }
}

let signingIn = null;

handle("providers:sign-in", async () => {
  signingIn?.abort();
  const stop = new AbortController();
  signingIn = stop;
  const result = await answer(async () => {
    await keys.signIn({
      signal: stop.signal,
      onCode({ code, page }) {
        sendToUi("providers:sign-in-code", code);
        void shell.openExternal(page);
      },
    });
    cloud.forget("huggingface");
    return { saved: true };
  });
  if (signingIn === stop) signingIn = null;
  return stop.signal.aborted ? { stopped: true } : result;
});

handle("providers:stop-sign-in", () => signingIn?.abort());

handle("models:search", (_event, words) =>
  answer(async () => {
    const query = String(words).trim().slice(0, 100);
    if (!query) throw new Error("Type a name first.");
    return { found: await searchModels(query) };
  }),
);

handle("models:versions", (_event, id) => answer(() => listVersions(String(id))));

const getLogins = () => createLogins(session.defaultSession.cookies);

handle("logins:list", () => getLogins().list());

handle("logins:sign-in", (_event, id) => {
  const logins = getLogins();
  if (!logins.has(id)) throw new Error("Unknown login");
  createTab({ url: logins.urlOf(id) });
});

handle("logins:sign-out", async (_event, id) => {
  const logins = getLogins();
  if (!logins.has(id)) throw new Error("Unknown login");
  await logins.signOut(id);
});

/**
 * The UI's own settings, such as which model does what. The UI of the installed
 * app has another address, so it can't see what the UI kept while developing.
 */
const settingsFile = () => path.join(app.getPath("userData"), "ui-settings.json");
let savingSettings = Promise.resolve();
/** One at a time, and a crash halfway leaves the old file. */
const saveSettingsCopy = (settings) => {
  savingSettings = savingSettings
    .catch(() => {})
    .then(() => writeFile(`${settingsFile()}.new`, JSON.stringify(settings), { mode: 0o600 }))
    .then(() => rename(`${settingsFile()}.new`, settingsFile()));
  return savingSettings;
};
const readSettingsCopy = async () => {
  try {
    return JSON.parse(await readFile(settingsFile(), "utf8"));
  } catch {
    return {};
  }
};

/** One download at a time. It goes on when the user leaves Settings. */
let download = null;

const downloadState = () =>
  download && {
    name: download.name,
    state: download.state,
    done: download.done,
    total: download.total,
    error: download.error,
  };

function changeDownload(current, change) {
  Object.assign(current, change);
  if (download === current) sendToUi("models:download", downloadState());
}

async function freeSpace() {
  const folder = process.env.OLLAMA_MODELS || app.getPath("home");
  const disk = await statfs(folder).catch(() => null);
  return disk ? disk.bavail * disk.bsize : Infinity;
}

/** Resolves to how it ended. */
const startDownload = (id, tag) =>
  fetchModel(`hf.co/${id}:${tag}`, async () => {
    // Look it up again, so only a file that is really in the list can be downloaded.
    const { versions } = await listVersions(String(id));
    const version = versions.find((item) => item.tag === tag);
    if (!version) throw new Error("That version isn't there any more.");
    return version.size;
  });

async function fetchModel(name, findSize) {
  if (download?.state === "working") throw new Error("Wait for the other download first.");
  const current = {
    name,
    state: "working",
    done: 0,
    total: 0,
    error: "",
    stop: new AbortController(),
  };
  download = current;
  try {
    const size = await findSize();
    if ((await freeSpace()) < size * 1.05) {
      throw new Error("There isn't enough free space on your disk.");
    }
    changeDownload(current, { total: size });
    await ollama.pull(current.name, {
      signal: current.stop.signal,
      onProgress: ({ done, total }) =>
        changeDownload(current, { done, total: Math.max(total, size) }),
    });
    changeDownload(current, { state: "done" });
  } catch (error) {
    if (current.stop.signal.aborted) changeDownload(current, { state: "stopped" });
    else changeDownload(current, { state: "failed", error: error.message });
  }
  return current.state;
}

handle("models:start-download", (_event, id, tag) =>
  answer(async () => {
    await startDownload(id, tag);
    return {};
  }),
);

// The name is fixed here, so nothing else can be asked for.
handle("models:add-best", () =>
  answer(async () => {
    await fetchModel(BEST_MODEL.name, async () => BEST_MODEL.size);
    return {};
  }),
);
handle("models:best", () => BEST_MODEL);

handle("models:stop-download", () => download?.stop.abort());
handle("models:get-download", downloadState);

// Windows shows this icon and name on the taskbar, instead of Electron's.
app.setAppUserModelId(APP_ID);

/** Shows a message right away, and says what Windows did with it. */
handle("app:test-message", async () => {
  if (!Notification.isSupported()) return { error: "Windows doesn't let this app show messages." };
  const message = new Notification({ title: "This is a test", body: "You'll get one like this when an agent is done.", icon: ICON });
  messages.add(message);
  const result = await new Promise((resolve) => {
    message.on("show", () => resolve({}));
    message.on("failed", (_event, error) => resolve({ error: `Windows didn't show it: ${String(error).slice(0, 200)}` }));
    message.on("close", () => messages.delete(message));
    setTimeout(resolve, 3_000, { error: "Windows didn't say whether it showed the message." });
    message.show();
  });
  if (result.error) messages.delete(message);
  return result;
});
/** The user has seen it. */
app.on("browser-window-focus", (_event, window) => window.flashFrame(false));

handle("settings:save-copy", (_event, settings) => saveSettingsCopy({ ...settings }));
handle("settings:get-copy", readSettingsCopy);

// Two copies at once would write over each other's files.
/** A site asks who the user is. By default Electron would just pick a certificate. */
app.on("select-client-certificate", (event, contents, url, list, callback) => {
  event.preventDefault();
  if (!mainWindow || guardOf(contents) || ![...tabs.values()].some((tab) => tab.view?.webContents === contents)) return callback();
  const choices = list.slice(0, 5);
  const choice = dialog.showMessageBoxSync(mainWindow, {
    type: "question",
    message: `${new URL(url).host} wants to know who you are`,
    detail: "Pick the certificate to show it, or none.",
    buttons: [...choices.map(({ subjectName }) => subjectName), "None"],
    defaultId: choices.length,
    cancelId: choices.length,
  });
  callback(choices[choice]);
});

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  void app.whenReady().then(() => {
    if (app.isPackaged) {
      serveUi();
      addToStartMenu({ appId: APP_ID, icon: ICON });
    }
    createWindow();
    void ollamaStarter.ready();
    setInterval(startTimedTask, TIMED_CHECK_MS);
    setInterval(checkPages, TIMED_CHECK_MS);
    setInterval(lookForForm, LOOK_MS);
    setInterval(checkJobs, 10 * 60_000);
    setTimeout(checkJobs, 60_000);
    if (!isDev) setTimeout(checkForUpdate, 60_000);
  });
} else {
  console.log("AI Agent Browser is already open.");
  app.quit();
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
