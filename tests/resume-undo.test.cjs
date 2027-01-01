const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { buildLibrary, tailor } = require("../apps/desktop/electron/tailor.cjs");
const { readParts, toText } = require("../apps/desktop/electron/latex.cjs");
const { tidyChanges, undoChange } = require("../apps/desktop/electron/resume-undo.cjs");

const [web, ml] = ["sam-web", "sam-ml"].map((name) => fs.readFileSync(path.join(__dirname, "files", `${name}.tex`), "utf8"));
const library = buildLibrary([{ id: "web", tex: web }, { id: "ml", tex: ml }]);
const job = { title: "Machine Learning Engineer", company: "Acme", text: "You need experience with Python, PyTorch, FastAPI, AWS and Docker.\nYou build semantic search with embeddings and a vector index.\nYou serve language models with low latency.\nRequirements: PyTorch, Python, Linux, AWS." };
/** A stand-in model that rewords the first line it gets. */
const chat = async ({ messages }) => {
  const [, id, line] = /^(b\d+) \([^)]*\): (.+)$/m.exec(messages.at(-1).content);
  return JSON.stringify({ lines: [{ id, text: line.replace(/^Wrote/, "Built").replace(/^Built/, "Developed") }] });
};
const make = async () => {
  const { tex, changes } = await tailor({ tex: web, library, known: `${toText(web)}\n${toText(ml)}`, job, chat });
  return { tex, changes: tidyChanges(changes) };
};
const linesOf = (tex) => readParts(tex).bullets.map(({ text }) => text);

test("every change has its own id", async () => {
  const { changes } = await make();
  assert.ok(changes.some(({ kind }) => kind === "project"), JSON.stringify(changes));
  assert.equal(new Set(changes.map(({ id }) => id)).size, changes.length);
});

test("a line that was swapped and then reworded is one change", () => {
  const changes = tidyChanges([
    { kind: "own", id: "b1", where: "Intern", before: "First words", after: "Second words" },
    { kind: "line", id: "b1", where: "Intern", before: "Second words", after: "Third words" },
  ]);
  assert.deepEqual(changes, [{ kind: "line", id: "c1", where: "Intern", before: "First words", after: "Third words" }]);
});

test("with every change undone, the résumé is the old one again", async () => {
  for (const isBackwards of [false, true]) {
    let { tex, changes } = await make();
    assert.notEqual(tex, web);
    while (changes.length > 0) ({ tex, changes } = undoChange({ tex, base: web, changes, item: changes.at(isBackwards ? -1 : 0), library }));
    assert.equal(tex, web);
  }
});

test("undoing one change leaves the others and what was changed by hand", async () => {
  const made = await make();
  const item = made.changes.find(({ kind }) => kind === "skills");
  const tex = made.tex.replace("Example State University", "Example City University");
  const done = undoChange({ tex, base: web, changes: made.changes, item, library });
  assert.ok(done.tex.includes("Example City University"));
  assert.deepEqual(linesOf(done.tex), linesOf(made.tex));
  assert.ok(!done.changes.includes(item) && done.changes.length > 0);
});

test("a line that was changed by hand says so", async () => {
  const { changes } = await make();
  const item = changes.find(({ kind }) => kind === "line" || kind === "own");
  assert.throws(() => undoChange({ tex: web, base: web, changes, item: { ...item, after: "Something else" }, library }), /changed since/);
});
