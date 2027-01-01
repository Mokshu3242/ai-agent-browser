// Reads a résumé written in LaTeX, as in Overleaf: its words, the lines that may be
// changed, and a page to print. It isn't a real LaTeX. It knows what résumé templates
// use, follows their own commands and spacing, and leaves out what it doesn't know.
// Nothing in the code is ever run.

const fs = require("fs");
const path = require("path");
const ICONS = require("./fonts/icons.cjs");
const { FIELDS, HEADER, LOOKS, TITLE_AT, commandsFor, headerOf } = require("./latex-templates.cjs");

/** `grown` is how much text the commands may write out, in letters. */
const LIMITS = { chars: 200_000, steps: 300_000, swaps: 20_000, grown: 3_000_000, depth: 60, length: 800 };
const SIZES = ["tiny", "scriptsize", "footnotesize", "small", "normalsize", "large", "Large", "LARGE", "huge", "Huge"];
/** The letters and the line of each size, for a class of 10, 11 or 12 points. */
const SCALES = {
  10: [[5, 6], [7, 8], [8, 9.5], [9, 11], [10, 12], [12, 14], [14.4, 18], [17.28, 22], [20.74, 25], [24.88, 30]],
  11: [[6, 7], [8, 9.5], [9, 11], [10, 12], [10.95, 13.6], [12, 14], [14.4, 18], [17.28, 22], [20.74, 25], [24.88, 30]],
  12: [[6, 7], [8, 9.5], [10, 12], [10.95, 13.6], [12, 14.5], [14.4, 18], [17.28, 22], [20.74, 25], [24.88, 30], [24.88, 30]],
};
/** Space around and between items, by level: what it is, and how much it can shrink. */
const LISTS = {
  10: [{ around: [8, 4], between: [8, 2] }, { around: [4, 1], between: [4, 2] }, { around: [2, 1], between: [2, 1] }],
  11: [{ around: [9, 5], between: [9, 2] }, { around: [4.5, 1], between: [4, 2] }, { around: [2, 1], between: [2, 1] }],
  12: [{ around: [10, 6], between: [10, 2.5] }, { around: [5, 1], between: [5, 2] }, { around: [2.5, 1], between: [2.5, 1] }],
};
/** What LaTeX leaves under a table of one row, and of more, in a list. Measured. */
const ROW_SPACE = [3.9, 4.45];
/** Room above the first line, so that a tall name isn't cut off. */
const HEAD = 9;
const LEFT = [2.5, 2.2, 1.87, 1.7];
/** One TeX point in CSS points. */
const PT = 72 / 72.27;
const UNITS = { baselineskip: 12, truein: 72.27, truecm: 28.45, pc: 12, pt: 1, bp: 72.27 / 72, in: 72.27, cm: 28.45, mm: 2.845, em: 10, ex: 4.3, sp: 0 };

const SYMBOLS = {
  "&": "&", "%": "%", $: "$", "#": "#", _: "_", "{": "{", "}": "}", " ": " ", ",": "\u2009", ";": " ", ":": " ", "!": "", "/": "", "-": "", "@": "",
  textbar: "|", textbackslash: "\\", textasciitilde: "~", textasciicircum: "^", ldots: "…", dots: "…", textbullet: "•", bullet: "•", cdot: "·", cdotp: "·", textperiodcentered: "·",
  textendash: "–", textemdash: "—", textregistered: "®", texttrademark: "™", copyright: "©", degree: "°", times: "×", rightarrow: "→", to: "→", leftarrow: "←", sim: "~", approx: "≈", geq: "≥", ge: "≥", leq: "≤", le: "≤", pm: "±", mid: "|", vert: "|", star: "★", diamond: "◆", LaTeX: "LaTeX", TeX: "TeX",
  Rightarrow: "⇒", leftrightarrow: "↔", uparrow: "↑", downarrow: "↓", neq: "≠", ne: "≠", infty: "∞", circ: "∘", cdots: "⋯", ast: "*", div: "÷", sum: "∑", partial: "∂", nabla: "∇", in: "∈", checkmark: "✓", triangleright: "▹", blacktriangleright: "▸", square: "□", blacksquare: "■", lbrace: "{", rbrace: "}", backslash: "\\", slash: "/", "|": "‖", ">": " ",
  textasteriskcentered: "*", textdollar: "$", textunderscore: "_", textquotesingle: "'", textquoteright: "’", textquoteleft: "‘", textquotedblleft: "“", textquotedblright: "”", textrightarrow: "→", textdegree: "°", textpm: "±", texttimes: "×", textordfeminine: "ª", textordmasculine: "º", textcopyright: "©", texteuro: "€", euro: "€", EUR: "€", pounds: "£", textsterling: "£", textemdash: "—", textcelsius: "℃", guillemotleft: "«", guillemotright: "»", oe: "œ", OE: "Œ", dh: "ð", DH: "Ð", th: "þ", TH: "Þ", j: "ȷ", log: "log", ln: "ln", max: "max", min: "min", sin: "sin", cos: "cos", exp: "exp",
  textless: "<", textgreater: ">", ss: "ß", ae: "æ", AE: "Æ", o: "ø", O: "Ø", aa: "å", AA: "Å", l: "ł", L: "Ł", i: "ı", quad: "\u2003", qquad: "\u2003\u2003", enspace: "\u2002", thinspace: "\u2009", space: " ", enskip: "\u2002", P: "¶", S: "§", alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", epsilon: "ε", theta: "θ", phi: "φ", omega: "ω", Omega: "Ω", Sigma: "Σ", tau: "τ", rho: "ρ", eta: "η", lambda: "λ", mu: "μ", sigma: "σ", pi: "π",
};
const ACCENTS = { "'": "\u0301", "`": "\u0300", "^": "\u0302", '"': "\u0308", "~": "\u0303", "=": "\u0304", ".": "\u0307", c: "\u0327", v: "\u030c", u: "\u0306", H: "\u030b", k: "\u0328", r: "\u030a", d: "\u0323" };
const ICON_NAMES = [
  [/map-?pin/i, "pin"], [/map-?marker|location/i, "marker"], [/phone|mobile|whatsapp/i, "phone"], [/envelope|^at$|mail/i, "mail"], [/linkedin/i, "linkedin"], [/github/i, "github"], [/gitlab/i, "gitlab"],
  [/twitter/i, "twitter"], [/stack-?overflow/i, "stackoverflow"], [/external/i, "external"], [/^(laptop-?)?code/i, "code"], [/calendar/i, "calendar"], [/graduation|university|school/i, "school"], [/briefcase|suitcase/i, "work"], [/^home/i, "home"], [/globe|link|laptop|chrome/i, "web"],
];
/** Commands that set something up, and how many groups belong to them. They print nothing. */
const SETTINGS = {
  setlength: 2, addtolength: 2, setcounter: 2, addtocounter: 2, stepcounter: 1, refstepcounter: 1, newlength: 1, newcounter: 1, newif: 1, definecolor: 3, colorlet: 2, pagecolor: 1, pagestyle: 1, thispagestyle: 1, pagenumbering: 1, usepackage: 1, RequirePackage: 1, input: 1, include: 1, includeonly: 1,
  label: 1, ref: 1, pageref: 1, cite: 1, nocite: 1, bibliography: 1, bibliographystyle: 1, graphicspath: 1, includegraphics: 1, includepdf: 1, phantom: 1, vphantom: 1, hphantom: 1, hypersetup: 1, geometry: 1, newgeometry: 1, urlstyle: 1, linespread: 1, setstretch: 1, setlist: 1, newlist: 3, titleformat: 5, titlespacing: 4, titlerule: 0,
  fancyhead: 1, fancyfoot: 1, fancyhf: 1, lhead: 1, chead: 1, rhead: 1, lfoot: 1, cfoot: 1, rfoot: 1, makecvfooter: 3, setmainfont: 1, setsansfont: 1, setmonofont: 1, newfontfamily: 2, fontfamily: 1, fontseries: 1, fontshape: 1, usefont: 4, hyphenation: 1, pdfinfo: 1, hyperref: 0, columnratio: 1, enlargethispage: 1, moderncvstyle: 1, moderncvcolor: 1, moderncvtheme: 1, moderncvicons: 1, pdfbookmark: 2, needspace: 1, Needspace: 1, special: 1, directlua: 1, write: 1, message: 1, typeout: 1, openout: 0, vcenter: 0, hbox: 0,
};
/** Commands that print their group as it is. */
const WRAPPERS = /^(textrm|textsf|textnormal|textup|textmd|text|mathrm|mathit|mathsf|mathtt|operatorname|mbox|hbox|fbox|vbox|hl|ul|so|centerline|makebox|framebox|parbox|scalebox|resizebox|rotatebox|shortstack|makecell|vtop|ensuremath|footnote|footnotetext|caption|thanks)$/;
const LISTS_ = /^(itemize|enumerate|description|list|trivlist|etaremune|compactitem|compactenum|compactdesc|inparaenum|tightemize|tightitemize|cvitems|zitemize|bullets)$/;
const TABLES = /^(tabular|tabularx|tabulary|longtable|supertabular|xltabular|array)$/;
const COLORS = { black: "000000", white: "ffffff", red: "ff0000", green: "00ff00", blue: "0000ff", cyan: "00ffff", magenta: "ff00ff", yellow: "ffff00", gray: "808080", darkgray: "404040", lightgray: "bfbfbf", orange: "ff8000", purple: "bf0040", teal: "008080", brown: "bf8040", violet: "800080", olive: "808000", NavyBlue: "006eb8", RoyalBlue: "0071bc", MidnightBlue: "006795", ForestGreen: "009b55", Maroon: "af3235", Blue: "2d2f92", Black: "221e1f" };

const escapeHtml = (text) => text.replace(/[&<>"]/g, (letter) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[letter]);

/** An address may have a bare "%" in it. That is no comment. */
const ADDRESS = /\\(?:href|url|nolinkurl)\s*\{[^{}\n]*\}/y;

/** Where the group that starts at `at` ends, just after its closing sign. -1 if it doesn't. */
function endOf(source, at, open = "{", close = "}") {
  let depth = 0;
  for (let i = at; i < source.length; i++) {
    if (source[i] === "\\") {
      ADDRESS.lastIndex = i;
      i = ADDRESS.test(source) ? ADDRESS.lastIndex - 1 : i + 1;
    } else if (source[i] === "%" && open === "{") i = source.indexOf("\n", i) < 0 ? source.length : source.indexOf("\n", i);
    else if (source[i] === open) depth++;
    else if (source[i] === close && --depth === 0) return i + 1;
    // Braces shield what is in a square group.
    else if (open === "[" && source[i] === "{") i = Math.max(i, endOf(source, i) - 1);
    else if (open === "[" && source[i] === "}") return -1;
  }
  return -1;
}
/** Skips spaces, line ends and comments. */
function skip(source, at) {
  for (;;) {
    const space = /^\s+/.exec(source.slice(at, at + 200));
    if (space) at += space[0].length;
    else if (source[at] === "%") at = source.indexOf("\n", at) < 0 ? source.length : source.indexOf("\n", at) + 1;
    else return at;
  }
}
/** The next argument: a group, a command, or one letter. */
function argument(source, at) {
  const from = skip(source, at);
  if (source[from] === "{") {
    const end = endOf(source, from);
    return end < 0 ? null : { text: source.slice(from + 1, end - 1), from: from + 1, to: end - 1, end };
  }
  const word = /^\\(?:[a-zA-Z@]+\*?|.)/s.exec(source.slice(from, from + 80))?.[0] ?? source[from];
  return word ? { text: word, from, to: from + word.length, end: from + word.length } : null;
}
function option(source, at) {
  const from = skip(source, at);
  if (source[from] !== "[") return { text: null, end: at };
  const end = endOf(source, from, "[", "]");
  return end < 0 ? { text: null, end: at } : { text: source.slice(from + 1, end - 1), end };
}

/** Takes the comments out. The line end goes with them, unless an empty line follows. */
const withoutComments = (source) =>
  source.replace(/(\\(?:href|url|nolinkurl)\s*\{[^{}\n]*\})|(?<!\\)((?:\\\\)*)%[^\n]*(\n(?![ \t]*\n)[ \t]*)?/g, (_all, address, slashes) => address ?? slashes);

/** Drops braces that have no partner, so that a slip in one line doesn't take the rest along. */
function balance(source) {
  const open = [];
  const lone = new Set();
  for (let i = 0; i < source.length; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === "{") open.push(i);
    else if (source[i] === "}" && open.pop() === undefined) lone.add(i);
  }
  for (const at of open) lone.add(at);
  return lone.size === 0 ? source : [...source.split("")].filter((_letter, index) => !lone.has(index)).join("");
}

/** Code without comments, stray braces and signs that mean something here. */
const tidy = (source) =>
  balance(withoutComments(source.replace(/\r\n?/g, "\n").replace(/[\0-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\\begin\s*\{comment\}[\s\S]*?(\\end\s*\{comment\}|$)/g, "")));

const DEFINITION = /\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand|(?:New|Renew|Provide|Declare)DocumentCommand|(?:re)?newenvironment|(?:New|Renew|Provide|Declare)DocumentEnvironment|[gex]?def|let)(?![a-zA-Z@])\*?/g;

/** One command or environment that the résumé makes itself. An environment is kept as "begin <name>". */
function readDefinition(source, at, found) {
  const name = argument(source, at + found.length);
  if (!name) return { end: at + found.length };
  const key = name.text.trim().replace(/^\\/, "");
  if (/let$/.test(found)) {
    const equals = /^\s*=?/.exec(source.slice(name.end, name.end + 80))[0].length;
    const other = argument(source, name.end + equals);
    return { key, same: other?.text.replace(/^\\/, ""), end: other?.end ?? name.end };
  }
  if (/def$/.test(found)) {
    const start = source.indexOf("{", name.end);
    const body = start < 0 ? null : argument(source, start);
    const count = body ? (source.slice(name.end, start).match(/#\d/g) ?? []).length : 0;
    return { key, count, first: null, body: body?.text, end: body?.end ?? name.end };
  }
  let count = 0;
  let first = null;
  let end = name.end;
  if (/Document/.test(found)) {
    const spec = argument(source, end);
    end = spec?.end ?? end;
    const letters = (spec?.text ?? "").replace(/\{[^{}]*\}/g, "");
    count = (letters.match(/[mor]/gi) ?? []).length;
    if (/^\s*s?\s*o/i.test(letters)) first = /O\s*\{([^{}]*)\}/.exec(spec.text)?.[1] ?? "";
  } else {
    const number = option(source, end);
    const given = option(source, number.end);
    count = Number(number.text) || 0;
    first = given.text;
    end = given.end;
  }
  const body = argument(source, end);
  if (!/nvironment/.test(found)) return { key, count, first, body: body?.text, end: body?.end ?? end };
  const close = body && argument(source, body.end);
  return { key: `begin ${key}`, count, first, body: body?.text, close: close?.text ?? "", end: close?.end ?? body?.end ?? end };
}

/** The commands that the résumé makes itself, on top of the ones of its class. */
function readMacros(source, own = "") {
  const macros = new Map();
  const add = (code, isOurs) => {
    let done = 0;
    for (const { index, 0: found } of code.matchAll(DEFINITION)) {
      // Not one that is only made inside another one.
      if (index < done) continue;
      const { key, same, count, first, body, close, end } = readDefinition(code, index, found);
      done = end;
      if (!key || !/^(begin )?[a-zA-Z@*]+$/.test(key)) continue;
      if (same !== undefined) {
        const other = macros.get(same);
        if (same !== key) macros.set(key, other ?? { count: 0, first: null, body: "", same });
        continue;
      }
      // One that is made of itself, or of the inside of LaTeX, says nothing to us.
      const isInner = body === undefined || /\\@(startsection|ifstar|ifnextchar)/.test(body) || new RegExp(`\\\\${key.replace(/^begin /, "begin\\s*\\{").replace(/\*/g, "\\*")}(?![a-zA-Z@])`).test(body);
      if (!isInner) macros.set(key, { count: Math.min(count, 9), first, body, close, isOurs });
    }
  };
  add(own, true);
  add(source, false);
  // Commands such as \resumeItemListStart hide where a list begins and ends.
  const marks = [...macros].filter(([key, { count, body, close }]) => count === 0 && close === undefined && /\\(begin|end)\s*\{/.test(body) && /^[a-zA-Z@]+$/.test(key));
  if (marks.length > 0) {
    const names = new RegExp(`\\\\(${marks.map(([key]) => key).join("|")})(?![a-zA-Z@])`, "g");
    const inner = new Map(marks.map(([key, { body }]) => [key, body]));
    macros.spell = (text) => text.replace(names, (_all, key) => `${inner.get(key)} `);
    for (const macro of macros.values()) if (!macro.same) macro.body = macros.spell(macro.body);
  }
  return macros;
}

/** A length in points. `width` is how wide the text is. */
function lengthOf(text, size, width = 0) {
  const [, sign, number, unit] = /^[\s{]*(-?)\s*([\d.]*)\s*\\?([a-z]+)/i.exec(text ?? "") ?? [];
  if (!unit || (!number && !/\\/.test(text))) return 0;
  const scale = unit === "em" ? size : unit === "ex" ? size * 0.43 : /^(text|line|column|paper)width$|^hsize$/.test(unit) ? width : (UNITS[unit] ?? 0);
  const length = (number ? Number(number) : 1) * scale * (sign ? -1 : 1);
  return Number.isFinite(length) ? Math.max(-LIMITS.length, Math.min(LIMITS.length, length)) : 0;
}
const LENGTH = /^\s*=?\s*-?\s*[\d.]*\s*(\\[a-zA-Z]+|pt|bp|in|cm|mm|em|ex|sp|pc)(?![a-zA-Z])(\s*(plus|minus)\s*-?[\d.]+\s*[a-z]+)*/;
/** A width, or something like "colorlinks=true": it sets something up and isn't text. */
const isSetting = (text) => /^\s*-?[\d.]*\s*(\\(text|line|column|paper)?(width|height|baselineskip)|pt|in|cm|mm|em|ex)\s*$/.test(text) || /^\s*[\w-]+=[^\s,]+(\s*,\s*[\w-]+=[^\s,]+)*\s*$/.test(text) || /^\s*[tbch]!?\s*$/.test(text);

/** Splits at the top level only, so not in a group. */
function split(source, isEnd) {
  const parts = [];
  let from = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === "{") i = Math.max(i, endOf(source, i) - 1);
    else {
      const length = isEnd(source, i);
      if (length) {
        parts.push(source.slice(from, i));
        from = i + length;
        i = from - 1;
      } else if (source.startsWith("\\begin{", i)) {
        // What is inside another table or list belongs to that.
        const kind = argument(source, i + 6);
        const inner = kind && findEnd(source, kind.end, kind.text);
        i = inner && inner.to > inner.from ? inner.to - 1 : i + 1;
      } else if (source[i] === "\\") i++;
    }
  }
  return [...parts, source.slice(from)];
}

/** Finds something that isn't in a comment. */
function findLive(source, pattern, from = 0) {
  const marks = new RegExp(pattern, "g");
  marks.lastIndex = from;
  for (let found = marks.exec(source); found; found = marks.exec(source)) {
    const line = source.slice(source.lastIndexOf("\n", found.index) + 1, found.index);
    if (!/(?<!\\)(\\\\)*%/.test(line)) return found;
  }
  return null;
}

function parts(source) {
  if (typeof source !== "string" || source.length > LIMITS.chars) throw new Error("That is too long for a résumé.");
  const start = findLive(source, /\\begin\s*\{document\}/);
  if (!start) throw new Error("This isn't a whole LaTeX résumé. Copy all of it from Overleaf, from \\documentclass to \\end{document}.");
  const from = start.index + start[0].length;
  const end = findLive(source, /\\end\s*\{document\}/, from);
  return { preamble: tidy(source.slice(0, start.index)), from, body: source.slice(from, end?.index) };
}

const classOf = (preamble) => /\\documentclass\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/.exec(preamble)?.[1].trim() ?? "";

/** The résumé's own commands and those of its class. `body` has no comments. */
function macrosOf(preamble, body) {
  const code = /\\cventry(?![a-zA-Z])\s*(?:\[[^\]]*\])?/.exec(body);
  let groups = 0;
  for (let at = code ? code.index + code[0].length : -1; code && groups < 6; groups++) {
    if (body[skip(body, at)] !== "{") break;
    at = argument(body, at)?.end ?? body.length;
  }
  return readMacros(`${preamble}\n${body}`, commandsFor(classOf(preamble), groups));
}

/** What is typed for the top of the page, for classes that write it themselves. */
function fieldsOf(preamble, body, macros) {
  const className = classOf(preamble);
  const all = `${preamble}\n${body}`;
  const isOwnTitle = /\\maketitle(?![a-zA-Z])/.test(body) && !macros.has("maketitle");
  if (!HEADER.test(body) && className !== "resume" && !isOwnTitle) return { names: new Set(), header: "" };
  const names = (isOwnTitle ? ["title", "author", "date"] : FIELDS).filter((name) => !macros.has(name) || macros.get(name).isOurs);
  const found = [];
  for (const match of all.matchAll(new RegExp(`\\\\(${names.join("|")})(?![a-zA-Z@])[ \\t]*(?:\\[([^\\]\\n]*)\\])?`, "g"))) {
    const args = [];
    for (let at = match.index + match[0].length; args.length < 3 && /^\s*\{/.test(all.slice(at, at + 40)); ) {
      const given = argument(all, at);
      if (!given) break;
      args.push(given.text);
      at = given.end;
    }
    if (args.length > 0) found.push({ name: match[1], kind: match[2] ?? "", args });
  }
  const words = (name) => found.find((field) => field.name === name)?.args[0]?.replace(/\\and(?![a-zA-Z])/g, "\\quad ") ?? "";
  const header = isOwnTitle ? `\\begin{center}{\\LARGE ${words("title")}}\\\\[6pt] {\\large ${words("author")}}\\\\[3pt] {\\large ${words("date")}}\\end{center}` : headerOf(found, className);
  return { names: new Set([...found.map(({ name }) => name), "personalinfo"]), header };
}

/** The sheet and its edges, in TeX points. */
function pageOf(preamble, normal) {
  const total = (name, action) => [...preamble.matchAll(new RegExp(`\\\\${action}\\s*\\{?\\s*\\\\${name}\\s*\\}?\\s*\\{([^}]*)\\}`, "g"))].map(([, space]) => lengthOf(space, normal));
  const added = (name) => total(name, "addtolength").reduce((all, space) => all + space, 0);
  /** "\setlength{\textwidth}{7in}", "\textwidth=7in" or "\textwidth 7in" */
  const given = (name) => total(name, "setlength").at(-1) ?? [...preamble.matchAll(new RegExp(`\\\\${name}\\s*=?\\s*(-?[\\d.]+\\s*(?:true)?[a-z]{2})`, "g"))].map(([, space]) => lengthOf(space, normal)).at(-1);
  const [width, height] = /letterpaper/.test(preamble) || !/a4paper/.test(preamble) ? [614.3, 794.97] : [597.5, 845.05];
  const inch = 72.27;
  const geometry = [...preamble.matchAll(/\\usepackage\s*\[([^\]]*)\]\s*\{geometry\}|\\geometry\s*\{([^}]*)\}/g)].map(([, one, two]) => one ?? two).join(",");
  let page;
  if (geometry) {
    const side = (...names) => {
      for (const name of names) {
        const found = new RegExp(`(?:^|[,\\s])${name}\\s*=\\s*([^,\\]]+)`).exec(geometry);
        if (found) return lengthOf(found[1], normal);
      }
      const scale = Number(/(?:^|[,\s])scale\s*=\s*([\d.]+)/.exec(geometry)?.[1]);
      return scale > 0.4 && scale < 1 ? ((1 - scale) / 2) * (/left|right/.test(names[0]) ? width : height) : inch;
    };
    page = { left: side("left", "lmargin", "inner", "hmargin", "margin"), right: side("right", "rmargin", "outer", "hmargin", "margin"), top: side("top", "tmargin", "vmargin", "margin"), bottom: side("bottom", "bmargin", "vmargin", "margin") };
  } else {
    const isFull = /\{fullpage\}/.test(preamble);
    const from = isFull ? inch : 1.7 * inch;
    const [side, top] = [given("oddsidemargin"), given("topmargin")];
    const l = (side === undefined ? from : inch + side) + added("oddsidemargin");
    const t = (top === undefined ? from : inch + top + (given("headheight") ?? 12) + (given("headsep") ?? 25)) + added("topmargin");
    page = { left: l, top: t, right: width - l - ((given("textwidth") ?? width - 2 * from) + added("textwidth")), bottom: height - t - ((given("textheight") ?? height - 2 * from) + added("textheight")) };
  }
  for (const key of Object.keys(page)) page[key] = Math.max(10, Math.min(page[key], 200));
  return { ...page, width, height };
}

/** The colors that have a name here. One that can't be read on white is left out. */
function colorsOf(preamble) {
  const colors = new Map(Object.entries(COLORS));
  const hex = (numbers) => numbers.map((number) => Math.round(Math.max(0, Math.min(255, number || 0))).toString(16).padStart(2, "0")).join("");
  const mix = (text) => {
    const [name, ...rest] = String(text).trim().replace(/^\./, "black").split("!");
    let color = colors.get(name);
    for (let i = 0; color && i < rest.length; i += 2) {
      const part = Math.max(0, Math.min(100, Number(rest[i]) || 0)) / 100;
      const other = colors.get(rest[i + 1] ?? "white") ?? "ffffff";
      color = hex([0, 2, 4].map((at) => parseInt(color.slice(at, at + 2), 16) * part + parseInt(other.slice(at, at + 2), 16) * (1 - part)));
    }
    return color;
  };
  const read = (model, value) => {
    const numbers = value.split(",").map(Number);
    if (model === "HTML") return /^\s*[\da-f]{6}\s*$/i.test(value) ? value.trim().toLowerCase() : undefined;
    if (model === "RGB" && numbers.length === 3) return hex(numbers);
    if (model === "rgb" && numbers.length === 3) return hex(numbers.map((number) => number * 255));
    if (model === "gray") return hex(Array(3).fill(numbers[0] * 255));
    if (model === "cmyk" && numbers.length === 4) return hex(numbers.slice(0, 3).map((number) => 255 * (1 - number) * (1 - numbers[3])));
    return undefined;
  };
  for (const [, name, model, value] of preamble.matchAll(/\\definecolor\s*\{([^{}]*)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}|\\colorlet\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)) if (name) colors.set(name.trim(), read(model.trim(), value) ?? "000000");
  for (const [, name, other] of preamble.matchAll(/\\colorlet\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)) colors.set(name.trim(), mix(other) ?? "000000");
  return (text, model = null) => {
    const color = model ? read(model.trim(), text) : mix(text);
    if (!color || color === "000000") return "";
    const [r, g, b] = [0, 2, 4].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
    return 0.3 * r + 0.59 * g + 0.11 * b > 0.78 ? "" : `#${color}`;
  };
}

/** How the titles of the sections look. */
function titleOf(preamble, normal, look, colorOf) {
  const plain = { before: 0, after: 0, above: null, below: null, rule: false, bold: true, small: false, size: 6, align: "", caps: false, color: "", ...look?.title };
  const spacing = /\\titlespacing\*?\s*\{\\section\}\s*\{[^{}]*\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/.exec(preamble);
  if (spacing) Object.assign(plain, { above: lengthOf(spacing[1], normal), below: lengthOf(spacing[2], normal) });
  const heading = /\\titleformat\*?\s*\{\\section\}/.exec(preamble);
  if (!heading) return plain;
  let at = option(preamble, heading.index + heading[0].length).end;
  const groups = [];
  for (const count = /\*/.test(heading[0]) ? 1 : 4; groups.length < count; ) {
    const group = argument(preamble, at);
    if (!group) break;
    groups.push(group.text);
    at = group.end;
  }
  const after = option(preamble, at).text ?? "";
  const sum = (text) => [...text.matchAll(/\\vspace\*?\{([^}]*)\}/g)].reduce((all, [, space]) => all + lengthOf(space, normal), 0);
  const style = `${groups[0] ?? ""}${groups[3] ?? ""}`;
  const isBold = /\\bfseries|\\textbf|\\bf(?![a-z])/.test(style);
  const color = /\\color\s*(?:\[([^\]]*)\])?\s*\{([^{}]*)\}/.exec(style);
  return {
    ...plain,
    before: sum(style), after: sum(after), rule: /\\titlerule|\\hrule|\\rule/.test(after), bold: isBold,
    small: /\\scshape|\\textsc/.test(style) && !isBold, caps: /\\MakeUppercase|\\uppercase/.test(style),
    size: SIZES.findIndex((name) => new RegExp(`\\\\${name}(?![a-zA-Z])`).test(style)), align: /\\centering|\\filcenter/.test(style) ? "center" : "",
    color: color ? colorOf(color[2], color[1]) : "",
  };
}

/** The columns of a table: how each stands, how wide it is, and what goes before its words. */
function columnsOf(spec, width, depth = 0) {
  const columns = [];
  let isSpread = false;
  let before = "";
  for (let at = 0; at < spec.length && columns.length < 40; ) {
    const letter = spec[at++];
    const group = () => {
      const found = argument(spec, at);
      at = found?.end ?? spec.length;
      return found?.text ?? "";
    };
    if (/[@!<]/.test(letter)) isSpread = /\\fill/.test(group()) || isSpread;
    else if (letter === ">") before += group();
    else if (letter === "*") {
      const count = Math.min(20, Number(group()) || 0);
      const inner = columnsOf(group(), width, depth + 1);
      if (depth < 3) for (let i = 0; i < count; i++) columns.push(...inner.columns);
    } else if (/[a-zA-Z]/.test(letter)) {
      const size = spec[at] === "{" ? group() : "";
      const own = /\\raggedleft/.test(before) ? "right" : /\\centering/.test(before) ? "center" : "";
      columns.push({ align: own || (/[rRS]/.test(letter) ? "right" : /[cC]/.test(letter) ? "center" : ""), width: size ? lengthOf(size.replace(/^\\dimexpr\s*/, ""), 10, width) : 0, isWide: letter === "X", before });
      before = "";
    }
  }
  return { columns, isSpread };
}

/** Lays the résumé out as lines and the space between them, in TeX points. */
function layOut(source) {
  const { preamble, body: raw } = parts(source);
  const body = tidy(raw);
  const macros = macrosOf(preamble, body);
  const { names, header } = fieldsOf(preamble, body, macros);
  const whole = classOf(preamble) === "resume" && header ? `${header}\n${body}` : body;
  return compose(macros.spell?.(whole) ?? whole, { preamble, macros, fields: names, header });
}

/** @returns {{ lines: object[], page: object, family: string }} */
function compose(body, { preamble = "", macros, fields = new Set(), header = "" }) {
  const base = Number(/\\documentclass\s*\[[^\]]*?\b(\d+)pt/.exec(preamble)?.[1]) || 10;
  const scale = SCALES[base] ?? SCALES[10];
  const lists = LISTS[base] ?? LISTS[10];
  const normal = scale[4][0];
  const page = pageOf(preamble, normal);
  const textWidth = page.width - page.left - page.right;
  const look = LOOKS[classOf(preamble)];
  const colorOf = colorsOf(preamble);
  const title = titleOf(preamble, normal, look, colorOf);
  const listSettings = [...preamble.matchAll(/\\setlist\s*(?:\[([^\]]*)\])?\s*\{([^{}]*)\}/g)].filter(([, kind]) => !kind || /itemize|^1/.test(kind)).map(([, , settings]) => settings).join(",");
  const parSkip = lengthOf(/\\setlength\s*\{?\\parskip\}?\s*\{([^{}]*)\}/.exec(preamble)?.[1], normal);
  const links = /colorlinks(?!\s*=\s*false)/.test(preamble) ? colorOf(/urlcolor\s*=\s*\{?([^,{}\]]+)/.exec(preamble)?.[1] ?? "magenta") : "";
  /** Switches such as \newif\ifdraft \drafttrue. */
  const flags = new Map([["iftrue", true], ["iffalse", false]]);
  for (const [, name] of preamble.matchAll(/\\newif\s*\\if([a-zA-Z@]+)/g)) flags.set(`if${name}`, new RegExp(`\\\\${name}true(?![a-zA-Z@])`).test(preamble));

  let lines = [];
  let gap = [0, 0];
  /** The space that came last. Space around a list or a title isn't added to it, the larger one counts. */
  let last = [0, 0];
  const clamp = (space) => Math.max(-LIMITS.length, Math.min(LIMITS.length, space));
  const add = (natural, shrink = 0) => {
    gap = [clamp(gap[0] + natural), clamp(gap[1] + shrink)];
    last = [0, 0];
  };
  const addLarger = (natural, shrink) => {
    if (natural <= last[0]) return;
    const more = [natural - last[0], shrink - last[1]];
    add(...more);
    last = [natural, shrink];
  };
  let html = "";
  let after = 0;
  let steps = 0;
  let grown = 0;
  let swaps = 0;
  /** What holds for the line that is being written. */
  let left = 0;
  let align = "";
  let bullet = "";
  /** The size of the last words. It sets the height of the line. */
  let size = 4;
  let big = 0;
  /** How many rows the table had that came right before. */
  let rows = 0;
  /** Letters of another size than their line say so. */
  const sized = (words, line) => words.replace(/\u0002(\d)/g, (_all, own) => (Number(own) === line ? "" : `font-size:${(scale[own][0] * PT).toFixed(2)}pt`));
  const block = () => ({ gap, line: scale[4][1], size: scale[4][0], left });
  const push = (line) => {
    lines.push(line);
    gap = [0, 0];
    last = [0, 0];
    rows = 0;
  };

  function flush() {
    const words = sized(html.trim(), size);
    html = "";
    if (words.replace(/\u0001/g, "").trim()) {
      push({ kind: "text", html: words, gap, line: scale[size][1], tall: scale[big][0], size: scale[size][0], left, align, bullet });
      bullet = "";
    }
    big = 0;
    if (after) add(after);
    after = 0;
  }
  function put(text, style) {
    if (!text) return;
    let words = style.caps ? text.toUpperCase() : text;
    words = escapeHtml(words);
    if (/^ *$/.test(words)) {
      if (html && !/\s$/.test(html)) html += " ";
      return;
    }
    const css = [
      style.bold && "font-weight:700", style.italic && "font-style:italic", (style.under || style.strike) && `text-decoration:${style.strike ? "line-through" : "underline"}`, style.mono && "font-family:monospace",
      style.small && !style.bold && "font-variant:small-caps", style.color && `color:${style.color}`, style.up && `position:relative;top:${style.up > 0 ? "-.4" : ".2"}em`,
      `\u0002${style.up ? Math.max(0, style.size - 2) : style.size}`,
    ].filter(Boolean).join(";");
    align = style.align;
    if (!style.up) {
      size = style.size;
      big = Math.max(big, size);
    }
    const inner = `<span style="${css}">${words}</span>`;
    html += style.link ? `<a href="${escapeHtml(style.link)}">${inner}</a>` : inner;
  }

  const plainQuotes = (text) => text.replace(/---/g, "—").replace(/--/g, "–").replace(/``|''/g, (quote) => (quote === "``" ? "“" : "”")).replace(/`/g, "‘").replace(/'/g, "’").replace(/~/g, "\u00a0").replace(/[ \t\n]+/g, " ");

  /** Writes a piece apart from the lines around it, such as a cell. `raw` is set when it is only words on one line. */
  function capture(text, style, depth) {
    const before = [lines, html, gap, last, after, left, align, bullet, size, big, rows];
    [lines, html, gap, last, after, left, align, bullet, size, big, rows] = [[], "", [0, 0], [0, 0], 0, 0, style.align, "", style.size, 0, 0];
    write(text, { ...style, level: null, lists: 0 }, depth);
    const raw = lines.length === 0 ? html : null;
    const rest = after;
    flush();
    const found = { raw, after: rest, lines };
    [lines, html, gap, last, after, left, align, bullet, size, big, rows] = before;
    return found;
  }
  function pushColumns(cells, style, depth) {
    flush();
    const made = cells.map(({ text, width }) => ({ width: Math.max(0.02, Math.min(1, width / textWidth)), lines: capture(text, { ...style, align: "" }, depth).lines }));
    // Small numbers, such as "0.5\textwidth" twice with space between, would not fit next to each other.
    push({ kind: "columns", columns: made, ...block() });
  }

  function writeTable(kind, isStar, text, end, style, depth) {
    const isX = /^(tabular[xy]|xltabular)$/.test(kind);
    if (isStar || isX) end = argument(text, end)?.end ?? end;
    end = option(text, end).end;
    const spec = argument(text, end);
    end = spec?.end ?? end;
    const { columns, isSpread } = columnsOf(spec?.text ?? "", textWidth);
    const end_ = findEnd(text, end, isStar ? `${kind}*` : kind);
    if (html.trim()) flush();
    const found = split(text.slice(end, end_.from), (all, i) => (all[i] !== "\\" ? 0 : all[i + 1] === "\\" ? 2 : all.startsWith("\\tabularnewline", i) ? 15 : 0));
    const table = [];
    let space = 0;
    let rest = 0;
    let isRuled = false;
    for (let [index, row] of found.entries()) {
      const more = index > 0 ? /^\*?\s*\[([^\]]*)\]/.exec(row) : null;
      if (more) row = row.slice(more[0].length);
      if (more) space += lengthOf(more[1], normal);
      row = row.replace(/\\(hline|toprule|midrule|bottomrule|endhead|endfirsthead|endfoot|(cline|cmidrule)\s*(\([^)]*\))?\s*\{[^{}]*\})(?![a-zA-Z])\s*(\[[^\]]*\])?/g, (all, name) => ((isRuled ||= !/^end/.test(name)), " "));
      if (!row.trim()) continue;
      let column = 0;
      const cells = split(row, (all, i) => (all[i] === "&" ? 1 : 0)).map((cell) => {
        const wide = /^\s*\\multicolumn(?![a-zA-Z])/.exec(cell);
        let own = columns[column];
        let span = 1;
        if (wide) {
          const count = argument(cell, wide[0].length);
          const shape = count && argument(cell, count.end);
          const words = shape && argument(cell, shape.end);
          span = Math.max(1, Math.min(40, Number(count?.text) || 1));
          own = columnsOf(shape?.text ?? "", textWidth).columns[0];
          cell = words ? `${words.text}${cell.slice(words.end)}` : "";
        }
        column += span;
        const made = capture(`${own?.before ? `${own.before} ` : ""}${cell}`, { ...style, align: own?.align ?? "" }, depth);
        rest += made.raw === null ? 0 : made.after;
        return { ...made, span, align: own?.align ?? "", html: made.raw === null ? null : sized(made.raw.trim(), style.size) };
      });
      table.push({ cells, space, isRuled });
      space = 0;
      isRuled = false;
    }
    const isPair = isX && columns[0]?.isWide && columns.at(-1).align === "right";
    if ((isStar || isSpread || isPair) && table.every(({ cells }) => cells.every((cell) => cell.html !== null))) {
      for (const row of table) {
        if (row.isRuled) push({ kind: "rule", gap, line: 2, size: 2, left });
        if (row.space) add(row.space);
        push({ kind: "row", cells: row.cells.map((cell) => cell.html), gap, line: scale[style.size][1], size: scale[style.size][0], left });
      }
    } else if (table.length > 0) push({ ...block(), kind: "table", rows: table, columns, align: style.align, isWide: isStar || isX, line: scale[style.size][1], size: scale[style.size][0] });
    if (isRuled && table.length > 0) push({ kind: "rule", gap, line: 2, size: 2, left });
    rows = table.length;
    // Space that is asked for in a line comes after it.
    if (rest) add(rest);
    return end_.to;
  }

  /** Writes what stands between \begin and \end. Returns where it ends. */
  function writeBlock(text, at, end, style, depth) {
    const name = argument(text, end);
    end = name?.end ?? end;
    const isStar = /\*$/.test(name?.text ?? "");
    const kind = (name?.text ?? "").replace(/\*$/, "");
    if (LISTS_.test(kind)) {
      const settings = option(text, end);
      end = settings.end;
      const isList = kind === "list";
      const sign = isList ? argument(text, end) : null;
      if (isList) end = argument(text, sign?.end ?? end)?.end ?? end;
      const end_ = findEnd(text, end, name.text);
      flush();
      writeList(kind, `${settings.text ?? (/^(tight|compact|cvitems|z)/.test(kind) ? "nosep" : "")},${listSettings}`, sign, text.slice(end, end_.from), style, depth);
      return end_.to;
    }
    if (TABLES.test(kind)) return writeTable(kind, isStar, text, end, style, depth + 1);
    if (kind === "center" || kind === "flushleft" || kind === "flushright") {
      const end_ = findEnd(text, end, kind);
      flush();
      addLarger(...lists[0].around);
      write(text.slice(end, end_.from), { ...style, align: { center: "center", flushright: "right" }[kind] ?? "" }, depth + 1);
      flush();
      addLarger(...lists[0].around);
      return end_.to;
    }
    if (kind === "minipage") {
      const cells = [];
      const glue = /[ \t]*\n?[ \t]*(?:(?:\\hfill|\\hfil|\\hspace\*?\s*\{[^{}]*\}|\\qquad|\\quad|~|\\[ ,;])\s*)*\\begin\s*\{minipage\}/y;
      for (;;) {
        for (let i = 0; i < 3; i++) end = option(text, end).end;
        const width = argument(text, end);
        const end_ = findEnd(text, width?.end ?? end, kind);
        cells.push({ width: lengthOf(width?.text.replace(/^\\dimexpr\s*/, ""), normal, textWidth) || textWidth, text: text.slice(width?.end ?? end, end_.from) });
        end = end_.to;
        glue.lastIndex = end;
        if (!glue.test(text)) break;
        end = glue.lastIndex;
      }
      pushColumns(cells, style, depth + 1);
      return end;
    }
    if (kind === "paracol" || kind === "multicols") {
      const count = Math.max(1, Math.min(4, Number(argument(text, end)?.text) || 2));
      end = option(text, argument(text, end)?.end ?? end).end;
      const end_ = findEnd(text, end, name.text);
      const inner = text.slice(end, end_.from);
      flush();
      if (kind === "multicols") push({ ...block(), kind: "columns", count, columns: [{ width: 1, lines: capture(inner, style, depth + 1).lines }] });
      else {
        const ratio = Number(/\\columnratio\s*\{\s*([\d.]+)/.exec(`${text}${preamble}`)?.[1]) || 1 / count;
        const cells = Array.from({ length: count }, (_none, index) => ({ width: textWidth * 0.96 * (index === 0 ? ratio : (1 - ratio) / (count - 1 || 1)), text: "" }));
        split(inner, (all, i) => /^\\switchcolumn(?![a-zA-Z])\*?(\[[^\]]*\])?/.exec(all.slice(i, i + 80))?.[0].length ?? 0).forEach((piece, index) => (cells[index % count].text += `\n\n${piece}`));
        pushColumns(cells, style, depth + 1);
      }
      return end_.to;
    }
    if (kind === "tikzpicture" || kind === "verbatim" || kind === "lstlisting") {
      const end_ = findEnd(text, end, name.text);
      const inner = text.slice(end, end_.from);
      flush();
      if (kind === "tikzpicture") {
        // Only the words of a drawing.
        for (const { index, 0: found } of inner.matchAll(/\bnode\b[^;{]{0,300}\{/g)) {
          write(argument(inner, index + found.length - 1)?.text ?? "", style, depth + 1);
          flush();
        }
      } else for (const line of inner.split("\n")) {
        put(line.trim(), { ...style, mono: true });
        flush();
      }
      return end_.to;
    }
    if (kind === "tabbing") {
      const end_ = findEnd(text, end, kind);
      flush();
      write(text.slice(end, end_.from).replace(/^.*\\kill.*$/gm, "").replace(/\\[=>]/g, "\\quad "), style, depth + 1);
      flush();
      return end_.to;
    }
    // Something else that holds text.
    flush();
    const count = { adjustwidth: 2, changemargin: 2, spacing: 1, cvcolumns: 0, textblock: 1, wrapfigure: 2, thebibliography: 1 }[kind];
    if (count === undefined) return writeGroups(text, end, style, depth);
    end = option(text, end).end;
    for (let i = 0; i < count; i++) end = argument(text, end)?.end ?? end;
    return end;
  }

  function writeList(kind, settings, sign, text, style, depth) {
    const index = Math.min(style.lists, lists.length - 1);
    const number = (key) => new RegExp(`\\b${key}\\s*=\\s*([^,\\]]+)`).exec(settings)?.[1];
    const none = /\bnosep\b|\bnoitemsep\b/.test(settings);
    const around = number("topsep") ? [lengthOf(number("topsep"), normal), 0] : /\bnosep\b/.test(settings) ? [0, 0] : lists[index].around;
    const between = number("itemsep") ? [lengthOf(number("itemsep"), normal) + (number("parsep") ? lengthOf(number("parsep"), normal) : lists[index].between[0] / 2), 0] : none ? [0, 0] : lists[index].between;
    const inner = number("leftmargin")?.trim() === "*" ? 1.3 * normal : number("leftmargin") ? lengthOf(number("leftmargin"), normal, textWidth) : LEFT[Math.min(style.lists, 3)] * normal;
    const before = left;
    left = Math.max(-40, Math.min(left + inner, textWidth * 0.7));
    const label = /label\s*=\s*(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|[^,]*)/.exec(settings)?.[1].replace(/^\{([\s\S]*)\}$/, "$1") ?? sign?.text;
    const isCounted = /enum|etaremune/.test(kind);
    const own = macros.get(`labelitem${["i", "ii", "iii", "iv"][Math.min(style.lists, 3)]}`);
    const usual = isCounted ? "1." : /desc/.test(kind) ? "" : own ? textOf(own.body, macros) || "•" : ["•", "–", "*", "·"][Math.min(style.lists, 3)];
    const level = { between, sign: label === undefined ? usual : /\\(arabic|alph|Alph|roman|Roman)/.test(label) ? label : textOf(label, macros), isCounted, isBold: /desc/.test(kind), count: 0 };
    if (rows) add(ROW_SPACE[rows > 1 ? 1 : 0]);
    rows = 0;
    addLarger(...around);
    write(text, { ...style, lists: style.lists + 1, level }, depth + 1);
    flush();
    addLarger(...around);
    left = before;
    bullet = "";
  }

  /** The number of an item, such as "2." or "(b)". */
  function numbered({ sign, count }) {
    const letters = (from) => String.fromCharCode(from + ((count - 1) % 26));
    const roman = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"][count] ?? String(count);
    if (sign === "1.") return `${count}.`;
    const filled = sign.replace(/\\(arabic|alph|Alph|roman|Roman)\s*\*?/g, (_all, kind) => ({ arabic: String(count), alph: letters(97), Alph: letters(65), roman, Roman: roman.toUpperCase() })[kind]);
    return filled === sign ? sign : textOf(filled, macros);
  }

  /** Groups after something unknown. They may be words, so they are kept apart and shown. */
  function writeGroups(text, end, style, depth) {
    const groups = [];
    for (let found; groups.length < 12; end = found.end) {
      const from = groups.length > 0 ? skip(text, end) : end;
      const isOption = text[from] === "[";
      if (text[from] !== "{" && !isOption) break;
      found = isOption ? option(text, from) : argument(text, from);
      if (!found || found.end <= from) break;
      if (!isSetting(found.text) && !(found.text.trim() in COLORS)) groups.push(found.text);
    }
    groups.forEach((group, index) => {
      if (index > 0) html += html && !/\s$/.test(html) ? " " : "";
      write(group, style, depth + 1);
    });
    return end;
  }

  /** Picks a side of \if … \else … \fi. */
  function writeChoice(name, text, end, style, depth) {
    const marks = /\\(if(?!thenelse|strempty|blank)[a-zA-Z@]*|else|fi)(?![a-zA-Z@])/g;
    marks.lastIndex = end;
    let nested = 0;
    let other = -1;
    let stop = { index: text.length, 0: "" };
    for (let found = marks.exec(text); found; found = marks.exec(text)) {
      if (found[1] === "else") other = nested === 0 ? found.index : other;
      else if (found[1] !== "fi") nested++;
      else if (nested-- === 0) {
        stop = found;
        break;
      }
    }
    let yes = text.slice(end, other < 0 ? stop.index : other);
    const no = other < 0 ? "" : text.slice(other + 5, stop.index);
    let isTrue = flags.get(name);
    if (isTrue === undefined) {
      // "\ifx&#1&" and the like ask if something is empty.
      const empty = /^\s*(\\\\|&|\\empty|\\@empty|\\relax)\s*\1/.exec(yes);
      if (empty) yes = yes.slice(empty[0].length);
      isTrue = empty ? true : no.trim() ? false : name !== "ifx" && name !== "if";
      if (!empty && isTrue) yes = yes.replace(/^[^\n]*\n/, "");
    }
    write(isTrue ? yes : no, style, depth + 1);
    return stop.index + stop[0].length;
  }

  /** The address of a link, or nothing if it isn't one for a web page, a mail or a phone. */
  function addressOf(text) {
    const url = text
      .replace(/\\([a-zA-Z@]+)(\{\})?/g, (all, name) => (macros.get(name)?.count === 0 ? macros.get(name).body : name === "textasciitilde" || name === "sim" ? "~" : name === "textunderscore" ? "_" : all))
      .replace(/\\~\{\}/g, "~")
      .replace(/\\([%#&_~$])/g, "$1")
      .replace(/\s+/g, "");
    if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) return url;
    if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(url)) return `mailto:${url}`;
    return /^([a-z\d-]+\.)+[a-z]{2,}([/?#]|$)/i.test(url) ? `https://${url}` : "";
  }

  /** Writes a piece. A size or a style that is switched on holds until the end of its group. */
  function write(text, given, depth = 0) {
    let style = { ...given };
    if (depth > LIMITS.depth) {
      put(plainQuotes(text.replace(/\\[a-zA-Z@]+\*?|\\|[{}$]/g, " ")), style);
      return;
    }
    for (let at = 0; at < text.length; ) {
      if (++steps > LIMITS.steps) throw new Error("This LaTeX is too complicated for me.");
      const letter = text[at];
      if (letter === "{") {
        const end = endOf(text, at);
        if (end > 0) write(text.slice(at + 1, end - 1), style, depth + 1);
        at = end > 0 ? end : at + 1;
        continue;
      }
      if (letter === "$") {
        if (text[at + 1] === "$") {
          at += 2;
          continue;
        }
        const inner = split(text.slice(at + 1, at + 3_000), (all, i) => (all[i] === "$" ? 1 : 0));
        const isMath = inner.length > 1 && !/\n[ \t]*\n/.test(inner[0]);
        if (isMath) write(inner[0], { ...style, math: true }, depth + 1);
        else put("$", style);
        at += isMath ? inner[0].length + 2 : 1;
        continue;
      }
      if (letter === "&" || letter === "}") {
        if (letter === "&") put(" ", style);
        at++;
        continue;
      }
      if (style.math && (letter === "^" || letter === "_")) {
        const raised = argument(text, at + 1);
        if (/^\\circ$/.test(raised?.text.trim() ?? "")) put("°", style);
        else if (raised) write(raised.text, { ...style, up: letter === "^" ? 1 : -1 }, depth + 1);
        at = raised?.end ?? at + 1;
        continue;
      }
      if (letter !== "\\") {
        const next = (style.math ? /[\\{}$&^_]/ : /[\\{}$&]/).exec(text.slice(at));
        const words = text.slice(at, next ? at + next.index : undefined);
        // An empty line starts a new paragraph.
        words.split(/\n[ \t]*\n\s*/).forEach((paragraph, index) => {
          if (index > 0) {
            flush();
            if (parSkip && style.lists === 0) addLarger(parSkip, 0);
          }
          put(plainQuotes(paragraph), style);
        });
        at += words.length;
        continue;
      }

      const name = /^\\([a-zA-Z@]+\*?|[\s\S])/.exec(text.slice(at, at + 80))?.[1] ?? "";
      let plain = name.length > 1 ? name.replace(/\*$/, "") : name;
      let end = at + 1 + name.length;
      if (/^[a-zA-Z@]/.test(name) && !/^\s*\n\s*\n/.test(text.slice(end, end + 200))) end += /^[ \t]*\n?[ \t]*/.exec(text.slice(end))[0].length;
      const take = () => {
        const found = argument(text, end);
        end = found?.end ?? end;
        return found?.text ?? "";
      };
      const takeOption = () => {
        const found = option(text, end);
        end = found.end;
        return found.text;
      };
      /** Lengths can stand there without a group. */
      const takeLength = () => {
        const bare = text[skip(text, end)] === "{" ? null : LENGTH.exec(text.slice(end, end + 120));
        if (!bare) return take();
        end += bare[0].length;
        return bare[0].replace("=", "");
      };
      const inside = (more) => write(take(), { ...style, ...more }, depth + 1);

      if (fields.has(plain)) {
        takeOption();
        for (let i = 0; i < 3 && /^\s*\{/.test(text.slice(end, end + 40)); i++) take();
        at = end;
        continue;
      }
      const isBlock = plain === "begin";
      const macro = macros.get(isBlock ? `begin ${argument(text, end)?.text}` : plain);
      if (macro?.same) plain = macro.same.replace(/\*$/, "");
      else if (macro && !/^label(item|enum)/.test(plain)) {
        const kind = isBlock ? take() : "";
        const given_ = [];
        if (macro.first !== null) given_.push(takeOption() ?? macro.first);
        while (given_.length < macro.count) given_.push(take());
        const fill = (body) => body.replace(/(\\[a-zA-Z@]+)#/g, "$1 #").replace(/#(\d)/g, (_all, number) => given_[number - 1] ?? "");
        let filled = fill(macro.body);
        if (isBlock) {
          const end_ = findEnd(text, end, kind);
          filled = `{${filled} ${text.slice(end, end_.from)} ${fill(macro.close)}}`;
          end = end_.to;
        }
        grown += filled.length;
        // A command that uses itself would go on forever.
        if (++swaps > LIMITS.swaps || grown > LIMITS.grown) throw new Error("This LaTeX is too complicated for me.");
        // It holds on to what comes after it, just like in LaTeX.
        text = `${filled}${/[a-zA-Z]$/.test(filled) ? " " : ""}${text.slice(end)}`;
        at = 0;
        continue;
      }

      const isAccent = Object.hasOwn(ACCENTS, name) && (/^[^a-zA-Z]$/.test(name) || /^\s*[a-zA-Z{\\]/.test(text.slice(end, end + 20)));
      if (name === "\\") {
        if (text[end] === "*") end++;
        const more = option(text, end);
        const isSpace = more.text !== null && LENGTH.test(more.text);
        if (isSpace) end = more.end;
        flush();
        if (isSpace) add(lengthOf(more.text, scale[style.size][0]));
      } else if (plain === "begin") end = writeBlock(text, at, end, style, depth);
      else if (plain === "end") {
        take();
        flush();
      } else if (plain === "item") {
        const own = takeOption();
        flush();
        const holder = style.level;
        if (holder && holder.count++ > 0) {
          if (rows) add(ROW_SPACE[rows > 1 ? 1 : 0]);
          add(...holder.between);
          if (rows === 1) add(...holder.between);
        }
        rows = 0;
        const label = own === null ? null : textOf(own, macros);
        bullet = label !== null ? (label.length <= 2 && !holder?.isBold ? label : "") : holder?.isCounted ? numbered(holder) : (holder?.sign ?? "•");
        if (label !== null && !bullet && own.trim()) {
          write(own, { ...style, bold: style.bold || Boolean(holder?.isBold) }, depth + 1);
          html += " ";
        }
      } else if (/^(section|subsection|subsubsection|chapter|part)$/.test(plain)) {
        takeOption();
        const words = take();
        flush();
        const isMain = !plain.startsWith("sub");
        const own = isMain ? title.size : plain === "subsection" ? 5 : 4;
        const ex = 0.43 * scale[own < 0 ? 4 : own][0];
        const letters = own < 0 ? 4 : own;
        if (isMain && title.above !== null) add(title.above);
        else add(isMain ? 4 * ex : 3.25 * ex, 0.2 * ex);
        if (isMain) add(title.before);
        const made = capture(words, { ...PLAIN, bold: title.bold, small: title.small, caps: title.caps && isMain, color: title.color, size: letters }, depth + 1);
        const inner = made.raw === null ? made.lines.map((line) => line.html ?? "").join(" ") : sized(made.raw.trim(), letters);
        if (inner) push({ kind: "title", html: inner, gap, line: scale[letters][1], size: scale[letters][0], left: 0, align: isMain ? title.align : "", rule: title.rule && isMain });
        if (isMain) add(title.after);
        const below = isMain && title.below !== null ? title.below : 2.4 * ex;
        gap = [gap[0] + below, 0];
        last = [below, 0];
      } else if (/^(paragraph|subparagraph)$/.test(plain)) {
        flush();
        inside({ bold: true });
        html += " ";
      } else if (plain === "vspace" || plain === "vskip") {
        const space = lengthOf(takeLength(), scale[style.size][0]);
        if (html.trim()) after = clamp(after + space);
        else add(space);
      } else if (/^(small|med|big)skip$/.test(plain)) {
        flush();
        add({ smallskip: 3, medskip: 6, bigskip: 12 }[plain]);
      } else if (/^(hspace|hskip|kern)$/.test(plain)) {
        const wanted = takeLength();
        const space = lengthOf(wanted, scale[style.size][0], textWidth);
        if (/\\fill?(?![a-z])/.test(wanted)) html += "\u0001";
        else if (space > 0) html += `<span style="display:inline-block;width:${(space * PT).toFixed(1)}pt"></span>`;
      } else if (plain === "hfill" || plain === "hfil" || plain === "dotfill") html += "\u0001";
      else if (plain === "hrulefill" || plain === "hrule" || plain === "rule") {
        if (plain === "rule") takeOption();
        const width = plain === "rule" ? lengthOf(take(), normal, textWidth) : textWidth;
        const tall = plain === "rule" ? lengthOf(take(), normal) : 1;
        // A line across the page. Small ones are there to keep space.
        if (width > textWidth * 0.3 && tall > 0) {
          flush();
          push({ kind: "rule", gap, line: 4, size: 4, left });
        }
      } else if (plain === "href") {
        takeOption();
        const link = addressOf(take());
        inside({ link, color: (link && links) || style.color });
      } else if (plain === "url" || plain === "nolinkurl" || plain === "path") {
        const url = take();
        const shown = url.replace(/\\([%#&_~$])/g, "$1");
        const link = plain === "url" ? addressOf(url) : "";
        put(shown, { ...style, link, color: (link && links) || style.color });
      } else if (plain === "verb" || plain === "lstinline") {
        const stop = text.indexOf(text[at + 1 + name.length], at + 2 + name.length);
        put(text.slice(at + 2 + name.length, stop < 0 ? undefined : stop), { ...style, mono: true });
        end = stop < 0 ? text.length : stop + 1;
      } else if (plain === "textbf" || plain === "mathbf" || plain === "boldsymbol") inside({ bold: true });
      else if (plain === "textit" || plain === "textsl") inside({ italic: true });
      else if (plain === "emph") inside({ italic: !style.italic });
      else if (/^(underline|uline|uuline)$/.test(plain)) inside({ under: true });
      else if (/^(sout|st)$/.test(plain)) inside({ strike: true });
      else if (plain === "texttt") inside({ mono: true });
      else if (plain === "textsc") inside({ small: true });
      else if (plain === "textsuperscript") inside({ up: 1 });
      else if (plain === "textsubscript") inside({ up: -1 });
      else if (/^(MakeUppercase|uppercase|MakeTextUppercase)$/.test(plain)) inside({ caps: true });
      else if (/^[dt]?frac$/.test(plain)) {
        inside({});
        put("/", style);
        inside({});
      } else if (WRAPPERS.test(plain)) {
        if (/^(parbox|makebox|framebox)$/.test(plain)) for (let i = 0; i < 3; i++) takeOption();
        if (/^(parbox|scalebox|rotatebox)$/.test(plain)) take();
        if (plain === "resizebox") take(), take();
        if (plain === "scalebox") takeOption();
        if (plain === "footnote" || plain === "thanks") html += " ";
        const inner = take();
        if (plain === "centerline") {
          flush();
          write(inner, { ...style, align: "center" }, depth + 1);
          flush();
        } else write(inner, style, depth + 1);
      } else if (plain === "bfseries" || plain === "bf" || plain === "boldmath") style.bold = true;
      else if (plain === "itshape" || plain === "it" || plain === "em" || plain === "slshape") style.italic = true;
      else if (plain === "scshape" || plain === "sc") style.small = true;
      else if (plain === "ttfamily" || plain === "tt") style.mono = true;
      else if (plain === "centering" || plain === "raggedleft" || plain === "raggedright") style.align = { centering: "center", raggedleft: "right" }[plain] ?? "";
      else if (/^(normalfont|rmfamily|upshape|mdseries)$/.test(plain)) style = { ...style, bold: false, italic: false, small: false, mono: false };
      else if (SIZES.includes(plain)) style.size = SIZES.indexOf(plain);
      else if (plain === "fontsize") {
        const wanted = Number.parseFloat(take()) || normal;
        take();
        style.size = scale.reduce((best, [letters], index) => (Math.abs(letters - wanted) < Math.abs(scale[best][0] - wanted) ? index : best), 4);
      } else if (plain === "raisebox") {
        take();
        takeOption();
        takeOption();
        if (text[skip(text, end)] === "{") inside({});
      } else if (plain === "multicolumn" || plain === "multirow") {
        take();
        take();
        inside({});
      } else if (plain === "color") {
        const model = takeOption();
        style.color = colorOf(take(), model);
      } else if (plain === "textcolor") {
        const model = takeOption();
        inside({ color: colorOf(take(), model) });
      } else if (plain === "colorbox" || plain === "fcolorbox") {
        takeOption();
        take();
        if (plain === "fcolorbox") take();
        inside({ color: "" });
      } else if (plain === "ifthenelse") {
        const asked = take();
        const [yes, no] = [take(), take()];
        const same = /^\s*\\equal\s*\{([\s\S]*)\}\s*\{([\s\S]*)\}\s*$/.exec(asked);
        write(!same || same[1].trim() === same[2].trim() ? yes : no, style, depth + 1);
      } else if (/^(ifstrempty|ifblank|ifempty|notblank)$/.test(plain)) {
        const isEmpty = !take().trim();
        const [yes, no] = [take(), take()];
        write(isEmpty === (plain !== "notblank") ? yes : no, style, depth + 1);
      } else if (/^if[a-zA-Z@]*$/.test(plain)) end = writeChoice(plain, text, end, style, depth);
      else if (plain === "else" || plain === "fi" || plain === "protect") {
        // Left over from a choice that was made.
      } else if (/^\\(?:newcommand|renewcommand|providecommand|DeclareRobust|New|Renew|Provide|Declare\w*Document|newenvironment|renewenvironment|[gex]?def|let)/.test(text.slice(at, at + 40)) && definitionAt(text, at)) end = definitionAt(text, at).end;
      else if (HEADER.test(`\\${plain}`) || (plain === "maketitle" && header)) {
        flush();
        write(header, style, depth + 1);
      } else if (Object.hasOwn(SETTINGS, plain)) {
        end = at + 1 + name.length;
        // "\write18{…}" and "\input file"
        end += /^\s*\d*(?=\s*\{)/.exec(text.slice(end, end + 40))?.[0].length ?? 0;
        if (/^(input|include)$/.test(plain) && text[skip(text, end)] !== "{") end += /^[ \t]*\S*/.exec(text.slice(end, end + 300))[0].length;
        else {
          takeOption();
          for (let i = 0; i < SETTINGS[plain]; i++) if (i === 0 || text[skip(text, end)] === "{" || /length$/.test(plain)) take();
        }
      } else if (/^fa[A-Z]/.test(plain)) {
        const variant = takeOption();
        const wanted = plain === "faIcon" ? take() || (variant ?? "") : plain.slice(2);
        const icon = ICONS[ICON_NAMES.find(([test]) => test.test(wanted))?.[1]];
        if (icon) {
          align = style.align;
          const [, , width, height] = icon[0].split(" ").map(Number);
          html += `<svg viewBox="${icon[0]}" style="height:.95em;width:${((0.95 * width) / height).toFixed(2)}em${style.color ? `;color:${style.color}` : ""}"><path d="${icon[1]}"/></svg>`;
        }
      } else if (isAccent) {
        const base_ = take().replace(/\\([ij])(?![a-zA-Z])\s*(\{\})?/, "$1");
        const words = base_ ? `${base_[0]}${ACCENTS[name]}${base_.slice(1)}`.normalize("NFC") : /[~^]/.test(name) ? name : "";
        if (/[\\{}]/.test(base_)) write(base_, style, depth + 1);
        else put(words, style);
      } else if (Object.hasOwn(SYMBOLS, name)) put(SYMBOLS[name], style);
      else if (/^(par|newline|linebreak|pagebreak|newpage|clearpage|break|switchcolumn)$/.test(plain)) {
        takeOption();
        flush();
      } else if (plain === "csname") end = (text.indexOf("\\endcsname", end) + 10 || text.length + 10) - (text.indexOf("\\endcsname", end) < 0 ? 10 : 0);
      else if (plain === "today") put("", style);
      else if (/^[a-zA-Z@]/.test(name)) {
        // Anything else is left out. The text in its groups still shows.
        const value = /^\s*=\s*/.test(text.slice(end, end + 20)) || /(skip|sep|indent|width|height|margin|penalty|offset)$/.test(plain) ? (LENGTH.exec(text.slice(end, end + 120)) ?? /^\s*=\s*-?\d+/.exec(text.slice(end, end + 40))) : null;
        end = value ? end + value[0].length : writeGroups(text, end, style, depth);
      }
      at = end;
    }
  }

  write(body, PLAIN);
  flush();
  return { lines, page, family: familyOf(preamble, look) };
}
const PLAIN = { size: 4, bold: false, italic: false, under: false, strike: false, mono: false, small: false, caps: false, math: false, up: 0, color: "", link: "", lists: 0, level: null, align: "" };

/** Skips over a command that is made in the middle of the text. It is known already. */
function definitionAt(text, at) {
  DEFINITION.lastIndex = at;
  const found = DEFINITION.exec(text);
  DEFINITION.lastIndex = 0;
  return found?.index === at ? readDefinition(text, at, found[0]) : null;
}

/** The letters that this résumé asks for, as fonts that a computer has. */
function familyOf(preamble, look) {
  const sans = '"Source Sans 3","Source Sans Pro",Lato,Roboto,"Segoe UI","Helvetica Neue",Arial,sans-serif';
  if (/\{[^{}]*\b(times|mathptmx|newtxtext|txfonts|tgtermes)\b[^{}]*\}/.test(preamble)) return '"Times New Roman","Liberation Serif",Times,serif';
  if (/\{[^{}]*\b(mathpazo|palatino|newpxtext|tgpagella)\b[^{}]*\}/.test(preamble)) return '"Palatino Linotype",Palatino,"Book Antiqua",serif';
  if (/\{[^{}]*\b(charter|XCharter)\b[^{}]*\}/.test(preamble)) return 'Charter,"Bitstream Charter",Georgia,serif';
  if (look?.sans || /\\familydefault\}?\s*\{\\sfdefault\}|\\usepackage\s*(\[[^\]]*\])?\s*\{(helvet|opensans|lato|roboto|FiraSans|sourcesanspro|carlito|raleway|arimo|cabin|noto-sans)\}/.test(preamble)) return sans;
  const name = /\\setmainfont\s*(?:\[[^\]]*\])?\s*\{([\w -]{2,40})\}/.exec(preamble)?.[1];
  return name ? `"${name}",${/sans|arial|helvet|calibri|carlito|lato|roboto|inter|open/i.test(name) ? sans : '"CM",serif'}` : '"CM",serif';
}

function findEnd(text, at, kind) {
  const mark = new RegExp(`\\\\(begin|end)\\s*\\{${kind.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\}`, "g");
  mark.lastIndex = at;
  for (let depth = 1, found = mark.exec(text); found; found = mark.exec(text)) {
    depth += found[1] === "begin" ? 1 : -1;
    if (depth === 0) return { from: found.index, to: found.index + found[0].length };
  }
  // It was never closed.
  return { from: text.length, to: text.length };
}

const decodeHtml = (html) => html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\u0001/g, "  ").replace(/[\u2003\u2002\u2009\u00a0]/g, " ").replace(/ {3,}/g, "  ").trim();

/** The lines as plain words. What stands next to each other in a table stays on one line. */
function wordsOf(lines) {
  return lines.flatMap((line) => {
    if (line.kind === "title") return [`\n${decodeHtml(line.html)}`];
    if (line.kind === "row") return [line.cells.map(decodeHtml).filter(Boolean).join("  ")];
    if (line.kind === "table") return line.rows.flatMap(({ cells }) => {
      const words = cells.map((cell) => wordsOf(cell.lines));
      return words.every((cell) => cell.length <= 1) ? [words.flat().filter(Boolean).join("  ")] : words.flat();
    });
    if (line.kind === "columns") {
      const words = line.columns.map((column) => wordsOf(column.lines));
      return words.every((column) => column.length <= 1) ? [words.flat().filter(Boolean).join("  ")] : words.flat();
    }
    return line.kind === "rule" ? [] : [`${line.bullet ? "- " : ""}${decodeHtml(line.html)}`];
  });
}

/** The words of a piece of LaTeX, on one line. */
function textOf(latex, macros = new Map()) {
  const body = tidy(latex);
  // Most pieces are plain words.
  const isPlain = !/[\\{}$&~`'%]|--/.test(body);
  return (isPlain ? body : wordsOf(compose(macros.spell?.(body) ?? body, { macros }).lines).map((line) => line.replace(/^\n?(- )?/, "")).join(" ")).replace(/\s+/g, " ").trim();
}

/** All words of the résumé, line by line. */
const toText = (source) => wordsOf(layOut(source).lines).join("\n").trim();

const FACES = [["500", "normal"], ["500", "italic"], ["700", "normal"], ["700", "italic"]];
/** Letters such as "ő" and "ł" are in files of their own. */
const MORE_LETTERS = /[\u0100-\u0130\u0132-\u0151\u0154-\u024f\u1e00-\u1eff]/;
const faces = new Map();
function fontFaces(kind) {
  if (!faces.has(kind)) {
    const css = FACES.filter(([weight, style]) => kind === "latin" || weight === "500" || style === "normal").map(([weight, style]) => {
      const data = fs.readFileSync(path.join(__dirname, "fonts", `cmu-serif-${kind}-${weight}-${style}.woff2`)).toString("base64");
      return `@font-face{font-family:"CM";font-weight:${weight === "500" ? 400 : 700};font-style:${style};ascent-override:75%;descent-override:25%;line-gap-override:0%;src:url(data:font/woff2;base64,${data})${kind === "latin" ? "" : ";unicode-range:U+100-130,U+132-151,U+154-24F,U+1E00-1EFF"}}`;
    });
    faces.set(kind, css.join(""));
  }
  return faces.get(kind);
}

const pt = (value) => `${(value * PT).toFixed(2)}pt`;

/**
 * The least room above a line. Résumés are often squeezed with "\\vspace{-8pt}" until a heading
 * stands on the words above it, so a heading always keeps a little air here.
 */
function leastGap(line, before) {
  if (!before || before.rule || before.kind === "rule" || line.kind === "rule") return null;
  const isText = (one) => one.kind === "text";
  if (line.kind === "title") return 2.5;
  if (line.kind === "row" && (isText(before) || line.size > before.size)) return 1.5;
  if (line.kind === "text" || line.kind === "row") return 1.1 * line.size - line.line;
  return null;
}

/** Lines as HTML. Only text that went through escapeHtml, and numbers of our own, come in here. */
function renderLines(lines, isTop = false) {
  return lines
    .map((line, index) => {
      // LaTeX counts from the foot of one line to the foot of the next, a browser from box to box.
      const before = lines[index - 1];
      const fix = before ? (line.line - before.line) / 2 + (before.size - line.size) / 4 : isTop ? 0.85 * (line.tall ?? line.size) - line.line / 2 - line.size / 4 - line.gap[0] + HEAD : 0;
      const room = `(${pt(line.gap[0])} - ${pt(line.gap[1])} * var(--tight)) * var(--squeeze)`;
      const least = leastGap(line, before);
      const space = before || isTop ? `margin-top:calc(${pt(fix)} + ${least === null ? room : `max(${pt(least)}, ${room})`});` : "";
      const style = `${space}line-height:${pt(line.line)};font-size:${pt(line.size)};padding-left:${pt(line.left)}${line.align && line.kind !== "table" ? `;text-align:${line.align}` : ""}`;
      const spread = (html) => (html.includes("\u0001") ? `<span class="spread">${html.split("\u0001").map((part) => `<span>${part.trim()}</span>`).join("")}</span>` : html);
      if (line.kind === "rule") return `<hr style="${style}">`;
      if (line.kind === "row") return `<div class="row" style="${style}">${line.cells.map((cell) => `<span${decodeHtml(cell).length > 45 ? ' class="long"' : ""}>${spread(cell)}</span>`).join("")}</div>`;
      if (line.kind === "title") return `<h2 class="${line.rule ? "rule" : ""}" style="${style}">${spread(line.html)}</h2>`;
      if (line.kind === "columns") {
        if (line.count) return `<div style="${style};column-count:${line.count};column-gap:10pt">${renderLines(line.columns[0].lines)}</div>`;
        return `<div class="columns" style="${style}">${line.columns.map((column) => `<div style="width:${(column.width * 100).toFixed(1)}%">${renderLines(column.lines)}</div>`).join("")}</div>`;
      }
      if (line.kind === "table") {
        const cell = ({ span, align, lines: inner }, at, row) => {
          const width = span === 1 ? line.columns[at]?.width : 0;
          return `<td${span > 1 ? ` colspan="${span}"` : ""} style="${align ? `text-align:${align};` : ""}${width ? `width:${pt(width)};` : ""}${row.space ? `padding-top:${pt(Math.max(0, row.space))}` : ""}">${renderLines(inner)}</td>`;
        };
        return `<div style="${style}"><table class="${line.isWide ? "wide" : ""}" style="${line.align === "center" ? "margin:0 auto" : line.align === "right" ? "margin-left:auto" : ""}">${line.rows.map((row) => `<tr${row.isRuled ? ' class="ruled"' : ""}>${row.cells.map((one, at) => cell(one, at, row)).join("")}</tr>`).join("")}</table></div>`;
      }
      const sign = line.bullet ? `<b class="${line.bullet.length > 1 ? "dot number" : "dot"}">${escapeHtml(line.bullet)}</b>` : "";
      return `<p style="${style}">${sign}${spread(line.html)}</p>`;
    })
    .join("\n");
}

/** A page that prints like the PDF from Overleaf. */
function toHtml(source, title = "Resume") {
  const { lines, page, family } = layOut(source);
  if (lines.length === 0) throw new Error("I found no text in this LaTeX.");
  const inner = renderLines(lines, true);
  const isOurs = family.includes('"CM"');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><title>${escapeHtml(title)}</title><style>
${isOurs ? fontFaces("latin") : ""}${isOurs && MORE_LETTERS.test(inner) ? fontFaces("extra") : ""}
@page{size:${pt(page.width)} ${pt(page.height)};margin:${pt(page.top - HEAD)} ${pt(page.right)} ${pt(page.bottom)} ${pt(page.left)}}
:root{--tight:0;--squeeze:1;--letters:1}
@media screen{html{overflow:hidden;background:#fff}body{margin:${pt(page.top - HEAD)} ${pt(page.right)} 0 ${pt(page.left)}}}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:${family};color:#000;width:${pt(page.width - page.left - page.right)};font-kerning:normal;font-variant-ligatures:common-ligatures;text-rendering:geometricPrecision;overflow-wrap:break-word}
main{display:flex;flex-direction:column;zoom:var(--letters)}
p,h2,.row{position:relative;break-inside:avoid}
p{margin-right:-2pt}
td p,.columns p{margin-right:0}
h2{font-weight:400;break-after:avoid}
h2.rule{border-bottom:.4pt solid #000}
hr{border:0;border-top:.4pt solid #000}
.row{display:flex;justify-content:space-between;gap:8pt}
.row>span{min-width:0}
.row>span:last-child:not(:first-child):not(.long){text-align:right;white-space:nowrap;flex-shrink:0}
.row>.long:last-child:not(:first-child){text-align:right}
.spread{display:flex;justify-content:space-between;gap:1em}
.spread>span{min-width:0}
.columns{display:flex;flex-wrap:wrap;justify-content:space-between}
.columns>div{min-width:0}
table{border-collapse:collapse;max-width:100%}
.wide{width:100%}
td{padding:0 6pt;vertical-align:baseline}
td:first-child{padding-left:0}
td:last-child{padding-right:0}
.ruled>td{border-top:.4pt solid #000}
.dot{position:absolute;margin-left:-1.15em;font-weight:400;font-size:.8em}
.number{margin-left:-.4em;font-size:1em;transform:translateX(-100%)}
a{color:inherit;text-decoration:none}
svg{vertical-align:-.12em;fill:currentColor}
</style></head><body><main data-room="${((page.height - page.top - page.bottom + HEAD) * PT * (96 / 72)).toFixed(1)}" data-sheet="${[page.width, page.height].map((side) => Math.round(side * PT * (96 / 72))).join("x")}">
${inner}
</main></body></html>`;
}

const ITEM = /item$/i;
const SKILLS = /skill|technolog|tools|competenc/i;
/** The lines that may be changed, with where they are in the code. */
function readParts(source) {
  const { preamble, body, from } = parts(source);
  const macros = macrosOf(preamble, tidy(body));
  const bullets = [];
  const skills = [];
  /** Jobs, schools and projects: a heading with its lines. */
  const entries = [];
  let section = "";
  let entry = "";
  let list = 0;
  const single = (text) => ({ latex: text, text: textOf(text, macros) });
  const addBullet = (start, text, all) => bullets.push({ id: `b${bullets.length + 1}`, section, entry, home: entry ? entries.length - 1 : -1, list, from: from + start, to: from + start + text.length, ...(all && { all }), ...single(text) });
  const addSkills = (label, start, text) => {
    const lead = /^[\s:]*/.exec(text)[0].length;
    const words = text.slice(lead).trimEnd();
    if (words.includes(",")) skills.push({ id: `s${skills.length + 1}`, label: textOf(label, macros).replace(/:$/, ""), from: from + start + lead, to: from + start + lead + words.length, latex: words, text: textOf(words, macros) });
  };
  /** Reads the groups of a command. Lines that stand in the last ones are read on their own. */
  const addEntry = (name, macro, end) => {
    const groups = [];
    let next = macro.first === null ? end : option(body, end).end;
    const count = macro.count - (macro.first === null ? 0 : 1);
    while (groups.length < count) {
      const words = argument(body, next);
      if (!words) break;
      groups.push(words);
      next = words.end;
    }
    const isSkill = SKILLS.test(section) && count === 2 && groups.length === 2 && groups[1].text.includes(",");
    if (isSkill) addSkills(groups[0].text, groups[1].from, groups[1].text);
    else if (!macro.isOurs || Object.hasOwn(TITLE_AT, name)) {
      const inner = groups.find(({ text }) => /\\(item|begin)(?![a-zA-Z])/.test(text));
      const found = groups.filter((group) => group !== inner).map((group) => ({ from: from + group.from, to: from + group.to, ...single(group.text) }));
      const [main] = found.splice(TITLE_AT[name] ?? 0, 1);
      entry = main?.text ?? "";
      entries.push({ name, section, args: main ? [main, ...found] : [] });
      list++;
      if (inner) return inner.from;
    } else if (groups.length > 0) return groups[0].from;
    return next;
  };
  for (let at = 0; at < body.length; at++) {
    if (body[at] === "%") {
      const next = body.indexOf("\n", at);
      at = next < 0 ? body.length : next;
      continue;
    }
    if (body[at] !== "\\") continue;
    const [all, name] = /^\\([a-zA-Z@]+)\*?/.exec(body.slice(at, at + 80)) ?? [];
    if (!name) {
      at++;
      continue;
    }
    const end = at + all.length;
    const macro = macros.get(name);
    if (name === "href" || name === "url") {
      at = (argument(body, end)?.end ?? end) - 1;
    } else if (definitionAt(body, at)) {
      at = definitionAt(body, at).end - 1;
    } else if (name === "section" || name === "cvsection") {
      const words = argument(body, option(body, end).end);
      section = words ? textOf(words.text, macros) : "";
      entry = "";
      list++;
      at = (words?.end ?? end) - 1;
    } else if (macro && macro.count - (macro.first === null ? 0 : 1) === 1 && ITEM.test(name)) {
      const words = argument(body, macro.first === null ? end : option(body, end).end);
      if (!words) continue;
      // The whole line of code, so that it can be taken out.
      const start = /[ \t]*$/.exec(body.slice(Math.max(0, at - 200), at))[0].length;
      const stop = /^[ \t\r]*\n?/.exec(body.slice(words.end))[0].length;
      addBullet(words.from, words.text, { from: from + at - start, to: from + words.end + stop });
      at = words.end - 1;
    } else if (macro && !macro.same && (macro.count >= 2 || name === "runsubsection")) at = addEntry(name, macro, end) - 1;
    else if (macro && /\\(begin|end)\s*\{/.test(macro.body)) list++;
    else if (name === "begin" || name === "end") {
      const kind = argument(body, end);
      const own = name === "begin" && macros.get(`begin ${kind?.text}`);
      list++;
      if (kind?.text === "comment" && name === "begin") at = findEnd(body, kind.end, "comment").to - 1;
      else if (kind?.text === "rSection" && name === "begin") {
        const words = argument(body, kind.end);
        section = words ? textOf(words.text, macros) : "";
        entry = "";
        at = (words?.end ?? kind.end) - 1;
      } else at = (own && own.count >= 2 ? addEntry(kind.text, own, kind.end) : (kind?.end ?? end)) - 1;
    } else if (name === "item" && !/skill|technolog/i.test(section)) {
      // A plain item runs to the next one.
      const begin = option(body, end).end;
      const rest = body.slice(begin);
      const stop = /\\item(?![a-zA-Z])|\\end\s*\{|\\begin\s*\{|\n[ \t\r]*\n/.exec(rest);
      let words = rest.slice(0, stop?.index ?? rest.length);
      let start = begin;
      // "\item {Words}"
      const group = /^\s*\{/.test(words) ? argument(words, 0) : null;
      if (group && !words.slice(group.end).trim()) {
        start += group.from;
        words = group.text;
      }
      const text = words.trim();
      if (text.length > 20 && !/\\\\|(?<!\\)&|(?<!\\)%/.test(text) && endOf(`{${words}}`, 0) === words.length + 2) {
        start += words.indexOf(text);
        addBullet(start, text);
        at = start + text.length - 1;
      }
    } else if (name === "textbf" && SKILLS.test(section)) {
      const label = argument(body, end);
      if (!label) continue;
      // "\textbf{Languages}{: Python, Java}" and "\textbf{Languages:} Python, Java"
      const next = skip(body, label.end);
      const group = body[next] === "{" ? argument(body, next) : null;
      const stop = /\\\\|\n\s*\n|\\end\s*\{|\\item(?![a-zA-Z])|\\textbf|\}/.exec(body.slice(label.end));
      const words = group ?? { from: label.end, text: body.slice(label.end, label.end + (stop?.index ?? 0)), end: label.end + (stop?.index ?? 0) };
      addSkills(label.text, words.from, words.text);
      at = Math.max(at, words.end - 1);
    }
  }
  // Lines of the same list can trade places.
  return { bullets, skills, entries: entries.map((item, index) => ({ ...item, bullets: bullets.filter(({ home }) => home === index) })) };
}

/** Puts plain words into LaTeX. */
const toLatex = (text) =>
  text
    .replace(/\\/g, "\\textbackslash ")
    .replace(/[&%$#_{}]/g, "\\$&")
    .replace(/~/g, "\\textasciitilde ")
    .replace(/\^/g, "\\textasciicircum ")
    .replace(/—/g, "---")
    .replace(/–/g, "--")
    .replace(/[“”]/g, (quote) => (quote === "“" ? "``" : "''"))
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "\\ldots ")
    .replace(/\s+/g, " ")
    .trim();

/** Changes pieces of the code. Everything around them stays as it was, letter by letter. */
function change(source, edits) {
  return [...edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, latex }) => text.slice(0, from) + latex + text.slice(to), source);
}

/** Splits "Python, AWS (S3, SES), Java" and leaves what is in brackets alone. */
const splitList = (text) => split(text, (all, i) => {
  if (all[i] !== ",") return 0;
  const before = all.slice(0, i);
  return (before.match(/\(/g) ?? []).length > (before.match(/\)/g) ?? []).length ? 0 : 1;
}).map((item) => item.trim()).filter(Boolean);

const isLatex = (text) => /\\documentclass|\\begin\s*\{document\}/.test(text);

module.exports = { change, isLatex, layOut, readParts, splitList, textOf, toHtml, toLatex, toText };
