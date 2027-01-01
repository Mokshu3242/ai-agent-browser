// Gets the words out of a résumé the user picks: PDF, Word or plain text.
// It only reads. Nothing in the file is ever run or opened.

const zlib = require("zlib");

const MOST_BYTES = 10_000_000;
const UNREADABLE = "I couldn't read the words in this file. Open it, copy all the text, and paste it here.";
const OPTIONS = { maxOutputLength: 50_000_000 };

/** One file out of a zip, which is what a Word document is. */
function unzip(data, wanted) {
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error(UNREADABLE);
  let at = data.readUInt32LE(end + 16);
  for (let left = data.readUInt16LE(end + 10); left > 0; left--) {
    if (data.readUInt32LE(at) !== 0x02014b50) break;
    const nameLength = data.readUInt16LE(at + 28);
    const name = data.toString("utf8", at + 46, at + 46 + nameLength);
    if (name === wanted) {
      const start = data.readUInt32LE(at + 42);
      const from = start + 30 + data.readUInt16LE(start + 26) + data.readUInt16LE(start + 28);
      const bytes = data.subarray(from, from + data.readUInt32LE(at + 20));
      return data.readUInt16LE(at + 10) === 0 ? bytes : zlib.inflateRawSync(bytes, OPTIONS);
    }
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  throw new Error(UNREADABLE);
}

const fromXml = (text) => text.replace(/&#x([\da-f]+);/gi, (_all, code) => String.fromCodePoint(parseInt(code, 16))).replace(/&#(\d+);/g, (_all, code) => String.fromCodePoint(Number(code))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const readWord = (data) =>
  fromXml(
    unzip(data, "word/document.xml")
      .toString("utf8")
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br[^>]*>|<\/w:p>/g, "\n")
      .replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, "")
      .replace(/<[^>]+>/g, ""),
  );

/** The objects of a PDF by number, also those packed together in newer files. */
function readObjects(data) {
  const raw = data.toString("latin1");
  const objects = new Map();
  const start = /(\d+)\s+\d+\s+obj\b/g;
  for (let found = start.exec(raw); found; found = start.exec(raw)) {
    const from = found.index + found[0].length;
    const stop = raw.indexOf("endobj", from);
    const body = raw.slice(from, stop < 0 ? undefined : stop);
    const stream = /\bstream\r?\n/.exec(body);
    const object = { dict: stream ? body.slice(0, stream.index) : body, bytes: null };
    if (stream) {
      const begin = from + stream.index + stream[0].length;
      const length = Number(/\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(object.dict)?.[1]);
      const close = length && /^\s*endstream/.test(raw.slice(begin + length, begin + length + 20)) ? begin + length : raw.indexOf("endstream", begin);
      object.bytes = data.subarray(begin, close);
      start.lastIndex = close;
    }
    objects.set(Number(found[1]), object);
  }
  for (const object of [...objects.values()]) {
    if (!/\/Type\s*\/ObjStm\b/.test(object.dict)) continue;
    const inner = streamOf(object).toString("latin1");
    const first = Number(/\/First\s+(\d+)/.exec(object.dict)?.[1]);
    const numbers = inner.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      if (!objects.has(numbers[i])) objects.set(numbers[i], { dict: inner.slice(first + numbers[i + 1], numbers[i + 3] === undefined ? undefined : first + numbers[i + 3]), bytes: null });
    }
  }
  return objects;
}

function streamOf({ dict, bytes }) {
  if (!bytes) return Buffer.alloc(0);
  if (!/\/FlateDecode\b/.test(dict)) return /\/Filter\b/.test(dict) ? Buffer.alloc(0) : bytes;
  try {
    return zlib.inflateSync(bytes, { ...OPTIONS, finishFlush: zlib.constants.Z_SYNC_FLUSH });
  } catch {
    return Buffer.alloc(0);
  }
}

const fromHex = (hex) => {
  let text = "";
  for (let i = 0; i + 3 < hex.length; i += 4) text += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  return text;
};

/** What the codes of a font stand for. */
function readFont(font, objects) {
  const isWide = /\/Type0\b/.test(font.dict);
  const map = new Map();
  const table = objects.get(Number(/\/ToUnicode\s+(\d+)/.exec(font.dict)?.[1]));
  if (!table) return { isWide, map, isKnown: !isWide };
  const words = streamOf(table).toString("latin1");
  for (const [, block] of words.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, code, text] of block.matchAll(/<([\da-f]+)>\s*<([\da-f\s]+)>/gi)) map.set(parseInt(code, 16), fromHex(text.replace(/\s/g, "")));
  }
  for (const [, block] of words.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, low, high, one, many] of block.matchAll(/<([\da-f]+)>\s*<([\da-f]+)>\s*(?:<([\da-f]+)>|\[([^\]]*)\])/gi)) {
      const from = parseInt(low, 16);
      const to = Math.min(parseInt(high, 16), from + 65_535);
      const list = many ? [...many.matchAll(/<([\da-f]+)>/gi)].map((item) => fromHex(item[1])) : null;
      for (let code = from; code <= to; code++) {
        if (list) map.set(code, list[code - from] ?? "");
        else {
          const text = fromHex(one);
          map.set(code, text.slice(0, -1) + String.fromCharCode(text.charCodeAt(text.length - 1) + code - from));
        }
      }
    }
  }
  return { isWide, map, isKnown: true };
}

const ESCAPES = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
const WINDOWS = { 0x91: "'", 0x92: "'", 0x93: '"', 0x94: '"', 0x95: "•", 0x96: "-", 0x97: "-", 0x85: "..." };
function decode(token, font) {
  let bytes;
  if (token[0] === "<") {
    const hex = token.replace(/[<>\s]/g, "");
    bytes = Buffer.from(hex.length % 2 ? `${hex}0` : hex, "hex").toString("latin1");
  } else {
    bytes = token.slice(1, -1).replace(/\\(\r\n|[\s\S])([0-7]{0,2})/g, (_all, letter, more) => {
      if (/[0-7]/.test(letter)) return String.fromCharCode(parseInt(letter + more, 8) & 255);
      return (/[\r\n]/.test(letter) ? "" : (ESCAPES[letter] ?? letter)) + more;
    });
  }
  if (!font?.isKnown) return "";
  let text = "";
  const step = font.isWide ? 2 : 1;
  for (let i = 0; i < bytes.length; i += step) {
    const code = step === 2 ? (bytes.charCodeAt(i) << 8) | (bytes.charCodeAt(i + 1) || 0) : bytes.charCodeAt(i);
    text += font.map.get(code) ?? (step === 1 ? (WINDOWS[code] ?? String.fromCharCode(code)) : "");
  }
  return text;
}

/** The words of one page, line by line, from where each piece is drawn. */
function readPage(content, fonts) {
  const token = /\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\)|<[\da-fA-F\s]*>|\[|\]|\/[^\s/<>[\]()]+|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z'"*]+[\d]?/g;
  const pieces = [];
  let stack = [];
  let font = null;
  let size = 1;
  let scale = [1, 1];
  let [x, y, lineX, lineY, leading] = [0, 0, 0, 0, 0];
  const numbers = () => stack.filter((item) => typeof item === "number");
  let cm = [1, 0, 0, 1, 0, 0];
  const saved = [];
  function draw(items) {
    let text = "";
    for (const item of items) {
      if (typeof item === "number") {
        if (item < -180) text += " ";
      } else if (/^[(<]/.test(item)) text += decode(item, font);
    }
    const height = Math.abs(size * scale[1] * cm[3]) || 1;
    if (text) pieces.push({ text, x: cm[0] * x + cm[2] * y + cm[4], y: cm[1] * x + cm[3] * y + cm[5], size: height });
    // Good enough to see where the next word starts.
    x += text.length * Math.abs(size * scale[0]) * 0.5;
  }
  const newLine = (dx, dy) => {
    lineX += dx * scale[0];
    lineY += dy * scale[1];
    [x, y] = [lineX, lineY];
  };
  for (const [item] of content.matchAll(token)) {
    if (/^[-+.\d]/.test(item)) stack.push(Number(item));
    else if (/^[(<[\]/]/.test(item)) stack.push(item);
    else {
      const n = numbers();
      if (item === "q") saved.push(cm);
      else if (item === "Q") cm = saved.pop() ?? cm;
      else if (item === "cm" && n.length >= 6) {
        const [a, b, c, d, e, f] = n.slice(-6);
        const [A, B, C, D, E, F] = cm;
        cm = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
      } else if (item === "BT") {
        [x, y, lineX, lineY] = [0, 0, 0, 0];
        scale = [1, 1];
      } else if (item === "Tf") {
        font = fonts.get(stack.findLast((part) => typeof part === "string" && part[0] === "/")?.slice(1)) ?? null;
        size = n.at(-1) ?? 1;
      } else if (item === "TL") leading = n.at(-1) ?? 0;
      else if (item === "Td") newLine(n.at(-2) ?? 0, n.at(-1) ?? 0);
      else if (item === "TD") {
        leading = -(n.at(-1) ?? 0);
        newLine(n.at(-2) ?? 0, n.at(-1) ?? 0);
      } else if (item === "T*") newLine(0, -leading);
      else if (item === "Tm" && n.length >= 6) {
        const [a, , , d, e, f] = n.slice(-6);
        scale = [a || 1, d || 1];
        [lineX, lineY] = [e, f];
        [x, y] = [e, f];
      } else if (item === "Tj" || item === "TJ") draw(stack);
      else if (item === "'" || item === '"') {
        newLine(0, -leading);
        draw(stack.filter((part) => typeof part === "string"));
      }
      stack = [];
    }
  }
  return pieces;
}

/** Puts pieces on the same height together, from the top down. */
function toLines(pieces, down) {
  const lines = [];
  for (const piece of pieces) {
    const line = lines.find((item) => Math.abs(item.y - piece.y) < 0.4 * piece.size);
    if (line) line.pieces.push(piece);
    else lines.push({ y: piece.y, pieces: [piece] });
  }
  return lines
    .sort((a, b) => (down ? a.y - b.y : b.y - a.y))
    .map(({ pieces: all }) => {
      let text = "";
      let end = null;
      for (const piece of all.sort((a, b) => a.x - b.x)) {
        const gap = end === null ? 0 : piece.x - end;
        if (end !== null && gap > 0.12 * piece.size && !/\s$/.test(text) && !/^\s/.test(piece.text)) text += " ";
        text += piece.text;
        end = piece.x + piece.text.length * piece.size * 0.45;
      }
      return text.replace(/\s+/g, " ").trim();
    })
    .join("\n");
}

function readPdf(data) {
  const objects = readObjects(data);
  if (/\/Encrypt\s+\d+/.test(data.toString("latin1", Math.max(0, data.length - 4_000)))) throw new Error("This PDF is locked. Open it, copy all the text, and paste it here.");
  const known = new Map();
  const fontOf = (number) => {
    if (!known.has(number)) known.set(number, objects.has(number) ? readFont(objects.get(number), objects) : null);
    return known.get(number);
  };
  const deref = (dict, key) => {
    const link = new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`).exec(dict);
    if (link) return objects.get(Number(link[1]))?.dict ?? "";
    const at = new RegExp(`/${key}\\s*<<`).exec(dict);
    if (!at) return "";
    let depth = 0;
    for (let i = at.index; i < dict.length - 1; i++) {
      if (dict.startsWith("<<", i)) (depth++, i++);
      else if (dict.startsWith(">>", i)) {
        i++;
        if (--depth === 0) return dict.slice(at.index, i + 1);
      }
    }
    return dict.slice(at.index);
  };
  const pages = [];
  const order = [];
  const visit = (number, depth = 0) => {
    const dict = objects.get(number)?.dict ?? "";
    if (depth > 20 || order.length > 60) return;
    if (/\/Type\s*\/Page\b(?!s)/.test(dict)) order.push(dict);
    else for (const [, kid] of (/\/Kids\s*\[([^\]]*)\]/.exec(dict)?.[1] ?? "").matchAll(/(\d+)\s+\d+\s+R/g)) visit(Number(kid), depth + 1);
  };
  const root = [...objects.values()].find(({ dict }) => /\/Type\s*\/Catalog\b/.test(dict));
  visit(Number(/\/Pages\s+(\d+)/.exec(root?.dict ?? "")?.[1]));
  for (const dict of order) {
    const parent = objects.get(Number(/\/Parent\s+(\d+)/.exec(dict)?.[1]))?.dict ?? "";
    const resources = deref(dict, "Resources") || deref(parent, "Resources");
    const fonts = new Map([...deref(resources, "Font").matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)].map(([, name, number]) => [name, fontOf(Number(number))]));
    const list = /\/Contents\s*(?:\[([^\]]*)\]|(\d+)\s+\d+\s+R)/.exec(dict);
    const numbers = list?.[1] ? [...list[1].matchAll(/(\d+)\s+\d+\s+R/g)].map((item) => Number(item[1])) : list ? [Number(list[2])] : [];
    // A link to a list of parts.
    const parts = numbers.flatMap((number) => (objects.get(number)?.bytes ? [number] : [...(objects.get(number)?.dict ?? "").matchAll(/(\d+)\s+\d+\s+R/g)].map((item) => Number(item[1]))));
    const content = parts.map((number) => streamOf(objects.get(number) ?? { dict: "", bytes: null }).toString("latin1")).join("\n");
    pages.push(toLines(readPage(content, fonts), false));
  }
  return pages.join("\n");
}

/** Whether these are words, and not the inside of a font. */
function isReadable(text) {
  const letters = text.match(/[\p{L}\p{N}\s.,;:()'"/@+&%$#|•·-]/gu)?.length ?? 0;
  const words = text.match(/\p{L}{3,}/gu)?.length ?? 0;
  return text.trim().length >= 80 && letters / text.length > 0.9 && words >= 15;
}

/** @param {Buffer} data @param {string} name */
function readDocument(data, name) {
  if (data.length > MOST_BYTES) throw new Error("This file is too big for a résumé.");
  let text;
  try {
    if (data.subarray(0, 1024).includes("%PDF-")) text = readPdf(data);
    else if (data.readUInt32BE?.(0) === 0x504b0304) text = readWord(data);
    else if (/\.(txt|md|text)$/i.test(name)) text = data.toString("utf8");
    else throw new Error("I can read PDF, Word (.docx) and text files.");
  } catch (error) {
    if (/^(I |This )/.test(error.message)) throw error;
    throw new Error(UNREADABLE);
  }
  text = text.replace(/\r/g, "").replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!isReadable(text)) throw new Error(UNREADABLE);
  return text;
}

module.exports = { readDocument };
