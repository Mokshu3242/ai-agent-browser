// For forms that the user opens themselves: sees that a page wants a résumé, and puts the
// one for that job in when they press the button. Nothing goes to a page before that.

const { findResumeSpot } = require("./apply.cjs");
const { createForm } = require("./form.cjs");
const { offLimits, parseUrl } = require("./policy.cjs");

const JOBISH = /job|career|appl(y|ication)|recruit|hiring|talent|vacanc|position|greenhouse|lever\.co|ashby|workday|icims|smartrecruiters|workable|breezy|bamboohr|jobvite|taleo/i;
const LOOK_MS = 3_000;

/** Runs in the page, and only answers yes or no: is there an empty place for a résumé? */
function hasEmptySpot() {
  const wanted = /resume|résumé|\bcv\b|curriculum vitae/i;
  const inputs = [];
  const collect = (root, depth) => {
    inputs.push(...root.querySelectorAll('input[type="file"]'));
    if (depth < 4) for (const item of root.querySelectorAll("*")) if (item.shadowRoot) collect(item.shadowRoot, depth + 1);
  };
  collect(document, 0);
  return inputs.some((input) => {
    if (input.files.length > 0 || input.disabled) return false;
    let text = [input.id, input.name, input.getAttribute("aria-label"), ...[...(input.labels ?? [])].map((label) => label.textContent)].join(" ").replace(/[_-]/g, " ");
    let home = input.parentElement;
    for (let i = 0; i < 4 && home && home.textContent.length < 400; i++, home = home.parentElement) text += ` ${home.textContent}`;
    return wanted.test(text);
  });
}

const isPossible = (url) => parseUrl(url) !== null && !offLimits(url);

/** Whether the page in front, or a form inside it, still wants a résumé. */
async function wantsResume(contents, isKnownJob) {
  if (contents.isDestroyed() || contents.isLoadingMainFrame() || !isPossible(contents.getURL())) return false;
  const frames = contents.mainFrame.framesInSubtree.filter((frame) => frame === contents.mainFrame || isPossible(frame.url)).slice(0, 12);
  if (!isKnownJob && !frames.some(({ url }) => JOBISH.test(url))) return false;
  const answers = await Promise.all(frames.map((frame) => Promise.race([frame.executeJavaScript(`(${hasEmptySpot})()`), new Promise((resolve) => setTimeout(resolve, 1_500, false))]).catch(() => false)));
  return answers.includes(true);
}

/** Puts the file into the place for the résumé. Returns the site that got it. */
async function putResume(contents, file) {
  if (!isPossible(contents.getURL())) throw new Error(offLimits(contents.getURL()) ?? "This isn't a normal web page.");
  const form = createForm(contents);
  const spot = findResumeSpot(await form.read());
  if (!spot) throw new Error("I can't find the place for a résumé on this page. Open the form first.");
  if (offLimits(form.url())) throw new Error(offLimits(form.url()));
  await form.attach(spot.key, file.path);
  return new URL(form.url()).host.replace(/^www\./, "");
}

module.exports = { putResume, wantsResume, LOOK_MS };
