const assert = require("node:assert/strict");
const test = require("node:test");
const { createAttention, withoutName } = require("../apps/desktop/renderer/src/name.ts");

test("it hears its name, also when a model writes it a bit wrong", () => {
  assert.equal(withoutName("Nova, open YouTube.", "Nova"), "open YouTube.");
  assert.equal(withoutName("Hey Novah find ML jobs", "Nova"), "find ML jobs");
  assert.equal(withoutName("Can you do that, Nova?", "Nova"), "Can you do that");
  assert.equal(withoutName("Nova", "Nova"), "");
  assert.equal(withoutName("Marven, find ML jobs", "Marvin"), "find ML jobs");
  assert.equal(withoutName("Hey, Nova, stop", "Nova"), "stop");
});

test("what a TV says isn't for it", () => {
  for (const line of ["I'm going to the next episode.", "Oh, they took that weaponry.", "Who's the adult in the room?", "Nobody is here", "It starts in November", "service is slow"]) {
    assert.equal(withoutName(line, "Nova"), null, line);
  }
  assert.equal(withoutName("Now, no way", "Nova"), null);
});

test("after an answer the user can go on, but a TV can't keep it talking", () => {
  let time = 1_000_000;
  const attention = createAttention(() => time);
  assert.equal(attention.take("And the second one?", "Nova", time), null);
  assert.equal(attention.take("Nova, tell me about the first job", "Nova", time), "tell me about the first job");
  attention.open();
  assert.equal(attention.take("And the second one?", "Nova", time + 1000), "And the second one?");
  assert.equal(attention.take("Good night, John", "Nova", time + 60_000), null);
  const answered = [...Array(10)].map(() => (attention.open(), attention.take("They took it", "Nova", time + 1000))).filter(Boolean);
  assert.equal(answered.length, 3);
  attention.start();
  assert.equal(attention.take("Hello", "Nova", time + 10_000), "Hello");
});
