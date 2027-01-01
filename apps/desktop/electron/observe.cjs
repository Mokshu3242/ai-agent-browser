// Turns a web page into a small, bounded description that a model can use.
//
// Everything returned here was written by the page, so treat it as untrusted
// data. Hidden text is left out where it can be detected, but that does not
// make the rest safe to follow as instructions.

const { withDebugger } = require("./debugger.cjs");
const { listFrames, LIMITS: FRAME_LIMITS } = require("./frames.cjs");
const { offLimits, parseUrl } = require("./policy.cjs");

const LIMITS = {
  textChars: 20_000,
  nodesVisited: 50_000,
  candidates: 600,
  elements: 200,
  outline: 300,
  nameChars: 120,
  urlChars: 300,
  screenshotWidth: 1280,
  timeoutMs: 5_000,
  frameMs: 1_200,
  frameTextChars: 3_000,
  frameElements: 40,
};

const TEXT_FIELD_ROLES = new Set(["textbox", "searchbox", "spinbutton"]);
const INTERACTIVE_ROLES = new Set([
  ...TEXT_FIELD_ROLES,
  "button",
  "checkbox",
  "combobox",
  "link",
  "listbox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "slider",
  "switch",
  "tab",
  "treeitem",
  "date",
  "time",
]);
const OUTLINE_ROLES = new Set([
  "alert",
  "article",
  "banner",
  "complementary",
  "contentinfo",
  "dialog",
  "form",
  "heading",
  "image",
  "main",
  "navigation",
  "region",
  "search",
  "table",
]);

/**
 * Runs inside the page, in an isolated world, so the page's own scripts
 * can't change what these functions do. Must not use anything from outside.
 */
function pageTools() {
  function hidesContent(element, style) {
    if (style.display === "none" || Number(style.opacity) === 0) return true;
    if (parseFloat(style.fontSize) < 2) return true;
    if (/^inset\((50|100)%/.test(style.clipPath)) return true;
    if (style.display === "contents" || style.overflow === "visible") return false;

    // The usual "visually hidden" trick: a tiny box that clips its content.
    const box = element.getBoundingClientRect();
    return box.width <= 1 || box.height <= 1;
  }

  // Content above or left of the page can never be scrolled into view.
  function canBeSeen(box) {
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.right + scrollX > 0 &&
      box.bottom + scrollY > 0
    );
  }

  function parentOf(element) {
    return element.assignedSlot ?? element.parentElement ?? element.getRootNode().host;
  }

  function isVisible(element) {
    if (!canBeSeen(element.getBoundingClientRect())) return false;
    if (getComputedStyle(element).visibility !== "visible") return false;

    for (let current = element; current; current = parentOf(current)) {
      if (hidesContent(current, getComputedStyle(current))) return false;
    }
    return true;
  }

  function readText(maxChars, maxNodes) {
    const skipped = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "SELECT", "OPTION"]);
    const range = document.createRange();
    let text = "";
    let visited = 0;
    let truncated = false;

    function newLine() {
      if (text && !text.endsWith("\n")) text = `${text.trimEnd()}\n`;
    }

    function visit(node, style) {
      if (truncated) return;
      if (++visited > maxNodes || text.length > maxChars) {
        truncated = true;
        return;
      }

      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.data.trim()) {
          if (text && !/\s$/.test(text)) text += " ";
          return;
        }
        if (style.visibility !== "visible" || /^rgba\(.*, 0\)$|\/ 0\)$/.test(style.color)) return;
        range.selectNodeContents(node);
        if (!canBeSeen(range.getBoundingClientRect())) return;
        const words = node.data.replace(/\s+/g, " ");
        text += /\s$/.test(text) || !text ? words.trimStart() : words;
        return;
      }

      if (node.nodeType !== Node.ELEMENT_NODE || skipped.has(node.tagName)) return;
      // Whatever the user is typing stays private.
      if (node.isContentEditable) return;
      if (node.tagName === "BR") return newLine();

      const own = getComputedStyle(node);
      if (hidesContent(node, own)) return;

      const isBlock = !/^(inline|contents)/.test(own.display);
      const isCell = own.display === "table-cell";
      if (isBlock && !isCell) newLine();

      const assigned = node.tagName === "SLOT" ? node.assignedNodes() : [];
      const children = node.shadowRoot?.childNodes ?? (assigned.length ? assigned : node.childNodes);
      for (const child of children) visit(child, own);

      if (isCell) text += " ";
      else if (isBlock) newLine();
    }

    if (document.body) visit(document.body, getComputedStyle(document.body));
    return { text: text.trim().slice(0, maxChars), truncated: truncated || text.length > maxChars };
  }

  function describe(...elements) {
    return elements.map((element) => {
      if (!(element instanceof Element)) return null;
      // Many pages hide the real checkbox and draw their own on its label.
      const isBox = element instanceof HTMLInputElement && /^(checkbox|radio)$/.test(element.type);
      const shown = isVisible(element) ? element : isBox ? [...element.labels].find((label) => isVisible(label)) : null;
      if (!shown) return null;

      const box = shown.getBoundingClientRect();
      const type = element instanceof HTMLInputElement ? element.type : null;
      // Say that a field has something in it, never what.
      const isField = "value" in element && /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName);
      const link = element.closest("a[href]");

      return {
        type: type ?? (element instanceof HTMLTextAreaElement ? "textarea" : element.isContentEditable ? "text-block" : null),
        filled: isField && !["checkbox", "radio", "button", "submit", "reset"].includes(type)
          ? element.value !== ""
          : null,
        url: link && /^https?:$/.test(link.protocol) ? link.href : null,
        box: [box.x, box.y, box.width, box.height].map(Math.round),
        inView:
          box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth,
      };
    });
  }

  /** Covers what was typed, while a picture is taken. */
  function mask(on) {
    document.querySelectorAll("[data-agent-layer=mask]").forEach((old) => old.remove());
    if (!on) return;
    const host = document.createElement("div");
    host.dataset.agentLayer = "mask";
    host.style.cssText = "all: initial; position: absolute; left: 0; top: 0; z-index: 2147483647; pointer-events: none";
    const root = host.attachShadow({ mode: "closed" });
    const all = [document];
    for (const part of all) for (const { shadowRoot } of part.querySelectorAll("*")) if (shadowRoot) all.push(shadowRoot);
    for (const field of all.flatMap((part) => [...part.querySelectorAll("input, textarea, [contenteditable], iframe, frame")])) {
      // This can't see what is typed inside a frame, so the whole frame is covered.
      const typed = /^I?FRAME$/.test(field.tagName) || "value" in field ? field.value !== "" : field.isContentEditable && field.innerText.trim();
      if (!typed || /^(checkbox|radio|button|submit|reset|image|hidden|range|color)$/.test(field.type)) continue;
      const rect = field.getBoundingClientRect();
      const cover = document.createElement("div");
      cover.style.cssText = `position: absolute; background: #888; left: ${rect.left + scrollX}px; top: ${rect.top + scrollY}px; width: ${rect.width}px; height: ${rect.height}px`;
      root.append(cover);
    }
    document.documentElement.append(host);
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
      setTimeout(resolve, 300);
    });
  }

  /** Where the inside of a frame starts, or null if it isn't in sight. */
  function insideOf(frame) {
    if (!isVisible(frame)) return null;
    const box = frame.getBoundingClientRect();
    return { x: box.x + frame.clientLeft, y: box.y + frame.clientTop, width: box.width, height: box.height };
  }

  function viewport() {
    return {
      width: innerWidth,
      height: innerHeight,
      scrollY: Math.round(scrollY),
      pageHeight: document.documentElement.scrollHeight,
      // In mail and chat, an area in the page scrolls instead of the page.
      innerMore: [...document.querySelectorAll("*")].some(
        (area) =>
          area.scrollHeight - area.clientHeight - area.scrollTop > 5 &&
          area.clientWidth * area.clientHeight > 20_000 &&
          /auto|scroll/.test(getComputedStyle(area).overflowY),
      ),
    };
  }

  return { readText, describe, viewport, mask, insideOf };
}

/** Removes characters that are invisible or that reorder text on screen. */
function clean(value, maxChars) {
  const text = String(value ?? "")
    .normalize("NFC")
    // Control, zero-width, bidi, soft hyphen and "tag" characters.
    .replace(
      /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u{E0000}-\u{E007F}]/gu,
      "",
    );
  return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text;
}

function cleanName(value) {
  return clean(value, LIMITS.nameChars * 4).replace(/\s+/g, " ").trim().slice(0, LIMITS.nameChars);
}

const SECRET_PART = /(^|[_-])(token|secret|password|passwd|pwd|sig|signature|session|sessionid|sid|jwt|otp|auth|authorization|credential|api_?key|ticket|assertion|code)$/i;

function cleanUrl(value) {
  if (!URL.canParse(value)) return "";
  const url = new URL(value);
  url.username = "";
  url.password = "";
  // Some addresses hold a key to an account.
  for (const name of [...url.searchParams.keys()]) {
    if (SECRET_PART.test(name)) url.searchParams.set(name, "hidden");
  }
  if (/[=&]/.test(url.hash) && SECRET_PART.test(url.hash.slice(1).split("=")[0])) url.hash = "";
  return clean(url.href, LIMITS.urlChars);
}

// Element ids per page. The counter never goes back, so an id from an old
// page can't point at something on a new one. Two frames can use the same node
// numbers, so the frame is part of the key.
const idStores = new WeakMap();
const keyOf = (nodeId, frameId = "") => `${frameId} ${nodeId}`;

function idsFor(contents) {
  let store = idStores.get(contents);
  if (!store) {
    store = { next: 1, byNode: new Map() };
    idStores.set(contents, store);
    contents.on("did-navigate", () => store.byNode.clear());
    contents.on("did-frame-navigate", (_event, _url, _code, _text, isMainFrame) => {
      if (isMainFrame) return;
      for (const key of store.byNode.keys()) if (!key.startsWith(" ")) store.byNode.delete(key);
    });
  }
  return store;
}

function elementId(store, nodeId, frameId) {
  const key = keyOf(nodeId, frameId);
  let id = store.byNode.get(key);
  if (!id) {
    id = `e${store.next++}`;
    store.byNode.set(key, id);
  }
  return id;
}

function property(node, name) {
  return node.properties?.find((item) => item.name === name)?.value.value;
}

/** Picks the useful nodes from the accessibility tree, in page order. */
function pickNodes(axNodes) {
  const byId = new Map(axNodes.map((node) => [node.nodeId, node]));
  const picked = [];

  function visit(node, depth) {
    if (!node || picked.length >= LIMITS.candidates) return;

    let role = node.role?.value ?? "";
    if (role === "img") role = "image";
    // The parts of a date are one field here.
    if (role === "Date" || role === "DateTime") role = "date";
    if (role === "InputTime") role = "time";
    if (role === "generic" && property(node, "focusable")) role = "clickable";

    const interactive = INTERACTIVE_ROLES.has(role) || role === "clickable";
    const name = cleanName(node.name?.value);
    const useful = interactive || (OUTLINE_ROLES.has(role) && (name || role === "main"));

    if (!node.ignored && useful && node.backendDOMNodeId) {
      picked.push({ node, role, name, depth, interactive });
      depth += 1;
    }
    // What is inside a text field is what the user typed.
    if (TEXT_FIELD_ROLES.has(role) || role === "date" || role === "time") return;
    for (const childId of node.childIds ?? []) visit(byId.get(childId), depth);
  }

  visit(axNodes.find((node) => !node.parentId), 0);
  return picked;
}

async function takeScreenshot(send) {
  const { cssVisualViewport } = await send("Page.getLayoutMetrics");
  const { clientWidth: width, clientHeight: height, pageX, pageY } = cssVisualViewport;
  if (!width || !height) return null;

  const { data } = await send("Page.captureScreenshot", {
    format: "jpeg",
    quality: 70,
    clip: {
      x: pageX,
      y: pageY,
      width,
      height,
      scale: Math.min(1, LIMITS.screenshotWidth / width),
    },
  });
  return `data:image/jpeg;base64,${data}`;
}

/** Reads one document: the page itself, or a frame in it. */
async function readDocument(send, frameId, { isFrame, textChars, elements: mostElements }, contents) {
  const { executionContextId } = await send("Page.createIsolatedWorld", { frameId, worldName: "page-reader" });
  const { result: tools } = await send("Runtime.evaluate", {
    expression: `(${pageTools})()`,
    contextId: executionContextId,
    objectGroup: "page-reader",
  });

  async function call(method, args = []) {
    const { result, exceptionDetails } = await send("Runtime.callFunctionOn", {
      objectId: tools.objectId,
      functionDeclaration: `function (...args) { return this.${method}(...args); }`,
      arguments: args,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(`Page reader failed in ${method}`);
    return result.value;
  }

  const words = await call("readText", [{ value: textChars }, { value: LIMITS.nodesVisited }]);
  const viewport = await call("viewport");
  const { nodes } = await send("Accessibility.getFullAXTree", isFrame ? { frameId } : {});
  const picked = pickNodes(nodes);
  const handles = await Promise.all(
    picked.map(({ node }) =>
      send("DOM.resolveNode", {
        backendNodeId: node.backendDOMNodeId,
        executionContextId,
        objectGroup: "page-reader",
      }).then(
        ({ object }) => ({ objectId: object.objectId }),
        // The element was removed while we were reading.
        () => ({ value: null }),
      ),
    ),
  );
  const details = await call("describe", handles);

  const store = idsFor(contents);
  const elements = [];
  const outline = [];
  let shortened = picked.length >= LIMITS.candidates;

  // On a long page, what is on the screen comes first.
  const usable = picked.map((_item, index) => index).filter((index) => picked[index].interactive && details[index]);
  const kept = new Set(
    [...usable.filter((index) => details[index].inView), ...usable.filter((index) => !details[index].inView)].slice(0, mostElements),
  );

  picked.forEach(({ node, role, name, depth, interactive }, index) => {
    const detail = details[index];
    if (!detail) return;

    let id = null;
    if (interactive) {
      if (!kept.has(index)) {
        shortened = true;
        return;
      }
      id = elementId(store, node.backendDOMNodeId, isFrame ? frameId : undefined);
      elements.push({
        id,
        role,
        // Browsers put the chosen file's name in here.
        name: detail.type === "file" ? "File upload" : name,
        type: detail.type,
        url: role === "link" && detail.url ? cleanUrl(detail.url) : null,
        filled: detail.filled,
        checked: property(node, "checked") ?? null,
        disabled: property(node, "disabled") === true,
        box: detail.box,
        inView: detail.inView,
      });
    }

    if (outline.length >= LIMITS.outline) {
      shortened = true;
      return;
    }
    outline.push({
      depth,
      role,
      name: detail.type === "file" ? "File upload" : name,
      level: property(node, "level") ?? null,
      id,
    });
  });
  return { call, words, viewport, elements, outline, shortened };
}

/** Reads the frames that are in sight. One that fails is only named. */
async function readFrames(contents, send, call) {
  const read = [];
  const { frames } = await listFrames(contents, send);
  for (const { frameId, url, sessionId } of frames) {
    if (read.length >= FRAME_LIMITS.frames) break;
    // Logins and AI chats stay out of sight here too.
    if (!parseUrl(url) || offLimits(url)) continue;
    let isInSight = false;
    try {
      const { backendNodeId } = await send("DOM.getFrameOwner", { frameId });
      const { object } = await send("DOM.resolveNode", { backendNodeId, executionContextId: call.contextId });
      const place = await call("insideOf", [{ objectId: object.objectId }]);
      if (!place || place.width < FRAME_LIMITS.minWidth || place.height < FRAME_LIMITS.minHeight) continue;
      isInSight = true;
      const inFrame = (method, params) => send(method, params, sessionId);
      const wait = new Promise((_resolve, reject) => setTimeout(reject, LIMITS.frameMs, new Error("The frame is too slow.")).unref());
      const part = await Promise.race([
        readDocument(inFrame, frameId, { isFrame: true, textChars: LIMITS.frameTextChars, elements: LIMITS.frameElements }, contents),
        wait,
      ]);
      const { host } = new URL(url);
      if (!part.words.text && part.elements.length === 0) continue;
      read.push({
        host,
        text: part.words.text,
        elements: part.elements.map((element) => ({
          ...element,
          frame: host,
          box: [element.box[0] + Math.round(place.x), element.box[1] + Math.round(place.y), element.box[2], element.box[3]],
        })),
      });
    } catch {
      // It was removed, or it is still loading. The agent should know that something is there.
      if (isInSight) read.push({ host: new URL(url).host, text: "(This frame couldn't be read. It may still be loading.)", elements: [] });
    }
  }
  return read;
}

async function readPage(contents, send, wantScreenshot) {
  const { frameTree } = await send("Page.getFrameTree");
  const mainId = frameTree.frame.id;
  const page = await readDocument(send, mainId, { isFrame: false, textChars: LIMITS.textChars, elements: LIMITS.elements }, contents);
  const { executionContextId } = await send("Page.createIsolatedWorld", { frameId: mainId, worldName: "page-reader" });
  const call = Object.assign((...args) => page.call(...args), { contextId: executionContextId });
  const frames = await readFrames(contents, send, call).catch(() => []);
  const framesText = frames.filter(({ text }) => text).map(({ host, text }) => `\n\nIn a frame from ${host}:\n${text}`).join("");

  let screenshot = null;
  if (wantScreenshot) {
    // What was typed isn't for models, not even in a picture.
    await call("mask", [{ value: true }]);
    try {
      screenshot = await takeScreenshot(send);
    } finally {
      await call("mask", [{ value: false }]).catch(() => {});
    }
  }

  return {
    title: cleanName(contents.getTitle()),
    url: cleanUrl(contents.getURL()),
    readAt: new Date().toISOString(),
    viewport: page.viewport,
    text: clean(page.words.text + framesText, LIMITS.textChars),
    elements: [...page.elements, ...frames.flatMap(({ elements }) => elements)],
    outline: page.outline,
    screenshot,
    truncated: { text: page.words.truncated, elements: page.shortened },
  };
}

const running = new WeakMap();

/**
 * Reads the page in a tab. Never changes the page.
 * @param {Electron.WebContents} contents
 * @param {{ screenshot?: boolean, timeoutMs?: number }} [options]
 */
function observePage(contents, { screenshot = true, timeoutMs = LIMITS.timeoutMs } = {}) {
  const current = running.get(contents);
  if (current && (current.screenshot || !screenshot)) return current.promise;

  const promise = withDebugger(contents, timeoutMs, async (send) => {
    const url = contents.getURL();
    const observation = await readPage(contents, send, screenshot);
    if (contents.getURL() !== url) throw new Error("The page changed while it was being read.");
    return observation;
  }).finally(() => {
    if (running.get(contents)?.promise === promise) running.delete(contents);
  });
  running.set(contents, { promise, screenshot });
  return promise;
}

/** The DOM node behind an element id and its frame, or null if the page has moved on. */
function nodeFor(contents, id) {
  for (const [key, known] of idsFor(contents).byNode) {
    if (known !== id) continue;
    const [frameId, nodeId] = key.split(" ");
    return { nodeId: Number(nodeId), frameId: frameId || null };
  }
  return null;
}

module.exports = { observePage, nodeFor, cleanName, cleanUrl, LIMITS };
