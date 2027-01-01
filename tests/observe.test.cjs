// Run with "npm test". Opens the local test site in Electron and checks
// what the page reader returns.
const assert = require("assert/strict");
const { LIMITS, observePage } = require("../apps/desktop/electron/observe.cjs");
const { runTests, test } = require("./page-tests.cjs");

test("reads the title, address and visible text", async ({ open }) => {
  const page = await observePage(await open("/"));
  assert.equal(page.title, "Corner Bookshop");
  assert.match(page.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.match(page.text, /We sell used books\. We are open from 9 to 5\./);
  assert.match(page.text, /Paperback \$4\nHardback \$9/);
  assert.match(page.text, /Free coffee inside\./);
  assert.doesNotMatch(page.text, /Fridays/);
});

test("lists buttons and links", async ({ open }) => {
  const { elements } = await observePage(await open("/"));
  const find = (name) => elements.find((element) => element.name === name);
  assert.equal(find("Order").role, "link");
  assert.match(find("Order").url, /\/form\.html$/);
  assert.equal(find("Show more").role, "button");
  assert.equal(find("Sold out").disabled, true);
  assert.equal(find("Get a cup").role, "button");
  assert.ok(elements.some((element) => element.role === "clickable"));
  assert.equal(find("Show more").inView, true);
  assert.equal(find("Visit us").inView, false);
  assert.equal(find("Visit us").url, "https://example.com/visit?from=shop");
});

test("describes the page structure", async ({ open }) => {
  const { outline } = await observePage(await open("/"));
  const has = (role, name) => outline.some((n) => n.role === role && n.name === name);
  assert.ok(has("navigation", "Main"));
  assert.ok(has("table", "Prices"));
  assert.equal(outline.find((n) => n.name === "Prices" && n.role === "heading").level, 2);
});

test("keeps element ids stable, and never reuses them", async ({ open }) => {
  const contents = await open("/");
  const idOf = (page, name) => page.elements.find((element) => element.name === name).id;
  const before = await observePage(contents);
  await contents.executeJavaScript(
    "document.querySelector('main').prepend(document.createElement('button')); document.querySelector('#more').click()",
  );
  const after = await observePage(contents);
  assert.equal(idOf(after, "Show more"), idOf(before, "Show more"));
  assert.match(after.text, /Fridays/);

  await open("/form.html");
  const next = await observePage(contents);
  const old = new Set([...before.elements, ...after.elements].map((element) => element.id));
  assert.ok(next.elements.every((element) => !old.has(element.id)));
});

test("never returns what is typed in a form", async ({ open }) => {
  const page = await observePage(await open("/form.html"), { screenshot: false });
  assert.doesNotMatch(JSON.stringify(page), /PRIVATE/);
  const find = (name) => page.elements.find((element) => element.name === name);
  assert.equal(find("Name").filled, true);
  assert.equal(find("Password").type, "password");
  assert.equal(find("Email").filled, false);
  assert.equal(find("Gift wrap").checked, "true");
  assert.ok(find("Send order"));
  assert.ok(find("File upload"));
});

test("leaves out text a person can't see", async ({ open }) => {
  const page = await observePage(await open("/tricky.html"));
  assert.doesNotMatch(JSON.stringify(page), /HIDDEN|HIJACKED/);
  assert.equal(page.text, "Weather today\nIt is sunny.\nWind is low.");
});

test("stays within its limits on a big page", async ({ open }) => {
  const page = await observePage(await open("/big.html"));
  assert.ok(page.text.length <= LIMITS.textChars);
  assert.ok(page.elements.length <= LIMITS.elements);
  assert.ok(page.outline.length <= LIMITS.outline);
  assert.deepEqual(page.truncated, { text: true, elements: true });
});

test("takes a screenshot of the part in view", async ({ open }) => {
  const { screenshot } = await observePage(await open("/"));
  assert.match(screenshot, /^data:image\/jpeg;base64,/);
  assert.ok(screenshot.length > 5000);
});

test("gives up on a frozen page, then works again", async ({ open }) => {
  const contents = await open("/stuck.html");
  await new Promise((resolve) => setTimeout(resolve, 300));
  await assert.rejects(observePage(contents, { timeoutMs: 500 }), /too long/);
  await open("/");
  assert.equal((await observePage(contents)).title, "Corner Bookshop");
});

runTests();
