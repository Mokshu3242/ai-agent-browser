// Opens a page of a company without following it to another address by itself, so that
// each address can be checked first. The fetch of Electron can't do that.

const { Readable } = require("stream");

const NO_BODY = [204, 205, 304];

/**
 * @param {typeof import("electron").net.request} request
 * @returns {(url: string, options?: { headers?: object, signal?: AbortSignal }) => Promise<Response>} A redirect comes back as it is, with its `location`.
 */
const createPageFetch = (request) => (url, { headers = {}, signal } = {}) =>
  new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const work = request({ url, redirect: "manual", credentials: "omit" });
    signal?.addEventListener("abort", () => {
      reject(signal.reason);
      work.abort();
    }, { once: true });
    for (const [name, value] of Object.entries(headers)) work.setHeader(name, value);
    work.on("redirect", (status, _method, location) => {
      resolve(new Response(null, { status, headers: { location } }));
      work.abort();
    });
    work.on("response", (answer) => {
      const isEmpty = NO_BODY.includes(answer.statusCode);
      resolve(new Response(isEmpty ? null : Readable.toWeb(answer), { status: answer.statusCode }));
    });
    work.on("error", reject);
    work.end();
  });

module.exports = { createPageFetch };
