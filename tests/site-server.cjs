// A small local website for trying out and testing the page reader.
// Run "npm run test-site", then open localhost:4000 in the app.
const fs = require("fs");
const http = require("http");
const path = require("path");

const pages = new Set(
  fs.readdirSync(path.join(__dirname, "site")).filter((name) => name.endsWith(".html")),
);

function startSite(port) {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const name = pathname === "/" ? "index.html" : pathname.slice(1);
    const found = pages.has(name);

    response.writeHead(found ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    response.end(found ? fs.readFileSync(path.join(__dirname, "site", name)) : "Not found");
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

module.exports = { startSite };

if (require.main === module) {
  startSite(4000).then(() => console.log("Test site: http://localhost:4000"));
}
