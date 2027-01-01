// The résumé goes into a form that the person opened, only into the right place.
// Needs a real page: electron tests/offer-page.test.cjs
const assert = require("assert/strict");
const path = require("path");
const { putResume, wantsResume } = require("../apps/desktop/electron/resume-offer.cjs");
const { runTests, test } = require("./page-tests.cjs");

/** The page is asked again and again in the app too, because forms come up late. */
async function wants(contents, isKnown) {
  for (let i = 0; i < 15; i++) {
    if (await wantsResume(contents, isKnown)) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}
const FILE = { path: path.join(__dirname, "site", "resume.pdf"), name: "resume.pdf" };
for (const page of ["/apply-ashby.html", "/apply-lever.html", "/apply-greenhouse.html?embed=1", "/apply-greenhouse.html"]) {
  test(`${page} wants a résumé until it has one`, async ({ open }) => {
    const contents = await open(page);
    assert.equal(await wants(contents, false), true);
    await putResume(contents, FILE);
    const frames = contents.mainFrame.framesInSubtree;
    const names = await Promise.all(frames.map((frame) => frame.executeJavaScript(`document.documentElement.innerText + [...document.querySelectorAll("input[type=file]")].flatMap((input) => [...input.files].map((file) => file.name)).join()`)));
    assert.match(names.join(), /resume\.pdf/);
  });
}
test("other pages don't", async ({ open }) => {
  const contents = await open("/form.html");
  assert.equal(await wants(contents, true), false);
  await assert.rejects(putResume(contents, FILE), /can't find the place/);
});
runTests();
