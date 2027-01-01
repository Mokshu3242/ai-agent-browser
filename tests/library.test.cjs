// History, watched pages, the task list and what is kept out of all of them.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { createKnowledge, hideSecrets, looksSecret } = require("../apps/desktop/electron/knowledge.cjs");
const { createTaskLog } = require("../apps/desktop/electron/tasklog.cjs");
const { createWatch } = require("../apps/desktop/electron/watch.cjs");
const { closeDoors } = require("../scripts/encrypt-logins.cjs");

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), "browser-"));

test("a watched page tells what is new, but not that time went by", () => {
  let time = 1_000_000_000;
  const file = path.join(folder(), "watch.json");
  const watch = createWatch({ file, now: () => time });
  assert.throws(() => watch.add("https://accounts.google.com/", "hour"), /Login/);
  assert.throws(() => watch.add("file:///etc", "hour"), /address/);
  watch.add("https://shop.example/", "hour");
  const { id } = watch.due();
  assert.deepEqual(watch.saw(id, "Lamp $20\nUpdated 5 minutes ago"), []);
  assert.equal(watch.due(), undefined);
  time += 3_600_000;
  assert.equal(watch.due().id, id);
  assert.deepEqual(watch.saw(id, "Lamp $20\nUpdated 2 hours ago"), []);
  assert.deepEqual(watch.saw(id, "Lamp $15\nUpdated 1 minute ago"), ["Lamp $15"]);
  assert.deepEqual(createWatch({ file }).list()[0].news, ["Lamp $15"]);
  assert.equal("lines" in watch.list()[0], false);
});

test("a task on the list only goes away when it is done", () => {
  const file = path.join(folder(), "knowledge.json");
  const knowledge = createKnowledge({ file });
  knowledge.addTodo("Read the news on nodejs.org");
  const { id } = knowledge.nextTodo();
  assert.equal(knowledge.startTodo(id).goal, "Read the news on nodejs.org");
  assert.equal(knowledge.startTodo(id), undefined);
  assert.equal(knowledge.nextTodo(), undefined);
  // The app was closed in the middle of it.
  const again = createKnowledge({ file });
  assert.equal(again.nextTodo().id, id);
  again.startTodo(id);
  again.endTodo(id, "failed");
  assert.equal(again.nextTodo(), undefined);
  assert.equal(again.get().todo.length, 1);
  again.startTodo(id);
  again.endTodo(id, "done");
  assert.equal(again.get().todo.length, 0);
});

test("passwords and keys stay out, normal words don't", () => {
  for (const text of ["my password hunter2", "Password: abc", "use pin 4711", "key abcdef1234567890abcdef1234", "4111 1111 1111 1111"]) {
    assert.ok(looksSecret(text), text);
  }
  for (const text of ["How to reset a password", "The pin board on example.com", "Prices for 2026 and 2027"]) {
    assert.equal(looksSecret(text), false, text);
    assert.equal(hideSecrets(text), text);
  }
  assert.equal(hideSecrets("Log in with password hunter2 please"), "Log in with password *** please");
});

test("a skill from an agent starts off, and one of the user on", () => {
  const knowledge = createKnowledge({ file: path.join(folder(), "knowledge.json") });
  knowledge.saveSkill({ name: "A", when: "x", steps: "y", by: "agent" });
  knowledge.saveSkill({ name: "B", when: "x", steps: "y", by: "you" });
  assert.deepEqual(knowledge.get().skills.filter(({ by }) => by !== "app").map(({ on }) => on), [false, true]);
});

test("old tasks go, and one can be taken out", async () => {
  const file = path.join(folder(), "log.jsonl");
  const line = (task, time) => JSON.stringify({ time, task, type: "start", goal: task });
  fs.writeFileSync(file, `${line("old", "2020-01-01T00:00:00Z")}\nbroken\n${line("new", new Date().toISOString())}\n`);
  const log = createTaskLog(file);
  log.add({ task: "other", type: "start", goal: "other" });
  assert.deepEqual((await log.list()).map(({ id }) => id), ["other", "new"]);
  await log.remove("new");
  assert.deepEqual((await log.list()).map(({ id }) => id), ["other"]);
  assert.equal(fs.readFileSync(file, "utf8").includes("old"), false);
});

test("the installed program can't be used as plain Node, or it stays as it was", () => {
  const file = path.join(folder(), "program");
  const make = () => fs.writeFileSync(file, Buffer.from("xxdL7pKGdnNz796PbbjQWNKmHXBZaB9tsX\u0001\u000810111000yy", "latin1"));
  const read = () => fs.readFileSync(file, "latin1").slice(36, 44);
  make();
  assert.equal(closeDoors(file, () => true), true);
  assert.equal(read(), "00001000".replace("00001000", "00001000"));
  make();
  assert.equal(closeDoors(file, () => false), false);
  assert.equal(read(), "10111000");
});

test("a backup holds the whole history, and only five are kept", () => {
  const { execFileSync } = require("node:child_process");
  const { backUp } = require("../scripts/backup.cjs");
  const project = folder();
  const git = (...input) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b.example", ...input], { cwd: project, stdio: "pipe" });
  git("init", "-q");
  fs.writeFileSync(path.join(project, "a.txt"), "hello");
  git("add", "-A");
  git("commit", "-qm", "one");
  const kept = folder();
  for (let day = 1; day <= 6; day++) fs.writeFileSync(path.join(kept, `ai-browser-2020-01-0${day}.bundle`), "");
  const file = backUp(kept, project);
  assert.equal(fs.readdirSync(kept).length, 5);
  const copy = path.join(folder(), "copy");
  execFileSync("git", ["clone", "-q", file, copy], { stdio: "pipe" });
  assert.equal(fs.readFileSync(path.join(copy, "a.txt"), "utf8"), "hello");
  assert.equal(backUp(kept, folder()), null);
});
