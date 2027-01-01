// One user of Chromium's debugger per page at a time. The page reader and the
// agent's actions both need it, and only one can be attached.

const queues = new WeakMap();

/**
 * Runs `work` with a function that sends debugger commands to the page.
 * @template T
 * @param {Electron.WebContents} contents
 * @param {number} timeoutMs
 * @param {(send: (method: string, params?: object, sessionId?: string) => Promise<any>) => Promise<T>} work
 * @returns {Promise<T>}
 */
function withDebugger(contents, timeoutMs, work) {
  const before = queues.get(contents) ?? Promise.resolve();
  const result = before.then(async () => {
    if (contents.isDestroyed()) throw new Error("The page was closed.");
    const { debugger: cdp } = contents;
    let timer;
    try {
      cdp.attach("1.3");
      const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("The page took too long to read.")), timeoutMs);
      });
      return await Promise.race([
        work((method, params, sessionId) => cdp.sendCommand(method, params, sessionId)),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
      // Detaching also cancels anything still waiting on a stuck page.
      if (!contents.isDestroyed() && cdp.isAttached()) cdp.detach();
    }
  });
  queues.set(contents, result.catch(() => {}));
  return result;
}

module.exports = { withDebugger };
