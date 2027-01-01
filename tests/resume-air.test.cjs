const test = require("node:test");
const assert = require("node:assert/strict");
const { toHtml } = require("../apps/desktop/electron/latex.cjs");

test("a heading never stands on the words above it", () => {
  const html = toHtml(String.raw`\documentclass{article}\begin{document}
\section{Work}
\begin{itemize}\item Built a thing\end{itemize}\vspace{-30pt}
\section{Projects}
Words here
\end{document}`);
  const heading = /<h2[^>]*style="margin-top:([^;]+);[^>]*>[^<]*(?:<[^>]+>)*Projects/.exec(html)?.[1] ?? "";
  assert.match(heading, /max\(2\.\d+pt, /);
});
