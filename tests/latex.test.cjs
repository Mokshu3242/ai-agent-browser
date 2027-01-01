// Checks how résumés in LaTeX are read and laid out, for the templates that people use most.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { change, isLatex, readParts, toHtml, toLatex, toText } = require("../apps/desktop/electron/latex.cjs");

const page = (top, body) => `${top}\n\\begin{document}\n${body}\n\\end{document}\n`;
/** The same person in each template. */
const TEMPLATES = {
  jake: page(
    String.raw`\documentclass[letterpaper,11pt]{article}
\usepackage[hidelinks]{hyperref}
\newcommand{\resumeItem}[1]{\item\small{{#1 \vspace{-2pt}}}}
\newcommand{\resumeSubheading}[4]{\vspace{-2pt}\item\begin{tabular*}{0.97\textwidth}[t]{l@{\extracolsep{\fill}}r}\textbf{#1} & #2 \\ \textit{\small#3} & \textit{\small #4} \\\end{tabular*}\vspace{-7pt}}
\newcommand{\resumeSubHeadingListStart}{\begin{itemize}[leftmargin=0.15in, label={}]}
\newcommand{\resumeSubHeadingListEnd}{\end{itemize}}
\newcommand{\resumeItemListStart}{\begin{itemize}}
\newcommand{\resumeItemListEnd}{\end{itemize}\vspace{-5pt}}`,
    String.raw`\begin{center}\textbf{\Huge \scshape Sam Carter} \\ \small \href{mailto:sam@example.com}{sam@example.com} $|$ Boston\end{center}
\section{Experience}
\resumeSubHeadingListStart
\resumeSubheading{ML Intern}{June 2025 -- Aug 2025}{Northwind}{Boston, MA}
\resumeItemListStart
\resumeItem{Cut costs by 30\% with \textbf{Python} \& Redis}
\resumeItem{Trained three models on 5,000 tickets}
\resumeItemListEnd
\resumeSubHeadingListEnd
\section{Skills}
\begin{itemize}[leftmargin=0.15in, label={}]\small{\item{\textbf{Languages}{: Python, C\#, SQL}}}\end{itemize}`,
  ),
  awesome: page(
    String.raw`\documentclass[11pt, a4paper]{awesome-cv}
\name{Sam}{Carter}
\email{sam@example.com}
\address{Boston}`,
    String.raw`\makecvheader
\cvsection{Experience}
\begin{cventries}
\cventry{ML Intern}{Northwind}{Boston, MA}{June 2025 - Aug 2025}{\begin{cvitems}\item {Cut costs by 30\% with \textbf{Python} \& Redis}\item {Trained three models on 5,000 tickets}\end{cvitems}}
\end{cventries}
\cvsection{Skills}
\begin{cvskills}\cvskill{Languages}{Python, C\#, SQL}\end{cvskills}`,
  ),
  moderncv: page(
    String.raw`\documentclass[11pt,a4paper,sans]{moderncv}
\moderncvstyle{classic}
\moderncvcolor{blue}
\name{Sam}{Carter}
\address{Boston}
\email{sam@example.com}`,
    String.raw`\makecvtitle
\section{Experience}
\cventry{June 2025--Aug 2025}{ML Intern}{Northwind}{Boston, MA}{}{\begin{itemize}\item Cut costs by 30\% with \textbf{Python} \& Redis\item Trained three models on 5,000 tickets\end{itemize}}
\section{Skills}
\cvitem{Languages}{Python, C\#, SQL}`,
  ),
  altacv: page(
    String.raw`\documentclass[10pt,a4paper]{altacv}
\name{Sam Carter}
\personalinfo{\email{sam@example.com}\location{Boston}}`,
    String.raw`\makecvheader
\cvsection{Experience}
\cvevent{ML Intern}{Northwind}{June 2025 -- Aug 2025}{Boston, MA}
\begin{itemize}\item Cut costs by 30\% with \textbf{Python} \& Redis\item Trained three models on 5,000 tickets\end{itemize}
\cvsection{Skills}
Languages: \cvtag{Python}\cvtag{C\#}\cvtag{SQL}`,
  ),
  deedy: page(
    String.raw`\documentclass[]{deedy-resume-openfont}`,
    String.raw`\namesection{Sam}{Carter}{\href{mailto:sam@example.com}{sam@example.com} | Boston}
\section{Experience}
\runsubsection{Northwind}
\descript{| ML Intern}
\location{June 2025 - Aug 2025 | Boston, MA}
\begin{tightemize}\item Cut costs by 30\% with \textbf{Python} \& Redis\item Trained three models on 5,000 tickets\end{tightemize}
\sectionsep
\section{Skills}
Languages: Python \textbullet{} C\# \textbullet{} SQL`,
  ),
  plain: page(
    String.raw`\documentclass{resume}
\name{Sam Carter}
\address{sam@example.com \\ Boston}`,
    String.raw`\begin{rSection}{Experience}
\begin{rSubsection}{Northwind}{June 2025 - Aug 2025}{ML Intern}{Boston, MA}
\item Cut costs by 30\% with \textbf{Python} \& Redis
\item Trained three models on 5,000 tickets
\end{rSubsection}
\end{rSection}
\begin{rSection}{Skills}
Languages: Python, C\#, SQL
\end{rSection}`,
  ),
};
const FACTS = ["Sam", "Carter", "sam@example.com", "Boston", "Experience", "ML Intern", "Northwind", "June 2025", "Aug 2025", "Cut costs by 30%", "Python", "& Redis", "Trained three models on 5,000 tickets", "Skills", "Languages", "C#", "SQL"];
/** What a reader sees of a page. */
const seen = (html) => html.replace(/<(style|script|title)[\s\S]*?<\/\1>/g, "").replace(/<\/?(?:span|b|i|em|strong|a|small|u|code)\b[^>]*>/g, "").replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;|\u00a0/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const flat = (text) => text.replace(/\s+/g, " ").toLowerCase();

for (const [name, tex] of Object.entries(TEMPLATES)) {
  test(`${name}: no word is lost and no code is left`, () => {
    assert.ok(isLatex(tex));
    for (const text of [toText(tex), seen(toHtml(tex))]) {
      for (const fact of FACTS) assert.ok(flat(text).includes(flat(fact)), `${fact} is missing in: ${text}`);
      assert.doesNotMatch(text, /\\[a-zA-Z]|[{}]|\b(?:leftmargin|textwidth|itemize|tabular|vspace)\b|\b-?\d+pt\b/, text);
    }
  });
  test(`${name}: its lines can be read and changed`, () => {
    const { bullets } = readParts(tex);
    const line = bullets.find(({ text }) => /^Trained three/.test(text));
    assert.ok(line, "the line is found");
    const next = change(tex, [{ from: line.from, to: line.to, latex: toLatex("Saved 40% & $5 with a_b #1") }]);
    assert.match(flat(toText(next)), /saved 40% & \$5 with a_b #1/);
    assert.match(seen(toHtml(next)), /Saved 40% & \$5 with a_b #1/);
    assert.doesNotMatch(toText(next), /Trained three/);
    assert.equal(change(tex, []), tex);
  });
}

test("broken code gives a page or a plain message, and never takes long", () => {
  const start = Date.now();
  // It may only say that a part is missing, or that this is too much.
  const works = (tex) => {
    for (const work of [toText, toHtml, readParts, isLatex]) {
      try {
        work(tex);
      } catch (error) {
        assert.match(error.message, /^(?:This isn't a whole LaTeX résumé|I found no text in this LaTeX|This LaTeX is too complicated)/, `${work.name}: ${tex.slice(-120)}`);
      }
    }
  };
  for (const tex of Object.values(TEMPLATES)) {
    for (let part = 1; part < 20; part++) works(tex.slice(0, Math.floor((tex.length * part) / 20)));
    works(tex.replaceAll("}", ""));
    works(tex.replaceAll("{", ""));
    works(tex.replace(/\\end\{[^}]*\}/g, ""));
    works(tex.replace(/\\begin\{[^}]*\}/g, ""));
  }
  works("");
  works("\\");
  works(page("\\documentclass{article}", "{".repeat(5_000)));
  works(page("\\documentclass{article}", "\\begin{itemize}\\item ".repeat(300)));
  works(page("\\documentclass{article}\n\\newcommand{\\a}{\\a\\a}\\newcommand{\\b}{\\c}\\newcommand{\\c}{\\b x}", "\\a \\b"));
  assert.ok(Date.now() - start < 20_000, `${Date.now() - start} ms`);
});

test("words can't become HTML", () => {
  const html = toHtml(page("\\documentclass{article}", String.raw`\section{<img src=x onerror=alert(1)>} <script>alert(1)</script> \textbf{<b onclick="x">} \textcolor{red;"><script>}{x} \href{https://example.com/"onmouseover="x}{a "quoted" \& <i>link</i>}`), `</title><script>x</script>`);
  assert.doesNotMatch(html, /<script>|<img src=x|<b onclick|<i>link/i);
  assert.doesNotMatch(html.replace(/"[^"]*"/g, '""'), /<[^>]*\son\w+\s*=/i);
  assert.match(html, /&lt;script/);
});

test("only links to pages, mail and phones stay links", () => {
  const links = ["https://example.com/a", "http://example.com/b", "mailto:sam@example.com", "tel:+15550100", "javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", " javascript:x", "data:text/html,x", "file:///etc/passwd", "vbscript:x"];
  const html = toHtml(page("\\documentclass{article}", links.map((link, index) => `\\href{${link}}{word${index}}`).join(" ")));
  const targets = [...html.matchAll(/href="([^"]*)"/g)].map(([, link]) => link);
  assert.deepEqual(targets.filter((link) => !/^(?:https?:\/\/|mailto:|tel:)/.test(link)), []);
  for (const link of links.slice(0, 4)) assert.ok(targets.includes(link), link);
  for (const index of links.keys()) assert.match(html, new RegExp(`word${index}`));
});
