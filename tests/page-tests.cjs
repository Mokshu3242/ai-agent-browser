// Runs tests against the local test site in a real Electron page.
const { app, BrowserWindow, WebContentsView } = require("electron");
const { startSite } = require("./site-server.cjs");

const tests = [];
const test = (name, run) => tests.push([name, run]);

function runTests() {
  app.whenReady().then(async () => {
    const server = await startSite(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    let failed = 0;

    const window = new BrowserWindow({ width: 1000, height: 700 });
    for (const [name, run] of tests) {
      const view = new WebContentsView({ webPreferences: { sandbox: true } });
      window.contentView.addChildView(view);
      view.setBounds({ x: 0, y: 0, width: 1000, height: 700 });
      const open = async (path) => {
        await view.webContents.loadURL(origin + path);
        return view.webContents;
      };

      try {
        await run({ open });
        console.log(`ok    ${name}`);
      } catch (error) {
        failed += 1;
        console.log(`FAIL  ${name}\n${error.stack}`);
      }
      window.contentView.removeChildView(view);
      view.webContents.close();
    }

    console.log(failed ? `${failed} of ${tests.length} failed` : `All ${tests.length} passed`);
    app.exit(failed ? 1 : 0);
  });
}

module.exports = { runTests, test };
