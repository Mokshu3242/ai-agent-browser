// The job someone has now goes on a résumé from before they had it. Sam Carter doesn't exist.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { readParts, toText } = require("../apps/desktop/electron/latex.cjs");
const { fillFacts, readFacts, withFacts } = require("../apps/desktop/electron/facts.cjs");
const { tidyChanges, undoChange } = require("../apps/desktop/electron/resume-undo.cjs");
const { buildLibrary, tailor } = require("../apps/desktop/electron/tailor.cjs");

const tex = fs.readFileSync(path.join(__dirname, "files", "sam-web.tex"), "utf8");
const job = { title: "Web Developer", company: "Beta", text: "React, Supabase and tests" };
const withWork = (dates) => {
  const base = buildLibrary([{ id: "web", tex }]);
  const facts = readFacts({});
  fillFacts(facts, base, `## Experience\n### Acme, Inc. | ${dates} | Software Engineering Co-op, Boston, MA (Remote)\n- Write the web app with React and Supabase\n- Test each release before it goes out\n- Fix bugs that users report`, Date.now);
  return withFacts(base, facts);
};

test("the newest job goes on top, in the order of this résumé, and can be taken out again", async () => {
  const library = withWork("Sept 2026 - March 2027");
  const made = await tailor({ tex, library, job, chat: null });
  const { entries } = readParts(made.tex);
  const [first, second] = entries.filter(({ section }) => section === "Experience");
  const old = readParts(tex).entries.find(({ section }) => section === "Experience");
  assert.deepEqual(first.args.map(({ text }) => text), ["Software Engineering Co-op", "Sept 2026 - March 2027", "Acme, Inc.", "Boston, MA"]);
  assert.ok(first.bullets.length >= 2 && first.bullets.every(({ text }) => /React|release|bugs/.test(text)));
  assert.deepEqual(second.args.map(({ text }) => text), old.args.map(({ text }) => text));
  const changes = tidyChanges(made.changes);
  const item = changes.find(({ kind }) => kind === "job");
  const undone = undoChange({ tex: made.tex, base: tex, changes, item, library });
  assert.ok(!toText(undone.tex).includes("Acme"));
  for (const { text } of item.out) assert.ok(toText(undone.tex).includes(text), text);
});

test("an older job, or one without a role, stays out", async () => {
  const made = await tailor({ tex, library: withWork("2019 - 2020"), job, chat: null });
  assert.ok(!made.changes.some(({ kind }) => kind === "job"));
});
