// Runs the tests. "npm test" needs only Node. "npm run test:pages" opens real
// pages from the local test site in Electron, so it needs a screen.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const PAGE_TEST = /^(actions|observe|.*-page)\.test\.cjs$/;
const files = fs.readdirSync(__dirname).filter((name) => name.endsWith(".test.cjs")).sort();
const root = path.join(__dirname, "..");
const run = (program, input) => spawnSync(program, input, { cwd: root, stdio: "inherit" }).status === 0;

let isFine = true;
if (process.argv.includes("--pages")) {
  const electron = require("electron");
  // GitHub's Linux machines don't let Electron use its sandbox. These are only our own pages.
  const extra = process.env.CI && process.platform === "linux" ? ["--no-sandbox"] : [];
  for (const name of files.filter((item) => PAGE_TEST.test(item))) {
    console.log(`\n${name}`);
    isFine = run(electron, [...extra, path.join("tests", name)]) && isFine;
  }
} else {
  isFine = run(process.execPath, ["--test", ...files.filter((item) => !PAGE_TEST.test(item)).map((name) => path.join("tests", name))]);
}
process.exit(isFine ? 0 : 1);
