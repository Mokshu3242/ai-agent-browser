// The plain words of a text from the web. They are only ever shown as text.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", bull: "-", hellip: "..." };
const unescape = (text) =>
  text.replace(/&(#x[\da-f]{1,8}|#\d{1,10}|\w{1,30});/gi, (all, code) => {
    if (code[0] !== "#") return Object.hasOwn(ENTITIES, code.toLowerCase()) ? ENTITIES[code.toLowerCase()] : all;
    const number = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : "";
  });
/** Takes out everything from `start` to `end`. One look through the text, however strange it is. */
function cutOut(text, start, end) {
  const low = text.toLowerCase();
  // A few letters get longer in lower case, and then the places don't fit anymore.
  const where = low.length === text.length ? low : text;
  let kept = "";
  let at = 0;
  for (let from = where.indexOf(start); from >= 0; from = where.indexOf(start, at)) {
    const to = where.indexOf(end, from + start.length);
    if (to < 0) break;
    kept += text.slice(at, from);
    at = to + end.length;
  }
  return kept + text.slice(at);
}
/** The words of an HTML text. It is only ever shown as plain text. */
function plain(html) {
  const text = String(html ?? "").slice(0, 200_000);
  // Greenhouse sends its HTML encoded once more.
  const tags = /&lt;\/?\w/.test(text) ? unescape(text) : text;
  return unescape(
    cutOut(cutOut(cutOut(tags, "<!--", "-->"), "<script", "</script>"), "<style", "</style>")
      .replace(/<li[^<>]*>/gi, "\n- ")
      .replace(/<\/?(p|div|br|h\d|ul|ol|tr)\b[^<>]*>/gi, "\n")
      .replace(/<\/?[a-z][^<>]*>/gi, " "),
  )
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();
}
/** Without marks that turn the order of letters around, so a name can't show up as another one. */
const line = (value, most = 200) => String(value ?? "").replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim().slice(0, most);

module.exports = { line, plain, unescape };
