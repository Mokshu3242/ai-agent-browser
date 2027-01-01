// Reads and fills in practice copies of the forms of Ashby, Lever and Greenhouse.
// Needs a real page: electron tests/form-page.test.cjs
const assert = require("assert/strict");
const path = require("path");
const { app, BrowserWindow } = require("electron");
const { createForm } = require("../apps/desktop/electron/form.cjs");
const { pickOption } = require("../apps/desktop/electron/answers.cjs");
const { runTests, test } = require("./page-tests.cjs");

const RESUME = path.join(__dirname, "site", "resume.pdf");
const GREENHOUSE = "/apply-greenhouse.html?embed=1";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The person is somewhere else in the app, so the page itself doesn't have the focus. */
let elsewhere = null;
async function lookAway() {
  elsewhere ??= new BrowserWindow({ width: 200, height: 100 });
  elsewhere.focus();
  elsewhere.webContents.focus();
  await wait(150);
}
app.on("before-quit", () => elsewhere?.destroy());

async function start(open, url) {
  const contents = await open(url);
  await lookAway();
  assert.equal(await contents.executeJavaScript("document.hasFocus()"), false);
  const form = createForm(contents);
  /** Runs code in the page, or in its frame. */
  const js = (code) => (contents.mainFrame.frames[0] ?? contents.mainFrame).executeJavaScript(code);
  const find = async (label) => {
    const found = (await form.read()).filter((question) => question.label.startsWith(label));
    assert.equal(found.length, 1, `"${label}" is there once`);
    return found[0];
  };
  /** Answers the way apply.cjs does it. */
  async function answer(label, value) {
    const { key, kind, options } = await find(label);
    if (kind === "check") return form.pick(key, value ? [0] : []);
    if (options.length > 0) return form.pick(key, [value].flat().map((item) => options.indexOf(item)));
    if (kind === "list") return (await form.choose(key, value, (names, part = value) => pickOption(names, part))).picked;
    return form.type(key, value, kind);
  }
  const valueOf = async (label) => (await find(label)).value;
  return { contents, form, js, find, answer, valueOf };
}

/** One line for each question: the label, the kind, * for required, and the choices. */
const lines = (questions) => questions.map(({ label, kind, required, options }) => `${label} | ${kind}${required ? "*" : ""}${options.length > 0 ? ` | ${options.join(" / ")}` : ""}`);

test("Ashby: reads every question once", async ({ open }) => {
  const { form, find } = await start(open, "/apply-ashby.html");
  const questions = await form.read();
  assert.deepEqual(lines(questions), [
    "Autofill from resume | file",
    "Name | text*",
    "Email | email*",
    "Resume | file*",
    "Phone Number | tel*",
    "Location | list*",
    "Are you legally authorized to work in the United States? | choice* | Yes / No",
    "Will you now or in the future require visa sponsorship? | choice* | Yes / No",
    "LinkedIn Profile | text",
    "When can you start? | date",
    "Why do you want to work at Northwind Labs? | long*",
    "How many years of Python experience do you have? | number*",
    "Which office do you prefer? | choice* | San Francisco / New York / Remote (US)",
    "Which of these have you used? | several | PyTorch / JAX / TensorFlow",
    "How did you hear about us? | list",
    "I agree to the privacy policy | check*",
    "Gender | choice | Male / Female / Decline to self-identify",
  ]);
  assert.ok(questions.every(({ value, problem, secret }) => value === "" && problem === "" && !secret));
  assert.equal((await find("Will you now")).hint, "For example H-1B or OPT.");
});

test("Ashby: the page reads the file, draws itself anew, and takes every answer", async ({ open }) => {
  const { form, js, find, answer, valueOf } = await start(open, "/apply-ashby.html");
  const old = await js("document.querySelector('[id^=_systemfield_name]').id");
  await form.attach((await find("Resume")).key, RESUME);
  assert.notEqual(await js("document.querySelector('[id^=_systemfield_name]').id"), old);
  assert.equal(await valueOf("Resume"), "resume.pdf");
  assert.equal(await valueOf("Autofill"), "");
  assert.equal(await valueOf("Name"), "SAM CARTER");

  assert.equal(await answer("Name", "Sam Carter"), "Sam Carter");
  assert.equal(await answer("Phone", "(512) 555-0100"), "(512) 555-0100");
  assert.equal(await answer("Location", "Austin, TX"), "Austin, Texas, United States");
  await answer("Are you legally", "Yes");
  await answer("Will you now", "Yes");
  await answer("Will you now", "No");
  assert.equal(await answer("When can", "2027-06-01"), "06/01/2027");
  await answer("Why", "I like small teams.\nAnd hard problems.");
  assert.equal(await answer("How many", "3"), "3");
  await answer("Which office", "New York");
  await answer("Which of these", ["PyTorch", "TensorFlow"]);
  await answer("Which of these", ["PyTorch", "JAX"]);
  assert.equal(await answer("How did", "linkedin"), "LinkedIn");
  assert.equal(await answer("How did", "Job board"), "Job board");
  await answer("I agree", true);

  const known = { "Will you now": "No", "Which office": "New York", "Which of these": "PyTorch, JAX", "How did": "Job board", "I agree": "Yes", Gender: "" };
  for (const [label, value] of Object.entries(known)) assert.equal(await valueOf(label), value);
  const [send] = (await form.ways()).send;
  assert.ok(await form.press(send.text));
  assert.deepEqual(await js("window.sent"), {
    _systemfield_name: "Sam Carter", _systemfield_email: "sam@example.com", _systemfield_resume: "resume.pdf", phone: "(512) 555-0100", _systemfield_location: "Austin, Texas, United States",
    authorized: true, sponsor: false, linkedin: "", start: "06/01/2027", why: "I like small teams.\nAnd hard problems.", years: "3", office: "New York", tools: ["PyTorch", "JAX"], source: "Job board", agree: true, gender: "",
  });
  assert.match((await form.state()).sent, /application was successfully submitted/i);
});

test("Ashby: finds the questions that the page complains about at the top", async ({ open }) => {
  const { form, answer } = await start(open, "/apply-ashby.html");
  await answer("Name", "Sam Carter");
  await form.press("Submit Application");
  await wait(100);
  const wrong = (await form.read()).filter(({ problem }) => problem);
  assert.equal(wrong.length, 10);
  assert.ok(!wrong.some(({ label }) => label === "Name"));
  assert.equal(wrong.find(({ label }) => label === "Phone Number").problem, "Missing entry for required field: Phone Number");
});

test("Lever: reads every question once, without the trap for robots", async ({ open }) => {
  const { form } = await start(open, "/apply-lever.html");
  assert.deepEqual(lines(await form.read()), [
    "Resume/CV | file*",
    "Full name | text*",
    "Email | email*",
    "Phone | text*",
    "Current location | list",
    "Current company | text",
    "LinkedIn URL | text*",
    "GitHub URL | text",
    "Are you legally authorized to work in the United States? | choice* | Yes / No",
    "Will you need visa sponsorship, now or later? | choice* | Yes / No",
    "Which languages do you use every week? | several* | Python / C++, C or Rust / TypeScript",
    "What is your highest level of education? | select* | High school / Bachelor's degree / Master's degree / PhD",
    "What is the project you are most proud of? | long*",
    "When do you graduate? | text",
    "Additional information | long",
    "Gender | select | Male / Female / Decline to self-identify",
    "Veteran status | select | I am a veteran / I am not a veteran / Decline to self-identify",
    "Northwind Labs may contact me about future job opportunities. | check",
  ]);
});

test("Lever: takes every answer, and says what is missing", async ({ open }) => {
  const { form, js, find, answer, valueOf } = await start(open, "/apply-lever.html");
  await form.attach((await find("Resume")).key, RESUME);
  assert.equal(await valueOf("Resume"), "resume.pdf");
  assert.equal(await valueOf("Full name"), "Sam Carter Resume");
  assert.equal(await answer("Full name", "Sam Carter"), "Sam Carter");
  await answer("Phone", "512-555-0100");
  assert.equal(await answer("Current location", "Austin, TX"), "Austin, TX, USA");
  await answer("LinkedIn", "https://linkedin.com/in/example");
  await answer("Are you legally", "Yes");
  await answer("Will you need", "No");
  await answer("Which languages", ["Python", "C++, C or Rust"]);
  await answer("What is your highest", "Master's degree");
  assert.equal(await valueOf("Which languages"), "Python, C++, C or Rust");
  assert.equal(await valueOf("What is your highest"), "Master's degree");

  const [send] = (await form.ways()).send;
  await form.press(send.text);
  const wrong = (await form.read()).filter(({ problem }) => problem);
  assert.deepEqual(wrong.map(({ label }) => label), ["What is the project you are most proud of?"]);
  await answer("What is the project", "A search engine for my notes.");
  assert.equal(await valueOf("Current location"), "Austin, TX, USA");
  await form.press(send.text);
  const sent = await js("window.sent");
  assert.equal(sent.selectedLocation, '{"name":"Austin, TX, USA"}');
  assert.equal(sent["cards[b2][field0]"], "Python; C++, C or Rust");
  assert.equal(sent["cards[b2][field1]"], "Master's degree");
  assert.equal(sent.website_url, "");
  assert.match((await form.state()).sent, /application submitted|thank you/i);
});

test("Lever: a place that isn't in the list is refused", async ({ open }) => {
  const { answer, valueOf } = await start(open, "/apply-lever.html");
  assert.equal(await answer("Current location", "Atlantis"), null);
  assert.equal(await valueOf("Current location"), "");
  assert.equal(await answer("Current location", "Austin, NY"), null);
});

const QUESTIONS = [
  "First Name | text*",
  "Last Name | text*",
  "Preferred First Name | text",
  "Email | text*",
  "Country | list*",
  "Phone | tel*",
  "Location (City) | list*",
  "Resume/CV | file*",
  "Cover Letter | file",
  "School | list*",
  "Degree | list*",
  "Discipline | list",
  "End date month | list",
  "End date year | number",
  "LinkedIn Profile | text",
  "Why Northwind Labs? | long*",
  "Are you legally authorized to work in the United States? | list*",
  "Will you now or in the future require sponsorship for employment visa status (e.g. H-1B)? | list*",
  "Which areas interest you? | several* | Training / Inference / Developer tools",
  "Which clouds have you used? | list",
  'By selecting "I agree", you confirm that your answers are true. | list*',
  "Gender | list",
  "Are you Hispanic/Latino? | list",
  "Veteran Status | list",
  "Disability Status | list",
];
// On its own page, and in a frame from another site on the page of the company.
for (const [name, url] of [["Greenhouse", GREENHOUSE], ["Greenhouse in a frame", "/apply-greenhouse.html"]]) {
  test(`${name}: reads and answers every question`, async ({ open }) => {
    const { form, js, find, answer, valueOf } = await start(open, url);
    assert.deepEqual(lines(await form.read()), QUESTIONS);
    assert.match(form.url(), /embed=1$/);

    assert.equal(await answer("First Name", "Sam"), "Sam");
    await answer("Last Name", "Carter");
    await answer("Email", "sam@example.com");
    assert.equal(await answer("Country", "United States"), "United States +1");
    assert.equal(await valueOf("Country"), "+1");
    await answer("Phone", "512-555-0100");
    assert.equal(await answer("Location", "Austin, TX"), "Austin, Texas, United States");
    await form.attach((await find("Resume")).key, RESUME);
    assert.equal(await valueOf("Resume"), "resume.pdf");
    assert.equal(await valueOf("Cover Letter"), "");
    assert.equal(await answer("School", "University of Texas - Austin"), "University of Texas - Austin");
    assert.equal(await answer("Degree", "Master's degree"), "Master's Degree");
    await answer("End date month", "May");
    assert.equal(await answer("End date year", "2027"), "2027");
    await answer("Why Northwind", "The tools are good.");
    assert.equal(await answer("Are you legally", "Yes"), "Yes");
    assert.equal(await answer("Are you legally", "No"), "No");
    assert.equal(await answer("Will you now", "No"), "No");
    await answer("Which areas", ["Inference"]);
    assert.equal(await answer("Which clouds", "AWS, Azure"), "AWS, Azure");
    assert.equal(await valueOf("Which clouds"), "AWS, Azure");
    assert.deepEqual(await form.look((await find("Gender")).key), ["Male", "Female", "Decline To Self Identify"]);
    assert.equal(await valueOf("Gender"), "");

    const [send] = (await form.ways()).send;
    await form.press(send.text);
    const wrong = (await form.read()).filter(({ problem }) => problem);
    assert.deepEqual(wrong.map(({ label, problem }) => [label, problem]), [[QUESTIONS[20].split(" | ")[0], "This field is required."]]);
    assert.equal(wrong[0].hint, "");
    assert.equal(await answer("By selecting", "I agree"), "I agree");
    assert.equal((await find("By selecting")).problem, "");
    await answer("Are you Hispanic", "No");
    assert.equal(await valueOf("Please identify your race"), "");

    await form.press(send.text);
    const sent = await js("window.sent");
    assert.equal(sent.country, "United States +1");
    assert.equal(sent.question_3, "No");
    assert.deepEqual(sent.question_5, ["Inference"]);
    assert.deepEqual(sent.question_6, ["AWS", "Azure"]);
    assert.equal(sent.resume, "resume.pdf");
    assert.match((await form.state()).sent, /^thank you for applying/i);
  });
}

test("Greenhouse: a choice with a comma in it is one choice", async ({ open }) => {
  const { answer, valueOf } = await start(open, GREENHOUSE);
  assert.equal(await answer("Which clouds", "None, or my own servers"), "None, or my own servers");
  assert.equal(await valueOf("Which clouds"), "None, or my own servers");
});

test("Greenhouse: a choice that isn't there is refused, with the choices", async ({ open }) => {
  const { form, find, valueOf } = await start(open, GREENHOUSE);
  const { key } = await find("Degree");
  const { picked, names } = await form.choose(key, "Bootcamp", (found) => pickOption(found, "Bootcamp"));
  assert.equal(picked, null);
  assert.equal(names.length, 6);
  assert.equal(await valueOf("Degree"), "");
});

const TRAPS = {
  "thousands of questions": "for (let i = 0; i < 6000; i++) main.insertAdjacentHTML('beforeend', `<p>Question ${i}<input name=q${i}><input type=radio name=r${i}> A<input type=radio name=r${i}> B</p>`)",
  "thousands of fields side by side": "main.innerHTML = '<label>Name</label><input>' + '<input>'.repeat(20000)",
  "labels without an end": "main.innerHTML = '<label>Name <input></label><label id=l>x</label><div><p>Resume</p><input type=file></div>'; l.textContent = 'a'.repeat(3e6); main.children[2].append('b'.repeat(3e6))",
  "a label of many pieces": "main.innerHTML = '<label>Name <input>' + '<b>word </b><i>*</i>'.repeat(60000) + '</label>'",
  "boxes in boxes": "let at = main; for (let i = 0; i < 1500; i++) at = at.appendChild(document.createElement('div')); at.innerHTML = 'Name <input>'",
  "a list with very many choices": "main.innerHTML = '<label>Name <select>' + '<option>choice</option>'.repeat(100000) + '</select></label>'",
};
for (const [name, code] of Object.entries(TRAPS)) {
  test(`A page can't hold it up with ${name}`, async ({ open }) => {
    const { form, js } = await start(open, "/big.html");
    await js(`document.body.innerHTML = '<main id=main></main>'; ${code}; 0`);
    const before = Date.now();
    const questions = await form.read();
    await form.ways();
    await form.state();
    const took = Date.now() - before;
    console.log(`      ${took} ms, ${questions.length} questions`);
    assert.ok(questions.length > 0 && questions.length <= 400);
    assert.ok(took < 5_000);
    assert.ok(JSON.stringify(questions).length < 1_000_000);
  });
}

test("Fields with the names of page parts, and labels that look like code, are only text", async ({ open }) => {
  const { form, js, answer } = await start(open, "/big.html");
  await js("document.body.innerHTML = '<form><label for=a>First name</label><input id=a><label for=b>Number of children</label><input id=b name=children><input name=parentElement placeholder=Parent><input name=childNodes placeholder=Nodes><label for=c></label><input id=c></form>'; document.querySelector('[for=c]').textContent = `\"); alert(1) // <img src=x onerror=window.bad=1>`; 0");
  assert.deepEqual((await form.read()).map(({ label }) => label).slice(0, 2), ["First name", "Number of children"]);
  assert.equal(await answer('"); alert(1)', "fine"), "fine");
  assert.equal(await js("typeof window.bad"), "undefined");
});

test("A field that a person can't see is left alone", async ({ open }) => {
  const { form, js } = await start(open, "/apply-ashby.html");
  await js(`document.body.innerHTML = '<label>Name <input></label><div style="height:0;overflow:hidden"><label>Phone <input></label></div><div style="position:relative;width:200px;height:60px;overflow:hidden"><label style="position:absolute;left:900px">Home address <input></label></div><label>Le\\u202evel <input></label>'`);
  assert.deepEqual((await form.read()).map(({ label }) => label), ["Name", "Level"]);
});

test("Nothing goes to another site that the page moved to after it was read", async ({ open }) => {
  const { contents, form, find, js } = await start(open, "/apply-ashby.html");
  const [name, resume] = [await find("Name"), await find("Resume")];
  await contents.loadURL(contents.getURL().replace("127.0.0.1", "localhost"));
  await assert.rejects(form.type(name.key, "Sam Carter"), /another site/);
  await assert.rejects(form.attach(resume.key, RESUME), /another site/);
  await assert.rejects(form.press("Submit Application"), /another site/);
  assert.equal(await js("[...document.querySelectorAll('input')].some((field) => field.files?.length > 0 || field.value === 'Sam Carter')"), false);
  // Once it is read again, the person can be asked about the new site.
  await form.read();
  assert.equal(await form.type(name.key, "Sam Carter"), "Sam Carter");
});

runTests();
