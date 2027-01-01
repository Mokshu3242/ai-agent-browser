// Prints a page that the app wrote itself, such as a résumé, to a PDF. The page can't
// run anything or load anything, and nobody sees the window.

const { BrowserWindow } = require("electron");
const { randomUUID } = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");

/** A4 in the dots of a screen. */
const SHEET = [794, 1123];

/** Makes a long page fit on one sheet, up to a point. Returns how full the sheet is. */
function fit(least) {
  const main = document.querySelector("main");
  const room = Number(main.dataset.room);
  const set = (name, value) => document.documentElement.style.setProperty(name, value);
  const height = () => main.getBoundingClientRect().height;
  const search = (name, from, to) => {
    // The least change that is enough.
    for (let i = 0; i < 12; i++) {
      const half = (from + to) / 2;
      set(name, half);
      if (height() <= room) to = half;
      else from = half;
    }
    set(name, to);
  };
  return document.fonts.ready.then(() => {
    // A sheet that the user filled by hand is a little over too.
    if (height() > room) {
      set("--tight", 1);
      if (height() <= room) search("--tight", 0, 1);
      else set("--letters", 0.92);
      // Slightly smaller letters look better than lines that touch.
      if (height() > room) set("--squeeze", least);
      else if (document.documentElement.style.getPropertyValue("--letters")) search("--letters", 1, 0.92);
      if (document.documentElement.style.getPropertyValue("--squeeze")) {
        if (height() <= room) search("--squeeze", 1, least);
      }
    }
    return height() / room;
  });
}

/** @returns {Promise<{ pdf: Buffer, pages: number, picture: string }>} */
async function printPdf(html) {
  const file = path.join(os.tmpdir(), `page-${randomUUID()}.html`);
  fs.writeFileSync(file, html, { mode: 0o600 });
  const window = new BrowserWindow({
    show: false,
    width: SHEET[0],
    height: SHEET[1],
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: `print-${randomUUID()}` },
  });
  try {
    const page = pathToFileURL(file).href;
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.session.webRequest.onBeforeRequest(({ url }, answer) => answer({ cancel: url !== page && !url.startsWith("data:") }));
    await window.loadURL(page);
    await window.webContents.executeJavaScriptInIsolatedWorld(998, [{ code: `(${fit})(0.35)` }]);
    const pdf = await window.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false, generateTaggedPDF: true });
    // A picture of the first sheet, to show in the app. Windows never makes a window higher
    // than the screen, so on a laptop a picture of the window would miss the end of the page.
    const { debugger: view } = window.webContents;
    view.attach("1.3");
    const shot = view
      .sendCommand("Emulation.setDeviceMetricsOverride", { width: SHEET[0], height: SHEET[1], deviceScaleFactor: 1.5, mobile: false })
      .then(() => view.sendCommand("Page.captureScreenshot", { format: "jpeg", quality: 85, captureBeyondViewport: true, clip: { x: 0, y: 0, width: SHEET[0], height: SHEET[1], scale: 1 } }));
    const { data: picture = "" } = await Promise.race([shot.catch(() => ({})), new Promise((resolve) => setTimeout(resolve, 5_000, {}))]);
    return { pdf, pages: (pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length, picture: picture && `data:image/jpeg;base64,${picture}` };
  } finally {
    if (!window.isDestroyed()) window.destroy();
    fs.rmSync(file, { force: true });
  }
}

module.exports = { printPdf };
