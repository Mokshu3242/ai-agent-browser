// The only things an agent can do to a page. It names an element by the id from
// the page reader. It can't run code or pick a spot on the screen, and Enter is its only key.

const { setTimeout: sleep } = require("timers/promises");
const { withDebugger } = require("./debugger.cjs");
const { listFrames } = require("./frames.cjs");
const { offLimits } = require("./policy.cjs");
const { cleanName, nodeFor, observePage } = require("./observe.cjs");

const TIMEOUT_MS = 5_000;
const LOAD_MS = 15_000;

/** The action can't be done. The agent gets the message and may try something else. */
class ActionError extends Error {}

/**
 * Runs inside the page, in an isolated world, so the page's own scripts
 * can't change what these functions do. Must not use anything from outside.
 */
function actionTools() {
  const SECRET = /pass(word|code|phrase)|\bpin\b|card.?(number|no\b)|\bcv[vc]\b|security.?code|\biban\b|\bssn\b|\botp\b|one.?time/i;
  const FIELDS = "input, textarea, select";
  const NO_VALUE = ["hidden", "button", "submit", "reset", "image"];

  // A form's own properties can be replaced by fields with the same name.
  const attribute = (element, name) => Element.prototype.getAttribute.call(element, name);

  function closest(element, selector) {
    let current = element;
    while (current) {
      if (current instanceof Element && Element.prototype.matches.call(current, selector)) {
        return current;
      }
      current = current.assignedSlot ?? current.parentElement ?? current.getRootNode().host;
    }
    return null;
  }

  function labelOf(field) {
    // A label can wrap its field. Leave out the choices of a list.
    const label = field.labels?.[0]?.cloneNode(true);
    label?.querySelectorAll(FIELDS).forEach((inner) => inner.remove());
    return (
      label?.textContent.trim() ||
      attribute(field, "aria-label") ||
      attribute(field, "placeholder") ||
      attribute(field, "name") ||
      "Field"
    ).trim();
  }

  function isSecret(field) {
    const autocomplete = attribute(field, "autocomplete") ?? "";
    return (
      field.type === "password" ||
      /cc-|password|one-time-code/.test(autocomplete) ||
      SECRET.test([labelOf(field), attribute(field, "name"), attribute(field, "id")].join(" "))
    );
  }

  function isChanged(field) {
    if (field.type === "checkbox" || field.type === "radio") {
      return field.checked !== field.defaultChecked;
    }
    if (field.tagName === "SELECT") {
      // Without a default, a list starts on its first option.
      const options = [...field.options];
      const start = Math.max(0, options.findLastIndex((option) => option.defaultSelected));
      return field.selectedIndex !== start;
    }
    return field.value !== field.defaultValue;
  }

  function valueOf(field) {
    if (field.type === "checkbox" || field.type === "radio") return field.checked ? "Yes" : "";
    if (field.type === "file") return [...field.files].map((file) => file.name).join(", ");
    if (field.tagName === "SELECT") return field.selectedOptions[0]?.label ?? "";
    return field.value;
  }

  const fieldsWhere = (test) =>
    [...document.querySelectorAll(FIELDS)].filter(
      (field) => !NO_VALUE.includes(field.type) && test(field),
    );

  const show = (fields) =>
    fields
      .filter((field) => valueOf(field) !== "")
      .slice(0, 30)
      .map((field) => ({
        label: labelOf(field).slice(0, 80),
        value: isSecret(field) ? "(hidden)" : valueOf(field).slice(0, 300),
      }));

  /** What pressing Enter in this field would do. Null if it only adds a line. */
  function enterIn(field) {
    if (field.tagName !== "INPUT" || ["checkbox", "radio", "file"].includes(field.type)) return null;
    const { form } = field;
    const formFields = form ? fieldsWhere((other) => other.form === form) : [];
    const typed = formFields.filter((other) => !["checkbox", "radio"].includes(other.type));
    const looksLikeSearch =
      field.type === "search" ||
      closest(field, "[role=search], search") !== null ||
      /\b(search|find)\b/i.test(labelOf(field));
    // A form with neither is run by a script, which can do anything.
    const method = form && (attribute(form, "method") ?? (attribute(form, "action") ? "get" : ""));
    const isGet = method?.toLowerCase() === "get";
    return {
      sendsTo: new URL((form && attribute(form, "action")) || location.href, document.baseURI).href,
      // The words only end up in the address, or the page says that it is a search.
      search: typed.length <= 1 && (looksLikeSearch || isGet),
      fields: show(formFields.filter((other) => other !== field)),
    };
  }

  /** Messages are often written in an editor, which isn't a field. */
  const editors = () =>
    [...document.querySelectorAll("[contenteditable]")]
      .filter((editor) => editor.isContentEditable && !editor.parentElement?.isContentEditable && editor.innerText.trim())
      .slice(0, 5)
      .map((editor) => ({
        label: (attribute(editor, "aria-label") || "Text").slice(0, 80),
        value: editor.innerText.trim().slice(0, 600),
      }));

  /** What the policy needs to know about an element, right now. */
  function inspect(element) {
    if (!element.isConnected) return null;

    const link = closest(element, "a[href]");
    const button = closest(element, "button, input");
    const isField =
      Element.prototype.matches.call(element, FIELDS) && !NO_VALUE.includes(element.type);
    const form = button?.form ?? null;
    const submits = form !== null && ["submit", "image"].includes(button.type);
    const formFields = form ? fieldsWhere((field) => field.form === form) : [];
    const typed = formFields.filter((field) => !["checkbox", "radio"].includes(field.type));
    const editable = element.isContentEditable;

    return {
      disabled: closest(element, ":disabled, [aria-disabled=true]") !== null,
      // Many buttons are made from a link that goes nowhere.
      link: link && /^https?:$/.test(link.protocol) && !/^#?$/.test(attribute(link, "href").trim()) ? link.href : null,
      newWindow: link !== null && !["", "_self", "_top", "_parent"].includes(link.target),
      submits,
      sendsTo: submits
        ? new URL(
            attribute(button, "formaction") || attribute(form, "action") || location.href,
            document.baseURI,
          ).href
        : null,
      // One search box and nothing else is as harmless as a link.
      search:
        submits &&
        typed.length === 1 &&
        (typed[0].type === "search" || closest(form, "[role=search], search") !== null),
      fields: show(submits ? formFields : fieldsWhere(isChanged)),
      written: link || isField || editable ? [] : editors(),
      field: isField || editable
        ? {
            kind: editable ? "text" : element.type,
            secret: isField && isSecret(element),
            value: editable ? element.innerText.trim() : valueOf(element),
          }
        : null,
      enter: isField ? enterIn(element) : null,
      language: attribute(document.documentElement, "lang") ?? "",
    };
  }

  const parentOf = (node) => node.assignedSlot ?? node.parentElement ?? node.getRootNode().host;

  function elementAt(x, y) {
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot?.elementFromPoint(x, y)) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (inner === hit) break;
      hit = inner;
    }
    return hit;
  }

  /** A few words that tell a person what is in the way. */
  function describeCover(hit) {
    let words = "";
    for (let current = hit; current && current !== document.body; current = parentOf(current)) {
      const heading = current.querySelector("h1, h2, h3, h4, [role=heading]")?.textContent;
      words = (attribute(current, "aria-label") || heading || words || current.innerText || "").trim();
      if (heading || attribute(current, "aria-label")) break;
    }
    return words.slice(0, 60);
  }

  /** Brings an element into view and finds a spot where a click really hits it. */
  function findSpot(element) {
    element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    let cover = null;
    // Many pages hide the real checkbox and draw their own on its label.
    const isBox = element instanceof HTMLInputElement && /^(checkbox|radio)$/.test(element.type);
    const boxes = [...element.getClientRects(), ...(isBox ? [...element.labels].flatMap((label) => [...label.getClientRects()]) : [])];
    for (const box of boxes) {
      // The middle first. Often only a part is covered.
      for (const [across, down] of [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]]) {
        const x = box.x + box.width * across;
        const y = box.y + box.height * down;
        const hit = elementAt(x, y);
        for (let current = hit; current; current = parentOf(current)) {
          if (current === element || (isBox && [...element.labels].includes(current))) return { x, y };
        }
        cover ??= hit;
      }
    }
    return { cover: cover ? describeCover(cover) : "" };
  }

  /** Leaving a field closes the list of suggestions under it. */
  function leaveField() {
    let current = document.activeElement;
    while (current?.shadowRoot?.activeElement) current = current.shadowRoot.activeElement;
    if (current && current !== document.body) current.blur();
  }

  const changed = (element) => {
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  };

  /** Picks from a list. Returns the closest choices if it isn't one of them. */
  function choose(element, wanted) {
    const plain = (text) => text.trim().toLowerCase();
    const options = [...element.options];
    const names = element.multiple ? wanted.split(/\s*[,;]\s*/) : [wanted];
    const found = names.map((name) => options.find((item) => plain(item.label) === plain(name) || plain(item.value) === plain(name)));
    if (found.includes(undefined)) {
      const words = plain(wanted).split(/\W+/).filter((word) => word.length > 1);
      const initials = (text) => text.split(/\s+/).filter((word) => !/^(of|and|the)$/i.test(word)).map((word) => word[0]).join("").toLowerCase();
      const score = ({ label }) =>
        words.filter((word) => plain(label).includes(word)).length * 2 + (words.some((word) => initials(label).startsWith(word)) ? 1 : 0);
      return [...options].sort((a, b) => score(b) - score(a)).slice(0, 30).map((item) => item.label);
    }
    if (element.multiple) for (const item of options) item.selected = found.includes(item);
    else element.value = found[0].value;
    changed(element);
    return null;
  }

  /** Fields such as a date or a slider take a value, not letters. Returns what they show now. */
  function setValue(element, value) {
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    const before = element.value;
    set.call(element, value);
    const now = element.value;
    if (now === "" || (element.type === "range" && Number(now) !== Number(value))) set.call(element, before);
    else changed(element);
    return now;
  }

  /** Whether the field took the text. A page may shorten or change it. */
  function shows(element, text) {
    const squeeze = (value) => value.replace(/\s+/g, "");
    return squeeze(element.isContentEditable ? element.innerText : element.value) === squeeze(text);
  }

  /** Resolves when the page has stopped changing for a moment. */
  function quiet(most) {
    return new Promise((resolve) => {
      const end = () => {
        watcher.disconnect();
        clearTimeout(timer);
        clearTimeout(last);
        resolve(true);
      };
      let timer = setTimeout(end, 250);
      const last = setTimeout(end, most);
      const watcher = new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(end, 250);
      });
      watcher.observe(document, { subtree: true, childList: true, characterData: true });
    });
  }

  /** Where the inside of a frame starts. */
  function insideOf(frame) {
    frame.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const box = frame.getBoundingClientRect();
    return { x: box.x + frame.clientLeft, y: box.y + frame.clientTop };
  }
  /** Whether nothing of the page lies on top of the frame here. */
  const isOnTop = (frame, x, y) => elementAt(x, y) === frame;

  /** A page ignores clicks until it has been drawn. */
  function drawn() {
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
      setTimeout(resolve, 500, false);
    });
  }

  function selectAll(element) {
    if (element.isContentEditable) getSelection().selectAllChildren(element);
    else element.select();
  }

  function scroll(direction) {
    const sign = direction === "up" ? -1 : 1;
    const move = (area, height) => {
      const before = area.scrollTop;
      area.scrollBy({ top: height * 0.8 * sign, behavior: "instant" });
      return area.scrollTop !== before;
    };
    if (move(document.scrollingElement ?? document.documentElement, innerHeight)) return true;
    // In mail and chat, the page stays and an area in it scrolls.
    const size = (area) => area.clientWidth * area.clientHeight;
    return [...document.querySelectorAll("*")]
      .filter((area) => area.scrollHeight > area.clientHeight + 5 && size(area) > 20_000)
      .filter((area) => /auto|scroll/.test(getComputedStyle(area).overflowY))
      .sort((a, b) => size(b) - size(a))
      .some((area) => move(area, area.clientHeight));
  }

  /** A layer on top of the page. The page can't read it, and clicks go through it. */
  function addLayer(kind) {
    document.querySelectorAll(`[data-agent-layer="${kind}"]`).forEach((old) => old.remove());
    const host = document.createElement("div");
    host.dataset.agentLayer = kind;
    host.setAttribute("aria-hidden", "true");
    Object.assign(host.style, { all: "initial", position: "absolute", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none" });
    document.documentElement.append(host);
    return { host, root: host.attachShadow({ mode: "closed" }) };
  }

  function addBox(root, style, text = "") {
    const box = document.createElement("div");
    Object.assign(box.style, { position: "absolute", boxSizing: "border-box", pointerEvents: "none", ...style });
    box.textContent = text;
    root.append(box);
    return box;
  }

  /** Shows where the agent clicks. */
  function showClick(x, y) {
    const { host, root } = addLayer("click");
    const ring = addBox(root, {
      left: `${x + scrollX - 18}px`, top: `${y + scrollY - 18}px`, width: "36px", height: "36px",
      border: "3px solid #a78bfa", borderRadius: "50%", background: "rgb(167 139 250 / 0.25)",
    });
    ring.animate([{ transform: "scale(0.4)", opacity: 1 }, { transform: "scale(1.3)", opacity: 0 }], { duration: 900, fill: "forwards" });
    setTimeout(() => host.remove(), 900);
  }

  /** The agent's own pointer. It glides to where the agent works, and goes away after a while. */
  function movePointer(x, y, label) {
    const old = globalThis.agentPointer;
    const from = old?.host.isConnected ? old : { x: innerWidth * 0.7, y: innerHeight * 0.7 };
    clearTimeout(old?.timer);
    const { host, root } = addLayer("pointer");
    host.style.position = "fixed";
    const box = addBox(root, { left: "0", top: "0", filter: "drop-shadow(0 2px 5px rgb(0 0 0 / 0.45))" });
    addBox(box, { width: "22px", height: "26px", background: "#fff", clipPath: "polygon(0 0, 0 92%, 27% 70%, 45% 100%, 63% 92%, 47% 63%, 80% 60%)" });
    addBox(box, { left: "2px", top: "3px", width: "17px", height: "20px", background: "#7c5cf0", clipPath: "polygon(0 0, 0 92%, 27% 70%, 45% 100%, 63% 92%, 47% 63%, 80% 60%)" });
    const isRight = x > innerWidth - 110;
    addBox(box, {
      left: isRight ? "auto" : "20px", right: isRight ? "4px" : "auto", top: "22px", padding: "3px 9px", borderRadius: "9px",
      color: "#fff", background: "#4c3a8f", font: "600 13px/18px system-ui, sans-serif", whiteSpace: "nowrap",
    }, label);
    const at = (left, top) => `translate(${left}px, ${top}px)`;
    box.animate([{ transform: at(from.x, from.y) }, { transform: at(x, y) }], { duration: 260, easing: "ease-out", fill: "forwards" });
    globalThis.agentPointer = { x, y, host, timer: setTimeout(() => host.remove(), 6_000) };
  }
  function pointerTo(element, label) {
    const rect = element.getBoundingClientRect();
    movePointer(rect.left + Math.min(rect.width / 2, 60), rect.top + rect.height / 2, label);
  }

  /** Draws a frame around an element with a note, until the user clicks or presses a key. */
  function pointAt(element, note) {
    element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const rect = element.getBoundingClientRect();
    const { host, root } = addLayer("note");
    const left = rect.left + scrollX;
    const top = rect.top + scrollY;
    addBox(root, {
      left: `${left - 6}px`, top: `${top - 6}px`, width: `${rect.width + 12}px`, height: `${rect.height + 12}px`,
      border: "3px solid #a78bfa", borderRadius: "10px", boxShadow: "0 0 0 4px rgb(167 139 250 / 0.3)",
    });
    if (note) {
      const isHigh = rect.top > innerHeight - 140;
      const fromLeft = Math.max(8, Math.min(rect.left - 6, innerWidth - 296));
      addBox(root, {
        left: `${fromLeft + scrollX}px`, top: isHigh ? `${top - 14}px` : `${top + rect.height + 14}px`,
        ...(isHigh && { transform: "translateY(-100%)" }),
        width: "max-content", maxWidth: "280px", padding: "8px 12px", borderRadius: "10px",
        color: "#fff", background: "#4c3a8f", font: "15px/20px system-ui, sans-serif", whiteSpace: "pre-wrap",
      }, note);
    }
    const remove = (event) => {
      if (!event.isTrusted) return;
      host.remove();
      for (const name of ["pointerdown", "keydown"]) removeEventListener(name, remove, true);
    };
    for (const name of ["pointerdown", "keydown"]) addEventListener(name, remove, true);
  }

  return { inspect, findSpot, showClick, movePointer, pointerTo, pointAt, leaveField, choose, setValue, shows, quiet, insideOf, isOnTop, drawn, selectAll, scroll };
}

/** These take a value of their own kind. */
const VALUE_KINDS = {
  date: "a date like 2027-01-31",
  time: "a time like 14:30",
  "datetime-local": "a date and time like 2027-01-31T14:30",
  month: "a month like 2027-01",
  week: "a week like 2027-W05",
  range: "a number that this slider can have",
  color: "a color like #ff8800",
};

/** Controls one page. After `signal` stops, it presses nothing more. */
function createPage(contents, { signal, loadMs = LOAD_MS } = {}) {
  let pressingEscape = false;

  /** Runs `work` with the tools for the page, or for the frame that the element `id` is in. */
  const run = (work, id = null) =>
    withDebugger(contents, TIMEOUT_MS, async (sendAny) => {
      const send = (method, params, sessionId) => {
        // Letting go of a button or a key has to go on.
        const isRelease = ["mouseReleased", "keyUp"].includes(params?.type);
        if (!isRelease) signal?.throwIfAborted();
        return sendAny(method, params, sessionId);
      };

      async function openTools(frameId, sessionId) {
        const inFrame = (method, params) => send(method, params, sessionId);
        const { executionContextId } = await inFrame("Page.createIsolatedWorld", { frameId, worldName: "page-actions" });
        const { result: tools } = await inFrame("Runtime.evaluate", {
          expression: `(${actionTools})()`,
          contextId: executionContextId,
        });
        async function call(method, ...args) {
          const { result, exceptionDetails } = await inFrame("Runtime.callFunctionOn", {
            objectId: tools.objectId,
            functionDeclaration: `function (...args) { return this.${method}(...args); }`,
            arguments: args.map((arg) => (arg?.objectId ? { objectId: arg.objectId } : { value: arg })),
            returnByValue: true,
            awaitPromise: true,
          });
          if (exceptionDetails) throw new ActionError("That didn't work on this page.");
          return result.value;
        }
        return { send: inFrame, call, executionContextId };
      }

      const node = id === null ? null : nodeFor(contents, id);
      const { main, frames } = node?.frameId
        ? await listFrames(contents, send)
        : { main: (await send("Page.getFrameTree")).frameTree.frame.id, frames: [] };
      const page = await openTools(main);
      const frame = node?.frameId ? frames.find(({ frameId }) => frameId === node.frameId) : null;
      if (node?.frameId && !frame) throw new ActionError(`${id} isn't on the page any more.`);
      if (frame && offLimits(frame.url)) throw new ActionError(offLimits(frame.url));
      const here = frame ? await openTools(frame.frameId, frame.sessionId) : page;
      let owner = null;
      if (frame) {
        const { backendNodeId } = await send("DOM.getFrameOwner", { frameId: frame.frameId });
        const { object } = await send("DOM.resolveNode", { backendNodeId, executionContextId: page.executionContextId });
        owner = { objectId: object.objectId };
      }

      async function find() {
        const found =
          node &&
          (await here
            .send("DOM.resolveNode", { backendNodeId: node.nodeId, executionContextId: here.executionContextId })
            .catch(() => null));
        if (!found) throw new ActionError(`${id} isn't on the page any more.`);
        return { backendNodeId: node.nodeId, objectId: found.object.objectId };
      }

      async function inspect(element) {
        const facts = await here.call("inspect", element);
        if (!facts) throw new ActionError("That isn't on the page any more.");
        const { nodes } = await here.send("Accessibility.getPartialAXTree", {
          backendNodeId: element.backendNodeId,
          fetchRelatives: false,
        });
        return {
          role: nodes[0]?.role?.value ?? "",
          name: cleanName(nodes[0]?.name?.value),
          ...facts,
          frame: frame?.url ?? null,
        };
      }

      /** The page may have changed since the check, or while the user was deciding. */
      async function findUnchanged(checked) {
        const element = await find();
        if (JSON.stringify(await inspect(element)) !== JSON.stringify(checked)) {
          throw new ActionError("It changed just before the action, so nothing was done.");
        }
        return element;
      }

      /** Where to click, measured in the page. */
      async function findSpot(element) {
        const spot = await here.call("findSpot", element);
        if (spot.cover !== undefined || !owner) return spot;
        const start = await page.call("insideOf", owner);
        const inside = await here.call("findSpot", element);
        if (inside.cover !== undefined) return inside;
        const [x, y] = [start.x + inside.x, start.y + inside.y];
        return (await page.call("isOnTop", owner, x, y)) ? { x, y } : { cover: "" };
      }

      return work({ send, page, here, find, inspect, findUnchanged, findSpot });
    });

  /**
   * Presses something that can make the page ask a question, such as "Delete this?".
   * The page stands still until it is answered. Returns the question, or null.
   */
  async function watchDialogs(send, press, answerYes) {
    await send("Page.enable");
    let asked = null;
    let answered = Promise.resolve();
    let opened;
    const isAsked = new Promise((resolve) => {
      opened = resolve;
    });
    const onMessage = (_event, method, params) => {
      if (method !== "Page.javascriptDialogOpening") return;
      asked ??= { text: cleanName(params.message), isQuestion: params.type !== "alert" };
      // Leaving a page with unsaved changes is never up to the agent.
      const accept = params.type === "alert" || (answerYes && params.type === "confirm");
      answered = send("Page.handleJavaScriptDialog", { accept }).catch(() => {});
      opened();
    };
    contents.debugger.on("message", onMessage);
    try {
      const pressed = press();
      await Promise.race([pressed, isAsked]);
      // It can come a moment after the click.
      await Promise.race([isAsked, sleep(120)]);
      await answered;
      await pressed;
      return asked;
    } finally {
      contents.debugger.off("message", onMessage);
    }
  }

  return {
    url: () => contents.getURL(),
    observe: () => observePage(contents, { screenshot: false }),
    /** A picture of the part on the screen, without what was typed. */
    look: async () => (await observePage(contents, { screenshot: true })).screenshot,
    inspect: (id) => run(async ({ find, inspect }) => inspect(await find()), id),

    /** `answerYes` says yes if the page asks a question. Returns the question, or null. */
    click: (id, checked, { answerYes = false } = {}) =>
      run(async ({ send, page, here, findUnchanged, findSpot }) => {
        await here.call("drawn");
        const lookAgain = async () => {
          await sleep(200);
          await here.call("drawn");
          return findSpot(await findUnchanged(checked));
        };
        let spot = await findSpot(await findUnchanged(checked));
        if (spot.cover !== undefined) {
          await send("Emulation.setFocusEmulationEnabled", { enabled: true });
          await page.call("leaveField");
          spot = await lookAgain();
        }
        if (spot.cover !== undefined) {
          // No field has the focus now, so this can't empty one.
          const key = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 };
          pressingEscape = true;
          try {
            await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key });
            await send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
          } finally {
            pressingEscape = false;
          }
          spot = await lookAgain();
        }
        if (spot.cover !== undefined) {
          const what = spot.cover ? `"${cleanName(spot.cover)}"` : "Something";
          throw new ActionError(`${what} is covering it, so it can't be clicked. Close that first.`, {
            cause: `${what} is covering it, so it can't be clicked.`,
          });
        }
        await page.call("movePointer", spot.x, spot.y, "Click");
        await page.call("showClick", spot.x, spot.y);
        const mouse = { ...spot, button: "left", clickCount: 1 };
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...spot });
        const press = async () => {
          await send("Input.dispatchMouseEvent", { type: "mousePressed", ...mouse });
          await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...mouse });
        };
        return watchDialogs(send, press, answerYes);
      }, id),

    /** Returns what the page asked, or what is wrong with the text in the field. Null if all is well. */
    type: (id, text, checked, { enter = false } = {}) =>
      run(async ({ send, here, findUnchanged }) => {
        const element = await findUnchanged(checked);
        const { kind } = checked.field;
        await here.call("pointerTo", element, kind.startsWith("select") ? "Choose" : "Type");
        if (kind.startsWith("select")) {
          const options = await here.call("choose", element, text);
          if (options) throw new ActionError(`Pick one of these: ${options.map(cleanName).join(", ")}`);
          return null;
        }
        if (Object.hasOwn(VALUE_KINDS, kind)) {
          const now = await here.call("setValue", element, text);
          if (now === "" || (kind === "range" && Number(now) !== Number(text))) {
            throw new ActionError(`This field needs ${VALUE_KINDS[kind]}.`);
          }
          return null;
        }
        await send("Emulation.setFocusEmulationEnabled", { enabled: true });
        await here.send("DOM.focus", { backendNodeId: element.backendNodeId });
        await here.call("selectAll", element);
        await here.send("Input.insertText", { text });
        const took = await here.call("shows", element, text);
        if (!enter) return took ? null : { text: "The page changed the text in this field. Check it.", isQuestion: false };
        // Suggestions need a moment, and some pages only read the field after that.
        await sleep(300);
        const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
        const press = async () => {
          await here.send("Input.dispatchKeyEvent", { type: "keyDown", text: "\r", ...key });
          await here.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
        };
        return watchDialogs(send, press, false);
      }, id),

    point: (id, note) => run(async ({ here, find }) => here.call("pointAt", await find(), note), id),
    scroll: (direction) => run(({ page }) => page.call("scroll", direction)),
    /** Waits until the page stops changing, but not for long. */
    settle: (most = 2_000) => run(({ page }) => page.call("quiet", most)).catch(() => {}),

    /** Whether the Escape key right now is the agent's own. */
    isPressingEscape: () => pressingEscape,

    /** Resolves to false if the page didn't load. Some pages never finish, so it doesn't wait for long. */
    async open(url) {
      signal?.throwIfAborted();
      const before = contents.getURL();
      const loaded = contents.loadURL(url).then(
        () => true,
        () => false,
      );
      const timer = new AbortController();
      const either = signal ? AbortSignal.any([signal, timer.signal]) : timer.signal;
      const late = sleep(loadMs, "late", { signal: either }).catch(() => "stopped");
      const result = await Promise.race([loaded, late]);
      timer.abort();
      if (typeof result === "boolean") return result;
      if (!contents.isDestroyed()) contents.stop();
      signal?.throwIfAborted();
      // What is there by now is often enough.
      return !contents.isDestroyed() && contents.getURL() !== before;
    },
    isLoading: () => contents.isLoadingMainFrame(),
  };
}

module.exports = { createPage, ActionError };
