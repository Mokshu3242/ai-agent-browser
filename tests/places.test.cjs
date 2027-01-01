// Checks how places read, the way boards and people write them.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { countriesOf, readPlaces, shortPlace } = require("../apps/desktop/electron/places.cjs");

test("places of a job are short and clean", () => {
  for (const [said, shown] of [
    ["SF Office; NYC Office", "San Francisco or New York"],
    ["Cambridge, MA USA; San Francisco, CA USA", "Cambridge, MA or San Francisco"],
    ["New York City, New York, United States", "New York"],
    ["US-CA-Menlo Park", "Menlo Park"],
    ["US, CA, Santa Clara", "Santa Clara"],
    ["Boston MA 02110", "Boston"],
    ["San Francisco, New York, Boston", "San Francisco, New York or Boston"],
    ["Remote - US", "Remote (United States)"],
    ["Remote (US or Canada)", "Remote (United States or Canada)"],
    ["South San Francisco HQ, New York, or Remote in the US", "San Francisco, New York or Remote (United States)"],
    ["Albania, Croatia, Germany, Spain, Italy", "Albania, Croatia and 3 more"],
    ["London, UK", "London, United Kingdom"],
    ["Hybrid - Austin, Texas", "Austin"],
    ["Portland, OR", "Portland, OR"],
    ["Hybrid", ""], ["Remote", "Remote"], ["", ""],
  ]) assert.equal(shortPlace(said), shown, said);
  assert.deepEqual(countriesOf("Cambridge, MA USA"), ["united states"]);
});

test("places someone types may have slips", () => {
  for (const [said, meant] of [
    ["Newyork, Boston, United States", ["new york", "boston", "united states"]],
    ["Bostan, MA; NYC", ["boston", "new york"]],
    ["ca, texas", ["california", "texas"]],
    ["Seatle WA", ["seattle"]],
    ["Springfield", ["springfield"]],
    ["UK or Remote", ["united kingdom"]],
  ]) assert.deepEqual(readPlaces(said), meant, said);
});
