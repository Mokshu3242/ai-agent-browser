// Reads the questions of a form the way a person sees them, and answers them one by one.
// Each time it looks at the page again, so it doesn't matter if the page redraws itself.
// It only fills in what it is told to. It never sends the form.

const path = require("path");
const { setTimeout: sleep } = require("timers/promises");
const { withDebugger } = require("./debugger.cjs");
const { listFrames } = require("./frames.cjs");
const { pickOption } = require("./answers.cjs");
const { offLimits, parseUrl } = require("./policy.cjs");

const TIMEOUT_MS = 8_000;
/** Lists that look things up can take a while. */
const LIST_TIMEOUT_MS = 25_000;
const BUSY = /^(loading|searching)/i;
const NOTHING = /^(no (options|results|matches|location)|loading|searching|start typing)/i;
/** How often it looks again after adding a file, and how long the form has to stay the same. */
const FILE_WAIT = { every: 400, most: 25, calm: 3 };

const PICKERS = ["date", "month", "week", "time", "datetime-local", "range", "color"];
const GONE = "This question isn't on the page any more.";

const letters = (text) => String(text).toLowerCase().replace(/[^\p{L}\d]+/gu, "");
/** If the field shows what was typed. Pages format phone numbers and cut long texts. */
function isLike(shown, typed) {
  const [a, b] = [letters(shown), letters(typed)];
  return a === b || (a !== "" && b !== "" && (a.includes(b) || b.includes(a)));
}

/** The place that was meant, out of places that a page looked up. They come back longer than they were typed. */
function placeIn(names, typed) {
  const [city, ...rest] = typed.split(",").map((part) => part.trim());
  const isRight = (name) => {
    const [first, ...parts] = name.split(",").map((part) => part.trim());
    return letters(first) === letters(city) && (rest.length === 0 || parts.some((part) => pickOption([part], rest[0]) === 0));
  };
  return names.find(isRight);
}

/** Runs in the page, in a world of its own. Must not use anything from outside. */
function formTools() {
  const SECRET = /pass(word|code|phrase)|\bpin\b|card.?(number|no\b)|\bcv[vc]\b|security.?code|\biban\b|social security|\bssn\b|\botp\b|one.?time.?(code|pass)/i;
  /** A page can be endless, so it only looks at so much of it. */
  const MOST = { elements: 20_000, questions: 400, pieces: 1_500, depth: 150, text: 20_000, name: 3_000, options: 3_000, option: 500 };
  /** Marks that turn the order of letters around or can't be seen would make a card say something else. */
  const MARKS = /[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
  const squeeze = (text) => String(text ?? "").slice(0, MOST.text).replace(MARKS, "").replace(/[\s\u00a0]+/g, " ").trim();
  const attribute = (element, name) => Element.prototype.getAttribute.call(element, name);
  const classOf = (element) => attribute(element, "class") ?? "";
  const ERROR = /(^|[\s_-])errors?(-?(message|text))?($|[\s_-])/i;
  const isShown = (element) => {
    const box = element.getClientRects()[0];
    if (!box || box.right < -200 || box.bottom + scrollY < -200) return false;
    return getComputedStyle(element).visibility !== "hidden";
  };

  function everything(root = document, found = []) {
    for (const element of root.querySelectorAll("*:not(option)")) {
      if (found.length >= MOST.elements) break;
      found.push(element);
      if (element.shadowRoot) everything(element.shadowRoot, found);
    }
    return found;
  }
  // A field called "children" takes the place of the children of its form, so this asks the browser itself.
  const getter = (type, name) => {
    const { get } = Object.getOwnPropertyDescriptor(type.prototype, name);
    return (node) => get.call(node);
  };
  const parentElementOf = getter(Node, "parentElement");
  const childrenOf = getter(Element, "children");
  const childNodesOf = getter(Node, "childNodes");
  const parentOf = (node) => parentElementOf(node) ?? (node.getRootNode() instanceof ShadowRoot ? node.getRootNode().host : null);

  /** Pieces of text in an element, without what is in `skip`. */
  function pieces(element, skip) {
    const found = [];
    let count = 0;
    const visit = (node, depth) => {
      if (++count > MOST.pieces || depth > MOST.depth) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = squeeze(node.data.slice(0, MOST.name));
        if (text) found.push({ text, block: node.parentElement });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (skip.has(node) || /^(SCRIPT|STYLE|NOSCRIPT|SELECT|BUTTON|SVG|TEXTAREA|INPUT)$/i.test(node.tagName)) return;
        if (/^(listbox|option|alert|status)$/.test(attribute(node, "role") ?? "") || node.hidden || ERROR.test(classOf(node))) return;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") return;
      }
      for (const child of node.shadowRoot?.childNodes ?? childNodesOf(node)) visit(child, depth + 1);
    };
    visit(element, 0);
    // Words of one line belong together.
    const lines = [];
    for (const { text, block } of found) {
      let home = block;
      while (home && home !== element && /^inline/.test(getComputedStyle(home).display) && parentElementOf(home)) home = parentElementOf(home);
      const last = lines.at(-1);
      if (last && last.home === home) last.text += ` ${text}`;
      else if (last && /^[*✱]$|^\(?(required|optional)\)?$/i.test(text)) last.text += ` ${text}`;
      else lines.push({ text, home });
    }
    return lines.map((line) => squeeze(line.text).replace(/ (?=[.,;:?!)])/g, ""));
  }

  const byIds = (element, name) => {
    const root = element.getRootNode();
    return (attribute(element, name) ?? "").split(/\s+/).filter(Boolean).map((id) => root.getElementById?.(id)).filter(Boolean);
  };

  /** What an option of a choice is called. */
  const nameOf = (control) => wordsOf(control).slice(0, MOST.option);
  function wordsOf(control) {
    if (control.tagName === "BUTTON" || !("labels" in control)) return squeeze(control.textContent) || squeeze(attribute(control, "aria-label"));
    const label = control.labels?.[0];
    const named = byIds(control, "aria-labelledby");
    const text = label ? pieces(label, new Set([control])).join(" ") : named.length > 0 ? named.map((item) => item.textContent).join(" ") : attribute(control, "aria-label") ?? "";
    if (squeeze(text)) return squeeze(text);
    // The words right after a loose box.
    const next = control.nextSibling;
    return squeeze(next?.textContent) || squeeze(pieces(parentOf(control) ?? control, new Set([control]))[0]) || squeeze(control.value);
  }

  const FILE = /[^\s/]+\.(pdf|docx?|txt|rtf)\b/i;
  const isYesNo = (buttons) => buttons.length >= 2 && buttons.length <= 6 && buttons.every((button) => /^(yes|no|maybe|n\/a|not sure|prefer not to (say|answer))$/i.test(squeeze(button.textContent)));

  /** Yes and No as two buttons. A page can keep a hidden box next to them. */
  const buttonsOf = (home) => {
    const buttons = [...(home ? childrenOf(home) : [])].filter((item) => item.tagName === "BUTTON" && isShown(item));
    return isYesNo(buttons) ? buttons : [];
  };
  /** Traps for robots: a person can't see them, or is told to leave them alone. */
  function isTrap(element) {
    if (element.closest('[aria-hidden="true"], [inert]')) return true;
    if (/\b(leave|keep) (this|it)( field)? (blank|empty)\b/i.test([...(element.labels ?? [])].map((label) => label.textContent).join(" "))) return true;
    const box = element.getBoundingClientRect();
    return box.width < 3 || box.height < 3 || box.left > innerWidth + 2_000 || !element.checkVisibility({ opacityProperty: true }) || isCutOff(element, box);
  }
  /** Outside of a box that hides what doesn't fit in it. */
  function isCutOff(element, box) {
    for (let home = parentOf(element); home && home !== document.body && home !== document.documentElement; home = parentOf(home)) {
      const { overflowX, overflowY } = getComputedStyle(home);
      const area = home.getBoundingClientRect();
      if (/hidden|clip/.test(overflowX) && (area.width < 3 || box.right <= area.left || box.left >= area.right)) return true;
      if (/hidden|clip/.test(overflowY) && (area.height < 3 || box.bottom <= area.top || box.top >= area.bottom)) return true;
    }
    return false;
  }
  /** Boxes to type in that want something from a list of their own. */
  const wantsList = (element) =>
    /^(list|both)$/.test(attribute(element, "aria-autocomplete") ?? "") || element.classList.contains("pac-target-input") ||
    (element.type === "text" && [...(parentOf(element) ? childrenOf(parentOf(element)) : [])].some((item) => item !== element && /dropdown|suggestion|autocomplete/i.test(classOf(item)) && !/label|icon/i.test(classOf(item))));

  /** All the questions, in the order of the page. */
  function collect() {
    const all = everything();
    const questions = [];
    const taken = new Set();
    const add = (question) => {
      question.controls.forEach((control) => taken.add(control));
      questions.push(question);
    };
    const skipArea = (element) => element.closest('nav, footer, search, [role="search"], [role="navigation"], [id*="onetrust" i], div[id*="cookie" i], div[class*="cookie" i]') !== null;

    for (const element of all) {
      if (questions.length >= MOST.questions) break;
      const tag = element.tagName;
      const isControl = /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(tag) || ["role", "contenteditable", "aria-haspopup"].some((name) => attribute(element, name) !== null);
      if (!isControl || taken.has(element) || skipArea(element)) continue;
      const role = attribute(element, "role") ?? "";
      const type = tag === "INPUT" ? element.type : "";
      if (element.disabled || attribute(element, "aria-disabled") === "true") continue;

      if (type === "radio" || role === "radio") {
        const group = type === "radio" && element.name
          ? all.filter((other) => other.type === "radio" && other.name === element.name && other.form === element.form)
          : [...(element.closest("[role=radiogroup], fieldset, ul") ?? parentOf(element)).querySelectorAll("input[type=radio], [role=radio]")];
        if (group.some((option) => isShown(option) || [...(option.labels ?? [])].some(isShown))) add({ kind: "choice", controls: group });
        continue;
      }
      if (type === "checkbox" || role === "checkbox" || role === "switch") {
        const isSeen = (box) => attribute(box, "aria-hidden") !== "true" && (isShown(box) || [...(box.labels ?? [])].some(isShown));
        if (!isSeen(element) || element.closest('[aria-hidden="true"]') || buttonsOf(parentOf(element)).length > 0) continue;
        let group = [element];
        const home = element.closest("fieldset, [role=group]");
        const isOnlyBoxes = home && !home.querySelector("input:not([type=checkbox]):not([type=hidden]), select, textarea");
        const boxes = isOnlyBoxes ? [...home.querySelectorAll("input[type=checkbox], [role=checkbox]")].filter(isSeen) : element.name ? all.filter((other) => other.type === "checkbox" && other.name === element.name && other.form === element.form && isSeen(other)) : [];
        if (boxes.length > 1) group = boxes;
        add({ kind: group.length > 1 ? "several" : "check", controls: group });
        continue;
      }
      if (tag === "BUTTON" && !attribute(element, "aria-haspopup") && /^(yes|no)$/i.test(squeeze(element.textContent))) {
        const buttons = buttonsOf(parentOf(element));
        if (buttons.includes(element)) add({ kind: "choice", controls: buttons });
        continue;
      }
      // Some pages take the field away once they have the file, and show its name.
      if (role === "group" && attribute(element, "aria-labelledby") && isShown(element) && !element.querySelector("input, select, textarea") && element.querySelector("button") && FILE.test(squeeze(element.innerText).slice(0, MOST.name))) {
        add({ kind: "file", controls: [element] });
        continue;
      }
      if (type === "file") {
        let home = element;
        for (let i = 0; i < 5 && home && !isShown(home); i++) home = parentOf(home);
        if (home && isShown(home)) add({ kind: "file", controls: [element] });
        continue;
      }
      const isList = tag !== "SELECT" && (role === "combobox" || attribute(element, "aria-haspopup") === "listbox" || (tag === "INPUT" && wantsList(element)));
      if (isList && isShown(element) && !element.closest('[aria-hidden="true"]') && (tag === "INPUT" || tag === "BUTTON" || tag === "DIV")) {
        // The box and the field in it are one list.
        const inner = tag === "DIV" ? element.querySelector("input:not([type=hidden])") : null;
        const control = inner ?? element;
        if (!taken.has(control)) {
          add({ kind: "list", controls: [control] });
          taken.add(element);
        }
        continue;
      }
      if (tag !== "SELECT" && tag !== "TEXTAREA" && tag !== "INPUT" && !(element.isContentEditable && !element.parentElement?.isContentEditable)) continue;
      if (["hidden", "button", "submit", "reset", "image", "search"].includes(type) || element.readOnly) continue;
      // A list of select2 hides the real one, and follows it.
      if (!isShown(element) || (isTrap(element) && !element.classList.contains("select2-hidden-accessible"))) continue;
      const isDate = type === "text" && (element.closest('[class*="datepicker" i]') !== null || /^(mm|dd)\/(dd|mm)\/yyyy$|^pick (a )?date/i.test(attribute(element, "placeholder") ?? ""));
      add({ kind: isDate ? "date" : tag === "SELECT" ? (element.multiple ? "several-list" : "select") : tag === "TEXTAREA" || element.isContentEditable ? "long" : type === "text" ? "text" : type, controls: [element] });
    }

    const owners = new Map(questions.flatMap((question) => question.controls.map((control) => [control, question])));
    const seen = new Map();
    const owned = [...owners.keys()];
    for (const question of questions) describe(question, owners, owned);
    blame(questions);
    for (const question of questions) {
      const key = question.label.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim().slice(0, 200);
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      question.key = `${question.kind.replace(/-.*/, "")}|${key}|${count}`;
    }
    return questions;
  }

  /** Some pages list what is wrong at the top, with the name of each question. */
  function blame(questions) {
    const lines = everything()
      .filter((item) => attribute(item, "role") === "alert" && isShown(item) && !questions.some(({ container }) => container.contains(item)))
      .flatMap((item) => linesOf(item));
    for (const line of lines) {
      const about = questions.filter(({ label, problem, value }) => !problem && !value && label.length > 2 && line.toLowerCase().includes(label.toLowerCase()));
      const [longest] = about.sort((a, b) => b.label.length - a.label.length);
      if (longest) longest.problem = line.slice(0, 160);
    }
  }
  const linesOf = (item) => item.innerText.split("\n").map(squeeze).filter(Boolean);

  function describe(question, owners, owned) {
    const [first] = question.controls;
    const isGroup = ["choice", "several"].includes(question.kind);
    const optionLabels = new Set(isGroup ? question.controls.flatMap((control) => [control, ...(control.labels ?? [])]) : question.controls);
    let words = [];
    let marked = null;
    const from = (elements) => {
      const lines = elements.flatMap((element) => pieces(element, optionLabels));
      if (lines.length > 0 && words.length === 0) {
        words = lines;
        [marked] = elements;
      }
    };

    if (isGroup) {
      const home = first.closest("[role=radiogroup], [role=group], fieldset");
      const isOwn = home && [...home.querySelectorAll("input:not([type=hidden]), select, textarea")].every((control) => question.controls.includes(control) || ["text", "long", undefined].includes(owners.get(control)?.kind));
      if (isOwn) {
        from(byIds(home, "aria-labelledby"));
        from([...home.querySelectorAll("legend")].slice(0, 1));
        if (words.length === 0 && attribute(home, "aria-label")) words = [squeeze(attribute(home, "aria-label"))];
      }
    } else if (question.kind === "check") {
      words = [nameOf(first)].filter(Boolean);
    } else {
      from(byIds(first, "aria-labelledby").filter((element) => element !== first));
      from([...(first.labels ?? [])]);
      // Greenhouse names the group around its file button.
      if (question.kind === "file" && (words.length === 0 || /^(attach|upload|choose|browse|drop|select)\b/i.test(words[0]))) {
        words = [];
        const group = first.closest("[role=group]");
        if (group) from(byIds(group, "aria-labelledby"));
      }
      if (words.length === 0 && question.kind !== "file" && squeeze(attribute(first, "aria-label"))) words = [squeeze(attribute(first, "aria-label"))];
    }
    // Else the words above it, as far as no other question starts.
    let home = parentOf(first);
    let container = null;
    for (let i = 0; i < 8 && home && home !== document.body; i++, home = parentOf(home)) {
      if (!question.controls.every((control) => home.contains(control))) continue;
      const others = owned.some((control) => owners.get(control) !== question && home.contains(control));
      if (others) break;
      container = home;
      if (words.length === 0) {
        const lines = pieces(home, optionLabels).filter((line) => !/^(attach|upload|choose|browse|drag|drop|or|select\.*|dropbox|google drive|type here\.*|no file chosen)\b/i.test(line));
        if (lines.length > 0) {
          words = lines;
          marked = home;
        }
      }
    }
    // What it says next to the question, as close by as possible.
    let near = parentOf(first);
    while (near && near !== container && marked && !near.contains(marked)) near = parentOf(near);
    const around = [...byIds(first, "aria-describedby").flatMap((element) => pieces(element, optionLabels)), ...(near && marked && container?.contains(near) ? pieces(near, optionLabels) : [])];
    const notes = [...words.slice(1), ...around].filter((line, index, list) => !words[0]?.includes(line) && !/^[*✱]$|^(attach|upload|choose|browse|drag|drop|or|select\.*|dropbox|google drive|enter manually|no file chosen)\b/i.test(line) && list.indexOf(line) === index);

    // A heading above the first box of a list is the question.
    if (question.kind === "check" && container && words[0] && words[0].length < 60) {
      const lines = pieces(container, optionLabels).filter((line) => line !== words[0]);
      const above = lines.find((line) => /\?|[*✱]/.test(line));
      if (above) words = [`${above} ${words[0]}`];
    }

    // "Month" alone says little. The words around it say which date it is.
    if (!isGroup && /^(month|day|year|mm|dd|yyyy)\b.{0,3}$/i.test(words[0] ?? "")) {
      for (let around = first.closest("fieldset, [role=group]"); around; around = parentOf(around)?.closest("fieldset, [role=group]")) {
        const named = [...byIds(around, "aria-labelledby"), ...[...around.children].filter((child) => child.tagName === "LEGEND")].flatMap((item) => pieces(item, optionLabels)).join(" ");
        if (named) {
          words[0] = `${named} ${words[0]}`;
          break;
        }
      }
    }

    const raw = words[0] || squeeze(attribute(first, "placeholder")) || squeeze(attribute(first, "name")) || "Field";
    question.label = raw.replace(/\s*[*✱]+\s*/g, " ").replace(/\(\s*(required|optional)\s*\)/gi, "").trim().slice(0, 500) || "Field";
    question.hint = question.kind === "list" || question.kind === "file" ? notes.filter((line) => line !== valueOf({ ...question, container })).join(" ").slice(0, 400) : notes.join(" ").slice(0, 400);
    const holder = marked?.tagName === "LABEL" || marked?.tagName === "LEGEND" ? marked : container?.querySelector("label, legend");
    question.required =
      question.controls.some((control) => control.required || attribute(control, "aria-required") === "true") ||
      attribute(first.closest("[role=radiogroup], [role=group], fieldset") ?? first, "aria-required") === "true" ||
      /[*✱]|\(required\)/i.test(`${raw} ${words[1]?.length < 12 ? words[1] : ""}`) ||
      /(^|[\s_-])required/i.test(holder?.className ?? "") && !/not-?required/i.test(holder?.className ?? "");
    question.container = container ?? first;
    question.options = isGroup ? question.controls.map(nameOf) : /select|several-list/.test(question.kind) ? [...first.options].filter((option) => !option.disabled && option.value !== "" && squeeze(option.label)).map((option) => squeeze(option.label).slice(0, MOST.option)) : [];
    question.secret = first.type === "password" || (!isGroup && SECRET.test(`${question.label} ${attribute(first, "name")} ${attribute(first, "autocomplete")}`));
    question.value = valueOf(question);
    question.most = first.maxLength > 0 ? first.maxLength : 0;
    question.isMany = question.kind === "list" && (byIds(first, "aria-controls").some((list) => attribute(list, "aria-multiselectable") === "true") || question.container.querySelector('[class*="is-multi" i], [class*="multi-value" i], [class*="multiValue" i], [aria-multiselectable="true"]') !== null);
    const alert = [...byIds(first, "aria-errormessage"), ...byIds(first, "aria-describedby"), ...question.container.querySelectorAll("*")].find((item) => (attribute(item, "role") === "alert" || ERROR.test(classOf(item))) && isShown(item) && squeeze(item.textContent));
    question.problem = attribute(first, "aria-invalid") === "true" || alert ? squeeze(alert?.textContent).slice(0, 160) || "It isn't right yet" : "";
  }

  const isOn = (control) =>
    control.checked === true || attribute(control, "aria-checked") === "true" || attribute(control, "aria-pressed") === "true" || attribute(control, "data-state") === "checked" ||
    (control.tagName === "BUTTON" && /(^|[\s_-])(active|selected|checked)($|[\s_-])/i.test(control.className));

  function valueOf({ kind, controls, container }) {
    const [first] = controls;
    if (["choice", "several", "check"].includes(kind)) return controls.filter(isOn).map((control) => (kind === "check" ? "Yes" : nameOf(control))).join(", ");
    if (kind === "file") {
      const names = [...(first.files ?? [])].map((file) => file.name);
      if (names.length > 0) return names.join(", ");
      // Many pages empty the field and show the name.
      const home = container ?? first;
      return FILE.exec(pieces(home, new Set()).join(" ").slice(0, MOST.name))?.[0] ?? FILE.exec(squeeze(home.innerText).slice(0, MOST.name))?.[0] ?? "";
    }
    if (kind === "select" || kind === "several-list") return [...first.selectedOptions].filter((option) => option.value !== "" && !option.disabled).map((option) => squeeze(option.label).slice(0, MOST.option)).join(", ");
    if (kind === "list") {
      const typed = squeeze(first.value ?? "");
      const shown = [...(container?.querySelectorAll('[class*="singleValue" i], [class*="single-value" i], [class*="multiValue" i] > :first-child, [class*="multi-value__label"]') ?? [])];
      if (shown.length > 0) return shown.map((item) => squeeze(item.textContent)).join(", ");
      if (first.tagName !== "INPUT") {
        const text = squeeze(first.textContent);
        return /^(select|choose|pick|please)\b|^-+$/i.test(text) ? "" : text;
      }
      return typed;
    }
    return first.isContentEditable ? squeeze(first.innerText) : first.value;
  }

  const find = (key) => collect().find((question) => question.key === key);

  /** @param {string[]} sent The questions that were there when a button was pressed. The browser itself may have stopped them. */
  function read(sent = []) {
    const refused = ({ key, problem, controls: [first] }) => (!problem && sent.includes(key) && first.willValidate && !first.form?.noValidate && !first.validity.valid ? squeeze(first.validationMessage).slice(0, 160) : problem);
    return collect().map((question) => ({ ...question, problem: refused(question) })).map(({ key, kind, label, hint, required, options, value, secret, problem, most, isMany }) => ({ key, kind, label, hint, required, options: options.slice(0, MOST.options), value: secret ? "" : String(value).slice(0, 2_000), secret, problem, most, isMany }));
  }

  function press(element) {
    element.scrollIntoView({ block: "center", behavior: "instant" });
    const box = element.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, button: 0 };
    element.dispatchEvent(new PointerEvent("pointerdown", { ...at, pointerType: "mouse", isPrimary: true }));
    element.dispatchEvent(new MouseEvent("mousedown", at));
    element.dispatchEvent(new PointerEvent("pointerup", { ...at, pointerType: "mouse", isPrimary: true }));
    element.dispatchEvent(new MouseEvent("mouseup", at));
    element.click();
  }

  /** Ticks exactly these options. `isFirm` acts more like a mouse, for pages that missed the click. */
  function pick(key, wanted, isFirm = false) {
    const question = find(key);
    if (!question) return false;
    if (question.kind === "select" || question.kind === "several-list") {
      const [select] = question.controls;
      const shown = [...select.options].filter((option) => !option.disabled && option.value !== "" && squeeze(option.label));
      if (select.multiple) shown.forEach((option, index) => (option.selected = wanted.includes(index)));
      else Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, shown[wanted[0]].value);
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    question.controls.forEach((control, index) => {
      const on = wanted.includes(index);
      if (isOn(control) === on || (!on && question.kind === "choice")) return;
      const target = isShown(control) ? control : ([...(control.labels ?? [])].find(isShown) ?? control);
      target.scrollIntoView({ block: "center", behavior: "instant" });
      if (isFirm) press(target);
      else target.click();
    });
    return true;
  }

  /** The field itself, for the keyboard or a file. */
  const element = (key) => find(key)?.controls[0] ?? null;
  /** Selects what is in the field. Returns false if it is empty. */
  function ready(key) {
    const control = element(key);
    if (!control) return false;
    control.scrollIntoView({ block: "center", behavior: "instant" });
    if (control.isContentEditable) {
      control.focus();
      getSelection().selectAllChildren(control);
      return squeeze(control.innerText) !== "";
    }
    control.select?.();
    return control.value !== "" || control.validity?.badInput === true;
  }
  function setValue(key, value) {
    const control = element(key);
    if (!control) return "";
    if (control.type === "text") return null;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
    return control.value;
  }
  function leave(key) {
    element(key)?.blur?.();
    return true;
  }

  function openList(key) {
    const control = element(key);
    if (!control) return false;
    press(control);
    control.focus();
    return true;
  }
  /** The choices that a list shows right now. */
  function choices(key) {
    const questions = collect();
    const question = questions.find((item) => item.key === key);
    if (!question) return [];
    const [control] = question.controls;
    const lists = [...byIds(control, "aria-controls"), ...byIds(control, "aria-owns")];
    const usable = (items) => {
      const shown = items.filter((item) => isShown(item) && attribute(item, "aria-disabled") !== "true" && squeeze(item.textContent));
      return shown.filter((item) => !shown.some((other) => other !== item && other.contains(item)));
    };
    const looksLike = (item) => item.tagName !== "OPTION" && item.children.length < 4 && /(^|[\s_-])(option|suggestion|pac-item|dropdown-(location|item|result|option))($|[\s_-])/i.test(classOf(item));
    const isOption = (item) => attribute(item, "role") === "option";
    // The choices of another question can look the same.
    const isLoose = (item) => !item.querySelector("input, button") && !questions.some(({ container }) => container !== question.container && container.contains(item));
    const inside = (homes, test) => usable(homes.flatMap((home) => [...home.querySelectorAll("*")].filter(test)));
    // Its own list first, then one next to it, then any list that is open.
    for (const found of [() => inside(lists, isOption), () => inside([question.container], isOption), () => inside([question.container], looksLike), () => usable(everything().filter((item) => isOption(item) && isLoose(item))), () => usable(everything().filter((item) => looksLike(item) && isLoose(item)))]) {
      const items = found();
      if (items.length > 0) return items;
    }
    return [];
  }
  const choiceNames = (key) => choices(key).slice(0, 300).map((item) => squeeze(item.textContent));
  /** By its name, because the list can move on meanwhile. */
  function pickChoice(key, name) {
    const item = choices(key).find((choice) => squeeze(choice.textContent) === name);
    if (!item) return false;
    press(item);
    return true;
  }
  const shows = (key) => find(key)?.value ?? "";
  const isBusy = () => everything().some((item) => item.children.length === 0 && /^(analy[sz]ing|parsing|uploading|autofilling|reading|processing)\b.{0,40}$/i.test(squeeze(item.textContent)) && isShown(item));

  const buttonsNow = () =>
    everything()
      .filter((item) => (item.tagName === "BUTTON" || (item.tagName === "INPUT" && ["submit", "button"].includes(item.type)) || attribute(item, "role") === "button" || (item.tagName === "A" && item.href)) && isShown(item) && !item.disabled && attribute(item, "aria-disabled") !== "true")
      .map((item) => ({ item, text: squeeze(item.tagName === "INPUT" ? item.value : item.innerText || attribute(item, "aria-label")).slice(0, 80) }));
  /** Whether the page itself says that this isn't the last part, such as "Step 1 of 3". */
  function hasMoreParts() {
    const [, at, all] = /\b(?:step|page|part|section)\s*(\d+)\s*(?:of|\/)\s*(\d+)/i.exec(squeeze(document.body?.innerText)) ?? [];
    const now = document.querySelector('[aria-current="step"]');
    return Number(at) < Number(all) || Boolean(now?.nextElementSibling || now?.closest("li")?.nextElementSibling);
  }
  /** The buttons that could go on: to the form, to its next part, or to the end. */
  function ways() {
    const all = buttonsNow().filter(({ item }) => !item.closest("nav, footer"));
    // "Review and submit" sends, whatever it starts with.
    const isSend = (text) => text.length < 40 && /\b(submit|send)\b/i.test(text);
    // "Apply" below fields that are filled in sends them. It doesn't open a form.
    const sends = (item) => item.type === "submit" && [...(item.form?.elements ?? [])].some((field) => /^(INPUT|SELECT|TEXTAREA)$/.test(field.tagName) && !["hidden", "submit", "button"].includes(field.type) && isShown(field));
    const isUnsure = !hasMoreParts();
    const say = (list) => list.slice(0, 5).map(({ item, text }) => ({ text, maySend: isUnsure && sends(item), link: item.tagName === "A" && /^https?:/.test(item.href) && !/^#|^$/.test(attribute(item, "href")) ? item.href : "" }));
    return {
      apply: say(all.filter(({ item, text }) => !sends(item) && /^(apply|apply (now|here|today|online)|apply (for|to) (this )?(job|role|position|opening)|i'?m interested|start (your )?application|continue to application|apply manually|application)$/i.test(text) && !/linkedin|indeed|google|seek/i.test(text))),
      next: say(all.filter(({ item, text }) => item.tagName !== "A" && /^(next|continue|save (and|&) continue|next (step|page|section)|review|review (your )?application|proceed)\b/i.test(text) && text.length < 40 && !isSend(text))),
      send: say(all.filter(({ item, text }) => item.tagName !== "A" && (/^(next|continue|save|review|proceed)\b/i.test(text) && isSend(text) || /^(submit|send|finish)\b.{0,30}$|^(submit|send|complete)( my| your| the)? application/i.test(text) || (/^apply( now)?$/i.test(text) && item.type === "submit")))),
    };
  }
  function pressWay(text) {
    const found = buttonsNow().find((button) => button.text === text && !button.item.closest("nav, footer"));
    if (!found) return false;
    press(found.item);
    return true;
  }

  /** A box such as "I'm not a robot" that nobody ticked yet. Ones that work unseen don't count. */
  function hasRobotCheck() {
    const isEmpty = (name) => [...document.getElementsByName(name)].some((field) => !field.value);
    const isThere = (part) => [...document.querySelectorAll(part)].some((item) => isShown(item) && item.getBoundingClientRect().height > 40 && !/size=invisible/.test(item.src ?? ""));
    return (
      (isEmpty("g-recaptcha-response") && isThere('iframe[src*="recaptcha/api2/anchor"], iframe[src*="recaptcha/enterprise/anchor"]')) ||
      (isEmpty("h-captcha-response") && isThere('iframe[src*="hcaptcha.com"][src*="frame=checkbox"]')) ||
      (isEmpty("cf-turnstile-response") && isThere(".cf-turnstile"))
    );
  }

  function state() {
    const text = squeeze(document.body?.innerText).slice(0, 20_000);
    const isBig = (frame) => isShown(frame) && frame.getBoundingClientRect().width > 200 && frame.getBoundingClientRect().height > 200;
    const alerts = everything().filter((item) => (attribute(item, "role") === "alert" || /(^|[\s_-])error(s|-message)?($|[\s_-])/i.test(typeof item.className === "string" ? item.className : "")) && isShown(item)).map((item) => squeeze(item.innerText)).filter((line) => line.length > 2);
    return {
      sent: /thank(s| you)[^.!]{0,60}(appl|submi|interest)\w*|application (has been |was |is )?(successfully )?(received|submitted|sent|complete)|we('ve| have) received your application|successfully (submitted|applied)/i.exec(text)?.[0] ?? "",
      puzzle: [...document.querySelectorAll('iframe[src*="recaptcha/api2/bframe"], iframe[src*="recaptcha/enterprise/bframe"], iframe[src*="hcaptcha.com"], iframe[src*="challenges.cloudflare"]')].some(isBig),
      login: [...document.querySelectorAll("input[type=password]")].some(isShown),
      robot: hasRobotCheck(),
      // Menus that are closed count too.
      signedIn: [...document.querySelectorAll("a, button, [role=menuitem]")].some((item) => /^(log|sign) ?out$/i.test(squeeze(item.textContent))),
      applied: /(?<!\bif )\byou(['’]ve| have)? already (applied|submitted an application)|\balready applied (to|for) this|(?<!\bif )\byou applied (to|for) this (job|role|position)/i.exec(text)?.[0] ?? "",
      closed: /(no longer (accepting|available|open)|position has been (filled|closed)|job (is|has been) closed|(job|page) (you (are|were) looking for|not found))/i.exec(text)?.[0] ?? "",
      alerts: [...new Set(alerts)].slice(0, 6).map((line) => line.slice(0, 200)),
    };
  }

  const where = () => location.href;

  return { where, read, pick, element, ready, setValue, leave, openList, choiceNames, pickChoice, shows, isBusy, ways, pressWay, state };
}

/** Reads and fills in the form of one page, or of the frame in it that holds the form. */
function createForm(contents, { signal } = {}) {
  /** The frame with the form, or null for the page itself. */
  let place = null;
  /** The site that the page and the frame were on when the questions were read. */
  const origins = { page: null, frame: null };

  /** The questions that were there when a button was pressed. */
  let sent = [];

  const run = (work, where = place, ms = TIMEOUT_MS) =>
    withDebugger(contents, ms, async (sendAny) => {
      const send = (method, params, sessionId) => {
        signal?.throwIfAborted();
        return sendAny(method, params, sessionId);
      };
      const { main, frames } = where ? await listFrames(contents, send) : { main: (await send("Page.getFrameTree")).frameTree.frame.id, frames: [] };
      const frame = where ? frames.find(({ frameId }) => frameId === where.frameId) : null;
      if (where && !frame) throw new Error("The form isn't on the page any more.");
      const inFrame = (method, params) => send(method, params, frame?.sessionId);
      const { executionContextId } = await inFrame("Page.createIsolatedWorld", { frameId: frame?.frameId ?? main, worldName: "form-reader" });
      const { result: tools } = await inFrame("Runtime.evaluate", { expression: `(${formTools})()`, contextId: executionContextId });
      async function call(method, args, byValue) {
        const { result, exceptionDetails } = await inFrame("Runtime.callFunctionOn", {
          objectId: tools.objectId,
          functionDeclaration: `function (...args) { return this.${method}(...args); }`,
          arguments: args.map((value) => ({ value })),
          returnByValue: byValue,
          awaitPromise: true,
        });
        if (exceptionDetails) throw new Error(`I couldn't work with this form (${method}).`);
        return result;
      }
      return work({
        send: inFrame,
        // Without this the page doesn't notice the fields while the person is in the chat.
        wake: () => send("Emulation.setFocusEmulationEnabled", { enabled: true }),
        ask: async (method, ...args) => (await call(method, args, true)).value,
        handle: async (method, ...args) => (await call(method, args, false)).objectId,
      });
    });

  const ask = (method, ...args) => run((tools) => tools.ask(method, ...args));
  const originOf = (url) => (URL.canParse(url) ? new URL(url).origin : url);
  /** The same for work that changes something. A page can go to another site while the person reads a card. */
  const act = (work, where = place, ms = TIMEOUT_MS) =>
    run(async (tools) => {
      const known = where ? origins.frame : origins.page;
      if (known !== null && originOf(await tools.ask("where")) !== known) throw Object.assign(new Error("The page went to another site, so I didn't go on."), { isMoved: true });
      return work(tools);
    }, where, ms);
  const readIn = (where) => run(async (tools) => ({ questions: await tools.ask("read", sent), url: await tools.ask("where") }), where);

  const pause = (ms) => sleep(ms, null, { signal });

  /** Puts the text in place of what is in the field. */
  async function write(tools, key, text) {
    const objectId = await tools.handle("element", key);
    if (!objectId) return false;
    await tools.wake();
    await tools.send("DOM.focus", { objectId });
    const isFull = await tools.ask("ready", key);
    if (text) await tools.send("Input.insertText", { text });
    else if (isFull) {
      // In an empty field this could take away a choice.
      const backspace = { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 };
      await tools.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...backspace });
      await tools.send("Input.dispatchKeyEvent", { type: "keyUp", ...backspace });
    }
    return true;
  }

  /** What a list shows once it is done loading. `isRight` ends the wait early. */
  async function namesOf(tools, key, tries, isRight = () => false) {
    let found = [];
    let same = 0;
    for (let i = 0; i < tries && same < 3; i++) {
      await pause(i === 0 ? 150 : 250);
      const now = await tools.ask("choiceNames", key);
      same = now.length > 0 && !BUSY.test(now[0]) && now.join() === found.join() ? same + 1 : 0;
      found = now;
      if (found.length > 0 && isRight(found)) break;
    }
    return found.filter((name) => !NOTHING.test(name));
  }

  return {
    url: () => (place ? place.url : contents.getURL()),
    /** Finds the form in the page and its frames, and reads its questions. */
    async read() {
      const here = await readIn(null).catch(() => ({ questions: [], url: null }));
      let best = { place: null, questions: here.questions };
      const frames = await withDebugger(contents, TIMEOUT_MS, (send) => listFrames(contents, send)).catch(() => ({ frames: [] }));
      for (const frame of frames.frames) {
        if (!parseUrl(frame.url) || offLimits(frame.url) || /recaptcha|hcaptcha|turnstile|google\.com\/maps|doubleclick/.test(frame.url)) continue;
        const { questions, url } = await readIn(frame).catch(() => ({ questions: [], url: frame.url }));
        if (offLimits(url)) continue;
        if (questions.length > best.questions.length) best = { place: { ...frame, url }, questions };
      }
      place = best.place;
      origins.page = here.url && originOf(here.url);
      origins.frame = place && originOf(place.url);
      return best.questions;
    },
    /** The buttons that go on. They can be around the frame too. */
    async ways() {
      const inside = await ask("ways");
      if (!place || Object.values(inside).some((list) => list.length > 0)) return inside;
      return run((tools) => tools.ask("ways"), null);
    },
    async press(text) {
      sent = (await ask("read")).map(({ key }) => key);
      const pressIn = (where) => act((tools) => tools.ask("pressWay", text), where);
      return (await pressIn(place)) || (place !== null && (await pressIn(null)));
    },
    /** What the page says, with the frame of the form. */
    async state() {
      const page = await run((tools) => tools.ask("state"), null);
      if (!place) return page;
      const inside = await run((tools) => tools.ask("state")).catch(() => null);
      return inside ? { sent: page.sent || inside.sent, puzzle: page.puzzle || inside.puzzle, login: page.login || inside.login, robot: page.robot || inside.robot, signedIn: page.signedIn || inside.signedIn, applied: page.applied || inside.applied, closed: page.closed || inside.closed, alerts: [...inside.alerts, ...page.alerts] } : page;
    },

    /** Ticks exactly these options, and checks that they stay ticked. */
    async pick(key, indexes) {
      for (const isFirm of [false, true]) {
        if (!(await act((tools) => tools.ask("pick", key, indexes, isFirm)))) throw new Error(GONE);
        for (let i = 0; i < 3; i++) {
          await pause(100);
          const now = (await ask("read")).find((question) => question.key === key);
          // An answer can take its own question away.
          if (!now) return true;
          if (now.value === (now.kind === "check" ? (indexes.length > 0 ? "Yes" : "") : indexes.map((index) => now.options[index]).join(", ").slice(0, 2_000))) return true;
        }
      }
      throw new Error("The page didn't take this answer.");
    },

    /** Types into a field. Returns what it shows then. */
    async type(key, text, kind = "text") {
      let words = text;
      if (PICKERS.includes(kind)) {
        const shown = await act((tools) => tools.ask("setValue", key, text));
        if (shown !== null) return shown;
        // A calendar that the page made itself.
        words = text.replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$2/$3/$1");
      }
      return act(async (tools) => {
        let shown = "";
        for (let i = 0; i < 2; i++) {
          if (!(await write(tools, key, words))) throw new Error(GONE);
          await pause(50);
          await tools.ask("leave", key);
          await pause(80);
          shown = await tools.ask("shows", key);
          if (isLike(shown, words)) return shown;
        }
        if (shown) throw new Error(`The page made "${shown.slice(0, 60)}" of it.`);
        return "";
      });
    },

    /** What there is to pick from in a list that the page made itself. Empty if it has to be looked up. */
    look: (key) =>
      run(async (tools) => {
        await tools.wake();
        if (!(await tools.ask("openList", key))) return [];
        const names = await namesOf(tools, key, 5);
        await tools.ask("leave", key);
        return names;
      }, place, LIST_TIMEOUT_MS),

    /**
     * Opens a list that the page made itself, and picks from it. Where more than one fits,
     * the answer can hold several, with commas between them.
     * @param {(names: string[], text: string) => number} choose Which one, or -1.
     * @returns {Promise<{ picked: string | null, names: string[] }>}
     */
    choose: (key, text, choose) =>
      act(async (tools) => {
        await tools.wake();
        const question = (await tools.ask("read")).find((item) => item.key === key);
        if (!question) throw new Error(GONE);
        let all = [];

        async function one(part) {
          await tools.ask("openList", key);
          const names = await namesOf(tools, key, 4, (found) => choose(found, part) >= 0);
          if (all.length === 0) all = names;
          let name = names[choose(names, part)];
          // Some only show what fits the letters, or look it up first.
          for (const typed of name || !part ? [] : new Set([part.slice(0, 80), part.split(",")[0].trim()])) {
            await write(tools, key, typed);
            const found = await namesOf(tools, key, 12, (list) => choose(list, part) >= 0);
            name = found[choose(found, part)] ?? (names.length === 0 ? placeIn(found, part) : undefined);
            if (name) break;
          }
          if (!name || !(await tools.ask("pickChoice", key, name))) return null;
          await pause(200);
          return name;
        }

        const isList = question.isMany && /[;,\n]/.test(text);
        // One choice can hold a comma itself.
        const whole = isList ? await one(text) : null;
        const picked = whole ? [whole] : [];
        const parts = whole ? [] : isList ? text.split(/\s*[;,\n]\s*/).filter(Boolean) : [text];
        for (const part of parts) {
          const name = await one(part);
          if (name) picked.push(name);
        }
        if (!whole && picked.length < parts.length) await write(tools, key, picked.length === 0 && all.length === 0 ? text : "").catch(() => {});
        await tools.ask("leave", key);
        await pause(100);
        const shown = await tools.ask("shows", key);
        if (picked.length > 0 && shown) return { picked: picked.join(", "), names: all };
        // Some take any words, and only suggest a few.
        return { picked: picked.length === 0 && all.length === 0 && shown === text ? shown : null, names: all };
      }, place, LIST_TIMEOUT_MS),

    /** Puts a file of the app into the form, and waits until the page has read it. */
    async attach(key, file) {
      const name = path.basename(file);
      await act(async (tools) => {
        const objectId = await tools.handle("element", key);
        if (!objectId) throw new Error("The place for the file isn't there any more.");
        await tools.send("DOM.setFileInputFiles", { files: [file], objectId });
      });
      let before = "";
      let calm = 0;
      let question;
      for (let i = 0; i < FILE_WAIT.most && calm < FILE_WAIT.calm; i++) {
        await pause(FILE_WAIT.every);
        const [questions, isBusy] = await run(async (tools) => [await tools.ask("read"), await tools.ask("isBusy")]);
        question = questions.find((item) => item.key === key);
        const now = JSON.stringify(questions);
        calm = now === before && !isBusy ? calm + 1 : 0;
        before = now;
      }
      if (question?.problem && !question.value) throw new Error(question.problem);
      if (question && !question.value) throw new Error(`The page didn't take ${name}.`);
      return true;
    },
  };
}

module.exports = { createForm };
