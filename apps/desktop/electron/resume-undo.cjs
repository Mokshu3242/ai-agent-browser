// Takes one change back out of a résumé that was fitted to a job. Everything that was
// changed later, by the app or by hand, stays.

const { change, readParts, toLatex } = require("./latex.cjs");

/** The same words, whatever the quotes, dashes and spaces look like. */
const keyOf = (text) => String(text).toLowerCase().replace(/[^\p{L}\d]+/gu, "");
const isSame = (a, b) => keyOf(a) === keyOf(b);

/**
 * One change for each thing that is different. A line that was swapped and then reworded
 * is one change, from what the résumé said to what it says now.
 */
function tidyChanges(changes) {
  const done = [];
  for (const item of changes) {
    const earlier = item.kind === "line" ? done.findIndex((other) => other.kind === "own" && other.where === item.where && isSame(other.after, item.before)) : -1;
    if (earlier >= 0) done[earlier] = { ...item, before: done[earlier].before };
    else done.push({ ...item });
  }
  return done.map((item, index) => ({ ...item, id: `c${index + 1}` }));
}

function undoLine(tex, { where, before, after }, library) {
  const spots = readParts(tex).bullets.filter((bullet) => isSame(bullet.text, after));
  const spot = spots.find(({ entry, section }) => isSame(entry || section, where)) ?? spots[0];
  if (!spot) throw new Error("This line has changed since.");
  // It wasn't in the résumé before, so it goes out again.
  if (!before && spot.all) return change(tex, [{ ...spot.all, latex: "" }]);
  const own = library.entries.flatMap(({ claims, stack }) => [...claims.flat(), ...stack]).find((way) => way.text === before);
  return change(tex, [{ from: spot.from, to: spot.to, latex: own?.latex ?? toLatex(before) }]);
}

function undoSkills(tex, { where }, base) {
  const [now, old] = [tex, base].map((code) => readParts(code).skills.find(({ label }) => isSame(label, where)));
  if (!now || !old) throw new Error("This line has changed since.");
  return change(tex, [{ from: now.from, to: now.to, latex: old.latex }]);
}

/** Puts the lines of one entry back in their old order, with the words they have now. */
function undoOrder(tex, { where }, base, changes) {
  const [now, old] = [tex, base].map((code) => readParts(code).bullets.filter(({ entry, section }) => isSame(entry || section, where)));
  const wasOf = ({ text }) => changes.find((item) => ["line", "own"].includes(item.kind) && isSame(item.after, text))?.before ?? text;
  const place = (bullet) => {
    const at = old.findIndex(({ text }) => isSame(text, wasOf(bullet)));
    return at < 0 ? old.length : at;
  };
  if (now.length === 0) throw new Error("These lines have changed since.");
  const order = [...now].sort((a, b) => place(a) - place(b));
  return change(tex, now.map(({ from, to }, index) => ({ from, to, latex: order[index].latex })));
}

function undoProject(tex, { before, after }, base) {
  // From inside the first bracket of the heading to the end of the last line.
  const span = (code, name) => {
    const entry = readParts(code).entries.find(({ args, bullets }) => bullets.length > 0 && isSame(args[0]?.text ?? "", name));
    return entry && { from: entry.args[0].from, to: entry.bullets.at(-1).to };
  };
  const [now, old] = [span(tex, after), span(base, before)];
  if (!now || !old) throw new Error("This project has changed since.");
  return change(tex, [{ ...now, latex: base.slice(old.from, old.to) }]);
}

/** Takes a job out that was added, and puts the lines back that made room for it. */
function undoJob(tex, { name, out = [] }) {
  const entry = readParts(tex).entries.find(({ args, bullets }) => bullets.length > 0 && args.some(({ text }) => isSame(text, name)));
  const last = entry?.bullets.at(-1);
  const end = last && (last.all?.to ?? last.to);
  const start = entry ? tex.lastIndexOf(`\\${entry.name}`, Math.min(...entry.args.map(({ from }) => from))) : -1;
  const close = last && /^\s*\\(?:\w*ListEnd|end\s*\{\w+\})[^\n]*\n?(?:\\vspace\{4pt\}\n)?/.exec(tex.slice(end));
  if (start < 0 || !close) throw new Error("This job has changed since.");
  let next = change(tex, [{ from: start, to: end + close[0].length, latex: "" }]);
  for (const { where, latex } of out) {
    const spot = readParts(next).entries.find(({ args, bullets }) => bullets.length > 0 && isSame(args[0]?.text ?? "", where))?.bullets.at(-1)?.all;
    if (spot) next = change(next, [{ from: spot.to, to: spot.to, latex }]);
  }
  return next;
}

/**
 * @param {object} input
 * @param {string} input.tex The code as it is now.
 * @param {string} input.base The code of the résumé it was made from.
 * @param {object[]} input.changes
 * @param {object} input.item The change to take out.
 * @param {object} input.library See tailor.cjs.
 * @returns {{ tex: string, changes: object[] }} The code without it, and the changes that are left.
 */
function undoChange({ tex, base, changes, item, library }) {
  const left = (isGone = () => false) => changes.filter((other) => other !== item && !isGone(other));
  if (item.kind === "line" || item.kind === "own") return { tex: undoLine(tex, item, library), changes: left() };
  if (item.kind === "job") return { tex: undoJob(tex, item), changes: left((other) => isSame(other.where, item.name)) };
  if (!base) throw new Error("The résumé it was made from isn't there anymore.");
  if (item.kind === "skills") return { tex: undoSkills(tex, item, base), changes: left((other) => other.kind === "skills" && other.where === item.where) };
  if (item.kind === "order") return { tex: undoOrder(tex, item, base, changes), changes: left() };
  if (item.kind === "project") return { tex: undoProject(tex, item, base), changes: left((other) => other.kind !== "project" && isSame(other.where, item.after)) };
  throw new Error("This change can't be undone.");
}

module.exports = { tidyChanges, undoChange };
