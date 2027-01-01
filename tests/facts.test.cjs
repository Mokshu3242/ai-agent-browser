// Checks the database of the person's work: what they add, change and remove, what comes
// from GitHub, and that a résumé for a job is made from all of it. Sam Carter doesn't exist.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { changeFacts, fillFacts, linesFrom, ownerOf, readFacts, readmeParts, repoOf, showFacts, withFacts, writeText } = require("../apps/desktop/electron/facts.cjs");
const { createJobs } = require("../apps/desktop/electron/jobs.cjs");
const { toText } = require("../apps/desktop/electron/latex.cjs");
const { buildLibrary, tailor } = require("../apps/desktop/electron/tailor.cjs");
const { tidyChanges, undoChange } = require("../apps/desktop/electron/resume-undo.cjs");

const RESUMES = ["web", "ml", "research"].map((id) => {
  const tex = fs.readFileSync(path.join(__dirname, "files", `sam-${id}.tex`), "utf8");
  return { id, tex, text: toText(tex) };
});
const OPS = { title: "DevOps Engineer", company: "Acme", text: "Requirements:\n- Terraform and Kubernetes\n- AWS, Linux, Docker, Go\n- Prometheus and Grafana" };

function open(resumes = RESUMES) {
  const facts = readFacts(null);
  const now = (list = resumes) => withFacts(buildLibrary(list), facts);
  return { facts, now, edit: (work) => work(changeFacts(facts, now())), find: (name, list) => now(list).entries.find((entry) => entry.name.includes(name)), linesOf: (name, list) => now(list).entries.find((entry) => entry.name.includes(name)).claims.flat().map(({ text }) => text) };
}

test("lines, names and dates can be added, changed, removed and brought back", () => {
  const { edit, find, linesOf, now } = open();
  const { id } = find("Paper Search");
  edit((change) => change.add(id, "- Added a cache that answers 40 repeated questions a second\n\n2. Wrote the docs"));
  assert.ok(linesOf("Paper Search").includes("Wrote the docs"));
  const [old] = linesOf("Paper Search");
  edit((change) => change.line(id, old, "Built another thing with Rust"));
  assert.ok(linesOf("Paper Search").includes("Built another thing with Rust") && !linesOf("Paper Search").includes(old));
  edit((change) => change.line(id, "Built another thing with Rust", "Built it with Rust and SQL"));
  edit((change) => change.line(id, "Built it with Rust and SQL"));
  assert.ok(!linesOf("Paper Search").some((line) => line === old || line.includes("Rust")));
  edit((change) => change.add(id, old));
  assert.ok(linesOf("Paper Search").includes(old));

  edit((change) => change.entry(id, { name: "Paper Finder", dates: "Mar 2024" }));
  assert.equal(find("Paper Finder").id, id);
  assert.equal(showFacts(now()).entries.find((entry) => entry.id === id).dates, "Mar 2024");
  edit((change) => change.hide(id, true));
  assert.equal(find("Paper"), undefined);
  edit((change) => change.hide(id, false));
  assert.equal(find("Paper Finder").id, id);
  assert.throws(() => edit((change) => change.line(id, "not there", "x")), /isn't there/);
  assert.throws(() => edit((change) => change.entry("", { name: " " })), /name/);
});

test("own details stay when the résumé they were about is gone", () => {
  const { edit, find, linesOf } = open();
  const { id } = find("Paper Search");
  edit((change) => change.add(id, "Added a cache with Redis"));
  assert.deepEqual(linesOf("Paper Search", [RESUMES[0]]), ["Added a cache with Redis"]);
  assert.deepEqual(find("Paper Search", [RESUMES[0]]).id, id);
});

test("skills can be added, renamed and removed", () => {
  const { edit, now } = open();
  const names = () => now().skills.map(({ name }) => name);
  edit((change) => change.skill("", "Terraform, Zig"));
  assert.ok(names().includes("Terraform") && names().includes("Zig"));
  const [first] = names();
  edit((change) => change.skill(first, "Elixir"));
  assert.ok(names().includes("Elixir") && !names().includes(first));
  edit((change) => change.skill("Elixir"));
  edit((change) => change.skill("", first));
  assert.ok(!names().includes("Elixir") && names().includes(first));
});

test("the résumé for a job is picked from all of the details", async () => {
  const { edit, now } = open();
  const id = edit((change) => change.entry("", { name: "Cluster Watcher", section: "Projects", dates: "May 2026" }));
  edit((change) => change.add(id, "Built a Kubernetes monitor in Go with Prometheus alerts\nWrote Terraform modules for AWS clusters\nAdded Grafana dashboards with 12 panels\nPicked the colors of the logo"));
  const base = RESUMES[0];
  const made = await tailor({ tex: base.tex, library: now(), job: OPS, chat: null });
  assert.match(toText(made.tex), /Cluster Watcher/);
  assert.match(toText(made.tex), /Kubernetes monitor/);
  assert.doesNotMatch(toText(made.tex), /colors of the logo/);
  let { tex } = made;
  let changes = tidyChanges(made.changes);
  while (changes.length > 0) ({ tex, changes } = undoChange({ tex, base: base.tex, changes, item: changes.at(-1), library: now() }));
  assert.equal(toText(tex), toText(base.tex));
});

test("what was changed or removed in the database changes in the résumé too", async () => {
  const { edit, now } = open();
  const base = RESUMES[1];
  const entry = now().entries.find(({ from, claims }) => from.includes("ml") && claims.length > 1);
  const [first, second] = entry.claims.map((claim) => claim.find(({ resume }) => resume === "ml")?.text).filter(Boolean);
  edit((change) => change.line(entry.id, first, "Wrote the plan for a small garden with 7 trees"));
  edit((change) => change.line(entry.id, second));
  const text = toText((await tailor({ tex: base.tex, library: now(), job: { title: "Gardener", company: "Acme", text: "Garden and trees" }, chat: null })).tex);
  assert.match(text, /garden with 7 trees/);
  assert.ok(!text.includes(first) && !text.includes(second));
});

const README = `# Crop Doctor
![logo](x.png) [![build](https://b.example/x.svg)](https://b.example)
Finds plant diseases on photos.
## Features
- **Photo check**: a CNN in PyTorch sorts leaves into 14 classes
- Wrote a FastAPI service with 3 endpoints
| Model | Accuracy |
|---|---|
| ResNet | 91% |
## Installation
- Run pip install and wait for a long time
### Windows
- Do something else that nobody needs to know
## Results
1. Reached 91% accuracy on 2,000 test photos
\`\`\`
- Not a line because it is code in a block
\`\`\``;

test("a README gives what was made, without how to install it", async () => {
  const words = JSON.stringify(readmeParts(README));
  assert.match(words, /14 classes/);
  assert.match(words, /ResNet: 91%/);
  assert.doesNotMatch(words, /pip install|Windows|nobody|code in a block|b\.example/);
  const chat = async ({ messages }) => {
    assert.match(messages[1].content, /Crop Doctor/);
    return JSON.stringify({ lines: ["Trained a CNN in PyTorch that sorts leaves into 14 classes", "Reached 99% accuracy on 2,000 test photos", "Built a Kubernetes cluster for the FastAPI service", "The app finds diseases on photos of plants", "Reached 91% accuracy on 2,000 test photos."] });
  };
  assert.deepEqual((await linesFrom(README, { chat })).lines, ["Trained a CNN in PyTorch that sorts leaves into 14 classes", "Reached 91% accuracy on 2,000 test photos"]);
  const alone = await linesFrom(README, { chat: async () => { throw new Error("no model"); } });
  assert.match(alone.note, /own words/);
  assert.ok(alone.lines.length >= 3);
});

test("links to GitHub are read, and nothing else is", () => {
  assert.equal(repoOf("github.com/samcarter/crop-doctor.git").url, "https://github.com/samcarter/crop-doctor");
  for (const bad of ["https://example.com/a/b", "https://github.com/samcarter", "https://github.com.evil.example/a/b", "https://github.com/a/..", ""]) assert.equal(repoOf(bad), null);
  assert.equal(ownerOf("https://github.com/samcarter/"), "samcarter");
  assert.equal(ownerOf("samcarter"), "samcarter");
  assert.equal(ownerOf("https://example.com/samcarter"), "");
});

test("broken facts never stop the start", () => {
  for (const bad of [null, 5, [], { entries: 3 }, { entries: [null, { id: "../x" }, { id: "e1", lines: [5, { text: 3 }], head: "x", gone: 4 }], skills: [1, ""] }]) {
    const facts = readFacts(bad);
    assert.ok(Array.isArray(withFacts(buildLibrary(RESUMES), facts).entries));
  }
});

function setUp({ chat = async () => "{}" } = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "facts-")), "jobs.json");
  const asked = [];
  const kept = new Map();
  const options = {
    file, chat,
    lock: async (text) => Buffer.from(text).toString("base64"),
    unlock: async (text) => Buffer.from(text, "base64").toString(),
    fetch: async (url) => {
      asked.push(url);
      if (url.startsWith("https://api.github.com/")) return Response.json([{ html_url: "https://github.com/samcarter/crop-doctor", name: "crop-doctor", description: "Plants", language: "Python", fork: false }, { html_url: "https://github.com/samcarter/other", name: "other", fork: true }, { html_url: "https://evil.example/x/y", name: "z" }]);
      return url.endsWith("/README.md") ? new Response(README) : new Response("", { status: 404 });
    },
    files: { write: async (key, pdf) => void kept.set(key, pdf), read: async (key) => kept.get(key) ?? null, remove: (key) => kept.delete(key), place: async (key, name) => (kept.has(key) ? { path: `/tmp/${key}/${name}`, name } : null) },
    print: async (tex) => ({ pdf: Buffer.from(tex.slice(0, 50)), pages: 1, picture: "" }),
  };
  return { jobs: createJobs(options), options, asked, kept };
}

test("a project from GitHub goes into the database, and all of it is still there later", async () => {
  const { jobs, options, asked } = setUp({ chat: async () => JSON.stringify({ lines: ["Trained a CNN in PyTorch that sorts leaves into 14 classes"] }) });
  await jobs.addResume({ name: "web", text: RESUMES[0].tex });
  assert.deepEqual((await jobs.listProjects("samcarter")).map(({ url }) => url), ["https://github.com/samcarter/crop-doctor"]);
  const found = await jobs.readProject("https://github.com/samcarter/crop-doctor");
  assert.equal(found.id, "");
  await jobs.addProject(found);
  const entryIn = async (from) => (await from.get()).library.entries.find(({ link }) => link.endsWith("crop-doctor"));
  const entry = await entryIn(jobs);
  assert.deepEqual(entry.github, ["Trained a CNN in PyTorch that sorts leaves into 14 classes"]);
  assert.deepEqual((await jobs.readProject(entry.link)).lines, []);
  await jobs.whenSaved();
  assert.equal((await entryIn(createJobs(options))).lines.length, 1);
  assert.ok(asked.every((url) => /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//.test(url)));
});

test("a résumé with only its code still gets into the form", async () => {
  const { jobs, kept } = setUp();
  await jobs.addResume({ name: "web", text: RESUMES[0].tex });
  await jobs.setAbout({ person: { name: "Sam Carter", email: "sam@example.com" } });
  const { id } = await jobs.addJob({ url: "https://jobs.lever.co/acme/5ac21346-8e0c-4494-8e7a-3eb92ff77902", title: "Web Developer", company: "Acme", text: "React and TypeScript for our web shop." });
  assert.equal((await jobs.application(id)).file.name, "Sam_Carter_Resume.pdf");
  await jobs.prepare(id);
  const page = { url: "https://jobs.lever.co/acme/5ac21346-8e0c-4494-8e7a-3eb92ff77902/apply?x=1", title: "Acme" };
  const { job, list } = await jobs.resumesFor(page);
  assert.equal(job.id, id);
  assert.equal(list[0].key, `job-${id}`);
  assert.equal(list.length, 2);
  kept.clear();
  await assert.rejects(jobs.resumeFile("nothing"), /no PDF/);
  const other = await jobs.resumesFor({ url: "https://careers.example.com/form", title: "Careers" });
  assert.equal(other.job, null);
  assert.equal(other.list.at(-1).key, `job-${id}`);
});

test("many entries can be pasted at once, and copied out again", () => {
  const { facts, now, find, linesOf } = open();
  const base = buildLibrary(RESUMES);
  const old = linesOf("Paper Search");
  const text = "## Projects\n### Paper Search\n- Wrote a guide with 12 pictures\n### Crop Doctor | May 2025 | Boston | github.com/samcarter-example/crop-doctor\n- Trained a CNN in PyTorch\n\n* Built the page with React\n## Organizations\n### Chess Club | 2024\nSkills: Terraform, Go";
  const added = fillFacts(facts, base, text);
  assert.deepEqual(added, { entries: 2, lines: 3, skills: 2 });
  assert.deepEqual(linesOf("Paper Search").toSorted(), [...old, "Wrote a guide with 12 pictures"].toSorted());
  const crop = find("Crop Doctor");
  assert.deepEqual([crop.dates, crop.at, crop.link, crop.section], ["May 2025", "Boston", "https://github.com/samcarter-example/crop-doctor", "Projects"]);
  assert.equal(find("Chess Club").section, "Organizations");
  // The same text again adds nothing, and neither does a copy of everything.
  assert.deepEqual(fillFacts(facts, base, text), { entries: 0, lines: 0, skills: 0 });
  assert.deepEqual(fillFacts(facts, base, writeText(now())), { entries: 0, lines: 0, skills: 0 });
  // A copy is enough to start over on another computer.
  const fresh = readFacts(null);
  fillFacts(fresh, { entries: [], skills: [] }, writeText(now()));
  assert.equal(withFacts({ entries: [], skills: [] }, readFacts(fresh)).entries.length, now().entries.length);
  assert.equal(now().skills.some(({ name }) => name === "F"), false);
  fillFacts(facts, base, "## Experience\n### Software Engineering Intern | June 2024 – Aug. 2024 | Harbor Robotics, Boston, MA\n- Fixed the brakes");
  assert.ok(now().entries.find(({ at }) => at.includes("Harbor")).claims.flat().some(({ text: words }) => words === "Fixed the brakes"));
  assert.throws(() => fillFacts(facts, base, "just some words"), /Start each entry/);
  assert.throws(() => fillFacts(facts, base, "  "), /found nothing/);
});

test("a pasted text can replace the old lines of its entries", () => {
  const base = { entries: [], skills: [], goneSkills: new Set() };
  const facts = readFacts({});
  fillFacts(facts, base, "## Projects\n### Recipe Finder | May 2025\n- Made a search\n- Fixed things\n### Other | 2024\n- Stays here");
  fillFacts(facts, base, "## Projects\n### Recipe Finder | May 2025\n- Fixed things\n- Built a recipe search with Python", Date.now, { isNew: true });
  const text = writeText(withFacts(base, facts));
  assert.doesNotMatch(text, /Made a search/);
  assert.match(text, /Fixed things[\s\S]*Built a recipe search with Python/);
  assert.match(text, /Stays here/);
});
