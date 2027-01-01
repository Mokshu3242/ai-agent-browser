// Run with "npm test". Clicks, types and scrolls on the local test site.
const assert = require("assert/strict");
const { createPage } = require("../apps/desktop/electron/actions.cjs");
const { runTests, test } = require("./page-tests.cjs");

/** Opens a page and reads it, so its elements have ids. */
async function start(open, path) {
  const contents = await open(path);
  const page = createPage(contents);
  const { elements } = await page.observe();
  const id = (name) => {
    const found = elements.find((element) => element.name.startsWith(name));
    assert.ok(found, `${name} is on the page`);
    return found.id;
  };
  const js = (code) => contents.executeJavaScript(code);
  const said = () => js("document.querySelector('#said').textContent");
  const click = async (name) => page.click(id(name), await page.inspect(id(name)));
  const type = async (name, text) => page.type(id(name), text, await page.inspect(id(name)));
  return { page, id, js, said, click, type };
}

test("clicks a button", async ({ open }) => {
  const { click, said } = await start(open, "/shop.html");
  await click("Show hours");
  assert.equal(await said(), "Open from 9 to 5");
});

test("fills in a form, then sends it", async ({ open }) => {
  const { page, id, click, type, said } = await start(open, "/shop.html");
  await type("Your name", "Sam");
  await type("Notes", "New text");
  await type("Size", "large");
  const facts = await page.inspect(id("Send message"));
  assert.equal(facts.submits, true);
  assert.match(facts.sendsTo, /\/index\.html$/);
  assert.equal(facts.language, "en");
  assert.deepEqual(facts.fields, [
    { label: "Your name", value: "Sam" },
    { label: "Notes", value: "New text" },
    { label: "Size", value: "Large" },
  ]);
  await click("Send message");
  assert.equal(await said(), "SENT Sam");
});

test("a choice that isn't in the list is refused, with the choices", async ({ open }) => {
  const { type } = await start(open, "/shop.html");
  await assert.rejects(type("Size", "Huge"), /Small, Large/);
});

test("spots passwords and cards, and never reads them out", async ({ open }) => {
  const { page, id, js } = await start(open, "/shop.html");
  await js("document.querySelector('[name=secret]').value = 'hunter2'");
  assert.equal((await page.inspect(id("Password"))).field.secret, true);
  assert.equal((await page.inspect(id("Card number"))).field.secret, true);
  assert.equal((await page.inspect(id("Your name"))).field.secret, false);
  const facts = await page.inspect(id("Send message"));
  assert.doesNotMatch(JSON.stringify(facts), /hunter2/);
  assert.match(JSON.stringify(facts), /\(hidden\)/);
});

test("describes links and search boxes", async ({ open }) => {
  const { page, id } = await start(open, "/shop.html");
  const link = await page.inspect(id("Home in a new tab"));
  assert.match(link.link, /\/index\.html$/);
  assert.equal(link.newWindow, true);
  assert.equal((await page.inspect(id("Order form"))).newWindow, false);
  assert.equal((await page.inspect(id("Search"))).field?.kind ?? "search", "search");
});

test("does nothing if the button changed after the check", async ({ open }) => {
  const { page, id, js, said } = await start(open, "/shop.html");
  const checked = await page.inspect(id("Show hours"));
  await js("hours.textContent = 'Buy now'");
  await assert.rejects(page.click(id("Show hours"), checked), /changed just before/);
  assert.equal(await said(), "Nothing yet");
});

test("won't click something that is covered or gone", async ({ open }) => {
  const { page, id, js, said, click } = await start(open, "/shop.html");
  await assert.rejects(click("Behind glass"), /covering/);
  const checked = await page.inspect(id("Show hours"));
  await js("hours.remove()");
  await assert.rejects(page.click(id("Show hours"), checked), /isn't on the page/);
  await assert.rejects(page.inspect("e9999"), /isn't on the page/);
  assert.equal(await said(), "Nothing yet");
});

test("closes an open list or pop-up that covers the button", async ({ open }) => {
  const { click, js, said, type } = await start(open, "/shop.html");
  await type("Find roles", "engineer");
  assert.equal(await js("roles.hidden"), false);
  await click("Run search");
  assert.equal(await said(), "SEARCHED engineer");
  await click("Behind menu");
  assert.equal(await said(), "BEHIND");
});

test("says what is in the way if it won't close", async ({ open }) => {
  const { click, js } = await start(open, "/shop.html");
  await js("menu.innerHTML = '<h2>Cookie notice</h2>'; menu.removeAttribute('aria-label'); addEventListener('keydown', () => setTimeout(() => { menu.hidden = false; }))");
  await assert.rejects(click("Behind menu"), /"Cookie notice" is covering it/);
});

test("presses Enter, and knows what that would do", async ({ open }) => {
  const { page, id, js } = await start(open, "/shop.html");
  await js("roles.remove(); addEventListener('keydown', (event) => { if (event.key === 'Enter') say('ENTER ' + event.target.value); })");
  const facts = await page.inspect(id("Find roles"));
  assert.equal(facts.enter.search, true);
  await page.type(id("Find roles"), "engineer", facts, { enter: true });
  assert.equal(await js("said.textContent"), "ENTER engineer");
  assert.equal((await page.inspect(id("Your name"))).enter.search, false);
  assert.equal((await page.inspect(id("Show hours"))).enter, null);
});

test("scrolls, and says when there is nothing left", async ({ open }) => {
  const { page } = await start(open, "/shop.html");
  assert.equal(await page.scroll("up"), false);
  assert.equal(await page.scroll("down"), true);
  assert.equal(await page.scroll("up"), true);
});

test("opens a page, and says when it can't", async ({ open }) => {
  const { page } = await start(open, "/shop.html");
  assert.equal(await page.open(new URL("/form.html", page.url()).href), true);
  assert.match(page.url(), /form\.html$/);
  assert.equal(await page.open("http://127.0.0.1:1/"), false);
});


test("presses nothing after a stop, and doesn't wait for a page that never finishes", async ({ open }) => {
  const contents = await open("/shop.html");
  const stop = new AbortController();
  const page = createPage(contents, { signal: stop.signal, loadMs: 300 });
  const { elements } = await page.observe();
  const { id } = elements.find(({ name }) => name === "Show hours");
  const facts = await page.inspect(id);
  stop.abort();
  await assert.rejects(page.click(id, facts));
  assert.equal(await contents.executeJavaScript("document.querySelector('#said').textContent"), "Nothing yet");

  const server = require("http").createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.write("<h1>Half a page</h1>" + " ".repeat(2000));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const slow = createPage(contents, { loadMs: 700 });
  assert.equal(await slow.open(`http://127.0.0.1:${server.address().port}/`), true);
  server.closeAllConnections();
  server.close();
});

test("a script form can't pass as a search, and a message in an editor is on the card", async ({ open }) => {
  const contents = await open("/shop.html");
  await contents.executeJavaScript(`document.body.innerHTML =
    '<form><input aria-label="Say something"></form><a href="#">Post it</a><div contenteditable aria-label="Message">Hi Ana</div><button>Send</button>'; 0`);
  const page = createPage(contents);
  const { elements } = await page.observe();
  const look = (name) => page.inspect(elements.find((element) => element.name === name).id);
  assert.equal((await look("Say something")).enter.search, false);
  assert.equal((await look("Post it")).link, null);
  assert.deepEqual((await look("Send")).written, [{ label: "Message", value: "Hi Ana" }]);
});

/** Puts this into the page instead of what is there. */
const fill = (contents, html) => contents.executeJavaScript(`document.body.innerHTML = ${JSON.stringify(html)}; 0`);
async function toolsFor(contents) {
  const page = createPage(contents);
  const { elements, text } = await page.observe();
  const id = (name) => {
    const found = elements.find((element) => element.name === name);
    assert.ok(found, `${name} is among ${elements.map((element) => element.name).join(", ")}`);
    return found.id;
  };
  return {
    page, elements, text, id,
    click: async (name, options) => page.click(id(name), await page.inspect(id(name)), options),
    type: async (name, words) => page.type(id(name), words, await page.inspect(id(name))),
    js: (code) => contents.executeJavaScript(code),
  };
}

test("sets dates, times and sliders, and says what they need", async ({ open }) => {
  const contents = await open("/shop.html");
  await fill(contents, `<input type="date" aria-label="Day"><input type="time" aria-label="At"><input type="range" min="0" max="100" step="10" aria-label="Volume">
    <select aria-label="Country"><option>Albania</option>${"<option>Other</option>".repeat(40)}<option>United States of America</option></select>
    <select multiple aria-label="Colors"><option>Red</option><option>Blue</option><option>Green</option></select><textarea aria-label="Letter"></textarea>`);
  const { type, js } = await toolsFor(contents);
  await type("Day", "2027-01-31");
  await assert.rejects(type("Day", "31 January"), /like 2027-01-31/);
  await type("At", "14:30");
  await type("Volume", "80");
  await assert.rejects(type("Volume", "85"), /slider/);
  await assert.rejects(type("Country", "USA"), /these: United States of America/);
  await type("Colors", "Red, Green");
  await type("Letter", "Hi Ana,\nSee you soon.");
  assert.deepEqual(
    await js("[...document.querySelectorAll('input')].map((field) => field.value).concat(document.querySelectorAll('select')[1].selectedOptions.length, document.querySelector('textarea').value)"),
    ["2027-01-31", "14:30", "80", 2, "Hi Ana,\nSee you soon."],
  );
});

test("a question from the page is answered No, and Yes only when told to", async ({ open }) => {
  const contents = await open("/shop.html");
  await fill(contents, `<button onclick="this.title = confirm('Really delete?')">Delete</button><button onclick="alert('Saved'); this.title = 'after'">Save</button>`);
  const { click, js } = await toolsFor(contents);
  const title = (index) => js(`document.querySelectorAll("button")[${index}].title`);
  assert.deepEqual(await click("Delete"), { text: "Really delete?", isQuestion: true });
  assert.equal(await title(0), "false");
  await js("document.querySelector('button').title = ''");
  await click("Delete", { answerYes: true });
  assert.equal(await title(0), "true");
  assert.deepEqual(await click("Save"), { text: "Saved", isQuestion: false });
  assert.equal(await title(1), "after");
});

test("reads and uses a frame, also one from another site, and a hidden checkbox", async ({ open }) => {
  const http = require("http");
  const html = `<p>We use cookies.</p><button onclick="document.querySelector('p').textContent = 'Bye'">Reject all</button><input aria-label="Mail">`;
  const serve = () =>
    new Promise((resolve) => {
      const server = http.createServer((_request, response) => response.writeHead(200, { "content-type": "text/html" }).end(html));
      server.listen(0, "127.0.0.1", () => resolve(server));
    });
  const other = await serve();
  const contents = await open("/shop.html");
  const frame = (host) => `<iframe style="width:400px;height:150px;border:5px solid;margin:20px" src="http://${host}:${other.address().port}/"></iframe>`;
  for (const host of ["localhost", "127.0.0.1"]) {
    await fill(contents, `<p>Top</p>${frame(host)}<label><input type="checkbox" style="opacity:0;position:absolute;left:-50px">I agree</label>`);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const tools = await toolsFor(contents);
    assert.match(tools.text, /Top[\s\S]*In a frame from[\s\S]*We use cookies/);
    const facts = await tools.page.inspect(tools.id("Mail"));
    assert.match(facts.frame, new RegExp(host));
    await tools.type("Mail", "a@b.example");
    await tools.click("Reject all");
    await tools.click("I agree");
    assert.equal(await tools.js("document.querySelector('input').checked"), true);
    const after = await tools.page.observe();
    assert.match(after.text, /Bye/);
    assert.equal(after.elements.find(({ name }) => name === "Mail").filled, true);
  }
  other.close();
});

test("a picture hides what was typed", async ({ open }) => {
  const contents = await open("/shop.html");
  const page = createPage(contents);
  const before = await page.look();
  await contents.executeJavaScript("document.querySelector('[name=secret]').type = 'text'; document.querySelector('[name=secret]').value = 'hunter2'; 0");
  assert.match(before, /^data:image\/jpeg/);
  assert.notEqual(await page.look(), before);
  assert.equal(await contents.executeJavaScript("document.querySelectorAll('[data-agent-layer]').length"), 0);
});

runTests();
