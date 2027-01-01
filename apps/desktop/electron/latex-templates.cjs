// The commands of well-known résumé classes, such as Awesome-CV, moderncv, AltaCV and
// Deedy. Their class files aren't in the code that people paste, so what they look like
// is written here, in the LaTeX that latex.cjs knows.

/** For any résumé that uses these commands and doesn't make them itself. */
const COMMANDS = String.raw`
\newcommand{\cvsection}[2][]{\section{#2}}
\newcommand{\cvsubsection}[1]{\subsection{#1}}
\newcommand{\cvitem}[3][]{\begin{minipage}{0.17\textwidth}\raggedleft #2\end{minipage}\hfill\begin{minipage}{0.805\textwidth}#3\end{minipage}}
\newcommand{\cvline}[2]{\cvitem{#1}{#2}}
\newcommand{\cvitemwithcomment}[3]{\cvitem{#1}{\textbf{#2} \hfill \textit{#3}}}
\newcommand{\cvlanguage}[3]{\cvitemwithcomment{#1}{#2}{#3}}
\newcommand{\cvdoubleitem}[4]{\begin{minipage}{0.17\textwidth}\raggedleft #1\end{minipage}\hfill\begin{minipage}{0.31\textwidth}#2\end{minipage}\hfill\begin{minipage}{0.17\textwidth}\raggedleft #3\end{minipage}\hfill\begin{minipage}{0.31\textwidth}#4\end{minipage}}
\newcommand{\cvcomputer}[4]{\cvdoubleitem{#1}{#2}{#3}{#4}}
\newcommand{\cvlistitem}[2][]{\begin{itemize}[nosep,leftmargin=0.22\textwidth]\item #2\end{itemize}}
\newcommand{\cvlistdoubleitem}[3][]{\begin{minipage}{0.17\textwidth}\end{minipage}\hfill\begin{minipage}{0.39\textwidth}\textbullet\ #2\end{minipage}\hfill\begin{minipage}{0.39\textwidth}\textbullet\ #3\end{minipage}}
\newcommand{\cvcolumn}[3][]{\par\textbf{#2}\par #3\par}
\newcommand{\cvhonor}[4]{\begin{minipage}{0.12\textwidth}\raggedleft #4\end{minipage}\hfill\begin{minipage}{0.6\textwidth}\textbf{#1}\ifstrempty{#2}{}{, #2}\end{minipage}\hfill\begin{minipage}{0.24\textwidth}\raggedleft\textit{#3}\end{minipage}}
\newcommand{\cvevent}[4]{\par\textbf{\large #1}\par\textbf{#2}\par{\small #3 \hfill #4}\par}
\newcommand{\cvachievement}[3]{\par #1 \textbf{#2}\par #3\par}
\newcommand{\cvtag}[1]{#1\quad{}}
\newcommand{\cvproject}[4]{\cvevent{#1}{#2}{#3}{#4}}
\newcommand{\cvref}[4]{\par\textbf{#1}\par #2\par #3\par #4\par}
\newcommand{\divider}{\par\smallskip}
\newcommand{\namesection}[3]{\begin{center}{\Huge #1 \textbf{#2}}\\[4pt] #3\end{center}}
\newcommand{\runsubsection}[1]{\par{\large\textbf{#1}} }
\newcommand{\descript}[1]{{\textsc{#1}}\par}
\newcommand{\sectionsep}{\par\vspace{6pt}}
\newenvironment{rSection}[1]{\section{#1}}{}
\newenvironment{rSubsection}[4]{\par\textbf{#1} \hfill #2\par\textit{#3} \hfill \textit{#4}\begin{itemize}[nosep]}{\end{itemize}}
\newcommand{\lettersection}[1]{\section{#1}}
`;
/** The same name stands for something else in each class. */
const ENTRY_OF_SIX = String.raw`\newcommand{\cventry}[7][]{\cvitem{#2}{\textbf{#3}\ifstrempty{#4}{}{, \textit{#4}}\ifstrempty{#5}{}{, #5}\ifstrempty{#6}{}{, #6}\par{\small #7}}}`;
const ENTRY_OF_FIVE = String.raw`\newcommand{\cventry}[5]{\par\vspace{3pt}\textbf{#2} \hfill \textit{#3}\par{\small\textsc{#1} \hfill \textit{#4}}\par #5\par}`;
const SKILL = String.raw`\newcommand{\cvskill}[2]{\begin{minipage}{0.17\textwidth}\raggedleft\textbf{#1}\end{minipage}\hfill\begin{minipage}{0.805\textwidth}#2\end{minipage}}`;
const RATED_SKILL = String.raw`\newcommand{\cvskill}[2]{\par #1 \hfill #2\par}`;
const PLACE = String.raw`\newcommand{\location}[1]{\par{\small\textit{#1}}\par}`;

/** Which argument names the job or the project. */
const TITLE_AT = { cventry: 1, cvevent: 0, cvproject: 0, runsubsection: 0, rSubsection: 0 };

/** What is typed at the start and shown by \makecvtitle and the like. */
const FIELDS = ["name", "firstname", "familyname", "lastname", "position", "tagline", "title", "address", "location", "mobile", "phone", "email", "mail", "mailaddress", "homepage", "website", "github", "gitlab", "linkedin", "twitter", "stackoverflow", "googlescholar", "kaggle", "medium", "orcid", "skype", "xing", "social", "extrainfo", "NewInfoField", "printinfo", "quote", "personalinfo", "photo", "photoL", "photoR"];
const HEADER = /\\(makecvheader|makecvtitle|makecvhead)(?![a-zA-Z])/;
const SITES = { github: "github.com/", gitlab: "gitlab.com/", linkedin: "linkedin.com/in/", twitter: "twitter.com/", kaggle: "kaggle.com/", medium: "medium.com/@", orcid: "orcid.org/", xing: "xing.com/profile/" };

/** One way to reach the person, as LaTeX. */
function contact(name, kind, [value = "", shown = ""]) {
  const site = SITES[name === "social" ? kind : name];
  const isWhole = /^\s*(https?:|www\.)|\//.test(value);
  if (site) return `\\faIcon{${name === "social" ? kind : name}}~\\href{${isWhole ? "" : site}${value.trim()}}{${shown || value}}`;
  if (/^(email|mail)$/.test(name)) return `\\faEnvelope~\\href{mailto:${value.trim()}}{${value}}`;
  if (/^(homepage|website)$/.test(name)) return `\\faGlobe~\\href{${value.trim()}}{${value}}`;
  if (/^(mobile|phone)$/.test(name)) return `\\faPhone~${value}`;
  if (/^(address|location|mailaddress)$/.test(name)) return [value, shown].filter(Boolean).join(", ").replace(/\\\\(\[[^\]]*\])?/g, ", ");
  return `${shown || value}`;
}

/** The top of the page. `found` has the fields in their order: { name, kind, args }. */
function headerOf(found, className) {
  const all = (...names) => found.filter(({ name }) => names.includes(name));
  const words = (...names) => all(...names).map(({ args }) => args.join(" ")).join(" ");
  const names = [words("name", "firstname"), words("familyname", "lastname")].join(" ").trim();
  const roles = words("position", "tagline", "title").trim();
  const quote = words("quote").trim();
  const ways = found
    .filter(({ name }) => !/^(name|firstname|familyname|lastname|position|tagline|title|quote|personalinfo|photo[LR]?)$/.test(name))
    .map(({ name, kind, args }) => contact(name, kind, args))
    .filter((way) => way.trim());
  const isLeft = className === "moderncv" || className === "altacv";
  const lines = [`{\\Huge\\textbf{${names}}}`, roles && `{\\large ${roles}}`, ways.length > 0 && `{\\small ${ways.join(" \\textbar\\ ")}}`, quote && `\\textit{${quote}}`].filter(Boolean);
  return `\\begin{${isLeft ? "flushleft" : "center"}}${lines.join("\\\\[3pt] ")}\\end{${isLeft ? "flushleft" : "center"}}`;
}

/** The commands for this class. `entrySize` is how many groups follow its first \cventry. */
function commandsFor(className, entrySize) {
  const isAltaCv = className === "altacv";
  return [COMMANDS, entrySize > 5 || (className === "moderncv" && entrySize !== 5) ? ENTRY_OF_SIX : ENTRY_OF_FIVE, isAltaCv ? RATED_SKILL : SKILL, PLACE].join("\n");
}

/** How these classes look: the letters, and the titles of the sections. */
const LOOKS = {
  "awesome-cv": { sans: true, title: { size: 6, rule: true, bold: true } },
  moderncv: { sans: true, title: { size: 6, rule: true, bold: false, color: "#3873b3" } },
  altacv: { sans: true, title: { size: 6, rule: true, bold: true } },
  "deedy-resume-openfont": { sans: true, title: { size: 6, caps: true, bold: false } },
  "deedy-resume": { sans: true, title: { size: 6, caps: true, bold: false } },
  resume: { title: { size: 4, rule: true, bold: true, caps: true } },
};

module.exports = { FIELDS, HEADER, LOOKS, TITLE_AT, commandsFor, headerOf };
