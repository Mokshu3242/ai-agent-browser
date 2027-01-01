// Checks the switch for encrypted logins on a stand-in for Electron's program file.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { encryptLogins } = require("../scripts/encrypt-logins.cjs");

const MARK = "dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX";
function program(text) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fuse-")), "electron.exe");
  fs.writeFileSync(file, text);
  return { file, read: () => fs.readFileSync(file, "latin1") };
}
const before = `start${MARK}\x01\x09101100011end`;
const after = `start${MARK}\x01\x09111100011end`;

test("switches encryption on once, and changes nothing else", () => {
  const { file, read } = program(before);
  assert.equal(encryptLogins(file, () => true), "turned on");
  assert.equal(read(), after);
  assert.equal(encryptLogins(file, () => assert.fail()), "already on");
});

test("puts it back when the changed program can't start", () => {
  const { file, read } = program(before);
  assert.equal(encryptLogins(file, () => false), "blocked");
  assert.equal(read(), before);
});

test("leaves a program it doesn't know alone", () => {
  for (const text of ["nothing here", `${MARK}\x02\x09101100011`, `${MARK}\x01\x091r1100011`, before + before]) {
    const { file, read } = program(text);
    assert.throws(() => encryptLogins(file, () => true));
    assert.equal(read(), text);
  }
});
