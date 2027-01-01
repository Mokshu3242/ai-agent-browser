import { useId, useRef, useState } from "react";
import type { DatabaseEntry, GitHubProject, JobsData, ProjectLines } from "../../api";
import { act, many } from "./act";
import { Fold, Problem } from "./about-parts";

const SECTIONS = ["Experience", "Projects", "Research", "Organizations", "Achievements", "Certifications", "Education"];
type Undo = { text: string; back: () => Promise<string> };
type Tell = (undo: Undo) => void;

/** A text that is being written. Escape closes it, and so does a save that worked. */
function Write({ label, start = "", rows = 2, hint = "", button = "Save", most = 20_000, onSave, onClose }: { label: string; start?: string; rows?: number; most?: number; hint?: string; button?: string; onSave: (text: string) => Promise<string>; onClose: () => void }) {
  const [text, setText] = useState(start);
  const [error, setError] = useState("");
  return (
    <form
      className="c g8 db-write"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      onSubmit={async (event) => {
        event.preventDefault();
        const problem = await onSave(text);
        setError(problem);
        if (!problem) onClose();
      }}
    >
      <textarea autoFocus className="field raised" rows={Math.max(rows, Math.min(10, 1 + Math.ceil(text.length / 100)))} value={text} maxLength={most} aria-label={label} placeholder={hint} onChange={(event) => setText(event.target.value)} />
      <div className="r g8">
        <button className="btn agent small" disabled={!text.trim()}>
          {button}
        </button>
        <button type="button" className="btn line small" onClick={onClose}>
          Cancel
        </button>
      </div>
      <Problem text={error} />
    </form>
  );
}

function Line({ entry, text, isWay = false, onGone }: { entry: DatabaseEntry; text: string; isWay?: boolean; onGone: Tell }) {
  const [isOpen, setOpen] = useState(false);
  const [error, setError] = useState("");
  if (isOpen) return <Write label={`Change this line of ${entry.name}`} start={text} onSave={(next) => act("set-line", entry.id, text, next)} onClose={() => setOpen(false)} />;
  const remove = async () => {
    const problem = await act("set-line", entry.id, text, "");
    setError(problem);
    if (!problem) onGone({ text: `Removed "${text.slice(0, 60)}${text.length > 60 ? "..." : ""}"`, back: () => act("add-lines", entry.id, text) });
  };
  return (
    <div className="c">
      <div className="r g8 db-line">
        <span className={isWay ? "f sm mute" : "f"}>
          {text}
          {entry.github.includes(text) && <span className="sm mute"> (from GitHub)</span>}
        </span>
        <button className="btn line small" aria-label={`Edit: ${text}`} onClick={() => setOpen(true)}>
          Edit
        </button>
        <button className="btn line small" aria-label={`Remove: ${text}`} onClick={() => void remove()}>
          Remove
        </button>
      </div>
      <Problem text={error} />
    </div>
  );
}

const EXAMPLE = `## Projects
### Recipe Finder | May 2025 | Hackathon, Boston | github.com/you/recipe-finder
- Built a search over 5,000 recipes with Python and FastAPI
- Added login with one-time codes

Skills: Python, FastAPI`;
const EMPTY = { name: "", section: "Projects", dates: "", at: "", link: "" };
/** The name, dates and place of an entry. Without one, it makes a new one. */
function EntryForm({ entry, sections, onClose }: { entry?: DatabaseEntry; sections: string[]; onClose: () => void }) {
  const [given, setGiven] = useState(entry ? { name: entry.name, section: entry.section, dates: entry.dates, at: entry.at, link: entry.link } : EMPTY);
  const [error, setError] = useState("");
  const list = useId();
  const field = (key: keyof typeof EMPTY, label: string, hint = "") => (
    <label className="about-field">
      <span className="sm mute">{label}</span>
      <input className="field raised" autoFocus={key === "name"} value={given[key]} maxLength={200} placeholder={hint} list={key === "section" ? list : undefined} onChange={(event) => setGiven({ ...given, [key]: event.target.value })} />
    </label>
  );
  return (
    <form
      className="about-panel"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      onSubmit={async (event) => {
        event.preventDefault();
        const problem = await act("set-entry", entry?.id ?? "", given);
        setError(problem);
        if (!problem) onClose();
      }}
    >
      <div className="about-fields">
        {field("name", "Name", "A project, a job, an award")}
        {field("section", "Kind")}
        {field("dates", "Dates", "Jun 2025 - Aug 2025")}
        {field("at", "Where", "Company, school or place")}
        {field("link", "GitHub link", "github.com/you/project")}
      </div>
      <datalist id={list}>
        {[...new Set([...sections, ...SECTIONS])].map((section) => (
          <option key={section} value={section} />
        ))}
      </datalist>
      <div className="r g8 gap16">
        <button className="btn agent small" disabled={!given.name.trim()}>
          {entry ? "Save" : "Add"}
        </button>
        <button type="button" className="btn line small" onClick={onClose}>
          Cancel
        </button>
      </div>
      <Problem text={error} />
    </form>
  );
}

function Entry({ entry, sections, onGone, onRead }: { entry: DatabaseEntry; sections: string[]; onGone: Tell; onRead: (link: string) => void }) {
  const [open, setOpen] = useState<"" | "details" | "lines">("");
  const [error, setError] = useState("");
  const remove = async () => {
    const problem = await act("hide-entry", entry.id, true);
    setError(problem);
    if (!problem) onGone({ text: `Removed ${entry.name}`, back: () => act("hide-entry", entry.id, false) });
  };
  const title = (
    <span className="c about-entry-name">
      <span>
        <span className="b">{entry.name}</span>
        {entry.dates && <span className="mute"> {entry.dates}</span>}
      </span>
      {entry.at && <span className="sm mute">{entry.at}</span>}
    </span>
  );
  return (
    <Fold className="about-entry" title={title} side={entry.lines.length === 0 ? "No lines yet" : many(entry.lines.length, "line")}>
      <ul className="about-lines">
        {entry.lines.map(([first, ...others]) => (
          <li key={first}>
            <Line entry={entry} text={first} onGone={onGone} />
            {others.length > 0 && (
              <ul className="about-ways" aria-label="Other ways you put it">
                {others.map((way) => (
                  <li key={way}>
                    <Line entry={entry} text={way} isWay onGone={onGone} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {open === "lines" && <Write label={`New lines for ${entry.name}`} rows={4} button="Add" hint="Everything you did there, one thing on each line. The more, the better it can pick for a job." onSave={(text) => act("add-lines", entry.id, text)} onClose={() => setOpen("")} />}
      {open === "details" && <EntryForm entry={entry} sections={sections} onClose={() => setOpen("")} />}
      {open === "" && (
        <div className="r g8 wrap db-tools">
          <button className="btn agent small" onClick={() => setOpen("lines")}>
            Add lines
          </button>
          {entry.link && (
            <button className="btn line small" onClick={() => onRead(entry.link)}>
              Find more on GitHub
            </button>
          )}
          <button className="btn line small" onClick={() => setOpen("details")}>
            Edit name and dates
          </button>
          <button className="btn line small" onClick={() => void remove()}>
            Remove
          </button>
        </div>
      )}
      <Problem text={error} />
    </Fold>
  );
}

function Skills({ skills, onGone }: { skills: string[]; onGone: Tell }) {
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const show = (skill: string | null) => {
    setOpen(skill);
    setText(skill ?? "");
    setError("");
  };
  const save = async (next: string) => {
    if (next.trim() === open) return show(null);
    const problem = await act("set-skill", open ?? "", next);
    if (problem) return setError(problem);
    if (open && !next) onGone({ text: `Removed ${open}`, back: () => act("set-skill", "", open) });
    show(null);
  };
  return (
    <div className="about-group">
      <h3>Skills</h3>
      {skills.length > 0 && <p className="sm mute">Click one to change or remove it.</p>}
      <ul className="about-skills">
        {skills.map((skill) => (
          <li key={skill}>
            <button className="about-skill" aria-expanded={open === skill} aria-label={`Change ${skill}`} onClick={() => show(open === skill ? null : skill)}>
              {skill}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="r g8 gap8 wrap"
        onKeyDown={(event) => event.key === "Escape" && show(null)}
        onSubmit={(event) => {
          event.preventDefault();
          void save(text);
        }}
      >
        <input className="field raised f" value={text} maxLength={400} aria-label={open ? `New name for ${open}` : "New skills"} placeholder="Add skills, with commas between them" onChange={(event) => setText(event.target.value)} />
        <button className="btn agent small" disabled={!text.trim()}>
          {open ? "Save" : "Add"}
        </button>
        {open && (
          <>
            <button type="button" className="btn line small" onClick={() => void save("")}>
              Remove
            </button>
            <button type="button" className="btn line small" onClick={() => show(null)}>
              Cancel
            </button>
          </>
        )}
      </form>
      <Problem text={error} />
    </div>
  );
}

/** What a project says about itself. The user picks what is true about their part. */
function Picker({ project, onClose }: { project: ProjectLines; onClose: (added: string) => void }) {
  const [off, setOff] = useState<string[]>([]);
  const [error, setError] = useState("");
  const lines = project.lines.filter((line) => !off.includes(line));
  if (project.lines.length === 0) {
    return (
      <p className="mute gap8" role="status">
        Everything I found about {project.name} is in your database already.
      </p>
    );
  }
  return (
    <form
      className="about-panel"
      onSubmit={async (event) => {
        event.preventDefault();
        const problem = await act("add-project", { ...project, lines });
        setError(problem);
        if (!problem) onClose(`Added ${many(lines.length, "line")} to ${project.name}.`);
      }}
    >
      <p className="b">{project.name}</p>
      <p className="sm mute">Keep only what you did yourself. You can change the words later.</p>
      {project.note && <p className="sm mute">{project.note}</p>}
      {project.lines.map((line) => (
        <label key={line} className="r g8 db-pick">
          <input type="checkbox" checked={!off.includes(line)} onChange={(event) => setOff(event.target.checked ? off.filter((other) => other !== line) : [...off, line])} />
          <span>{line}</span>
        </label>
      ))}
      <div className="r g8 gap8">
        <button className="btn agent small" disabled={lines.length === 0}>
          Add {many(lines.length, "line")}
        </button>
        <button type="button" className="btn line small" onClick={() => onClose("")}>
          Cancel
        </button>
      </div>
      <Problem text={error} />
    </form>
  );
}

/** Everything about the user's work, each thing once. All of it can be changed here. */
export function Database({ data }: { data: JobsData }) {
  const { entries, skills } = data.library;
  const sections = [...new Set(entries.map(({ section }) => section))];
  const [open, setOpen] = useState<"" | "new" | "many">("");
  const [undo, setUndo] = useState<Undo | null>(null);
  const [said, setSaid] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [account, setAccount] = useState<string | null>(null);
  const [projects, setProjects] = useState<GitHubProject[] | null>(null);
  const [reading, setReading] = useState("");
  const [found, setFound] = useState<ProjectLines | null>(null);
  const github = useRef<HTMLDivElement>(null);
  // Without an account in their details, the one that most of their projects are from.
  const owners = entries.flatMap(({ link }) => /github\.com\/([\w-]+)\//i.exec(link)?.[1] ?? []);
  const mostly = owners.toSorted((a, b) => owners.filter((one) => one === b).length - owners.filter((one) => one === a).length)[0];
  const owner = account ?? (data.person.github || mostly || "");
  const lines = entries.reduce((all, entry) => all + entry.lines.length, 0);

  const ask = async (name: string, input: string) => {
    setReading(input);
    setError("");
    setSaid("");
    setFound(null);
    const answer = await window.browserAPI.doJobs(name, input);
    setReading("");
    setError(answer.error ?? "");
    return answer.error ? null : answer.done;
  };
  const read = async (link: string) => {
    requestAnimationFrame(() => github.current?.scrollIntoView({ block: "nearest" }));
    const project = (await ask("read-project", link)) as ProjectLines | null;
    if (project) setFound(project);
    requestAnimationFrame(() => github.current?.scrollIntoView({ block: "nearest" }));
  };
  const [isNew, setIsNew] = useState(false);
  const addMany = async (text: string) => {
    const answer = await window.browserAPI.doJobs("add-text", text, isNew);
    if (answer.error) return answer.error;
    const added = answer.done as { entries: number; lines: number; skills: number };
    setUndo(null);
    setSaid("");
    setIsNew(false);
    setNote(isNew ? "Done. The entries you pasted now have only the lines from your text." : `Added ${many(added.entries, "entry", "entries")}, ${many(added.lines, "line")} and ${many(added.skills, "skill")}.`);
    return "";
  };
  const copyAll = async () => {
    const answer = await window.browserAPI.doJobs("database-text");
    if (!answer.error) await window.browserAPI.copyText(answer.done as string);
    setNote(answer.error ?? "Copied. You can paste it anywhere, change it, and add it here again.");
  };
  const look = async () => {
    // A link with two names after github.com is one project.
    if (/github\.com\/[\w.-]+\/[\w.-]+/i.test(owner)) return read(owner);
    const list = (await ask("list-projects", owner)) as GitHubProject[] | null;
    if (list) setProjects(list);
  };
  const tell: Tell = (next) => {
    setSaid("");
    setUndo(next);
  };

  return (
    <section className="box">
      {entries.length === 0 && <p className="mute db-empty">Your database is empty. Paste the Overleaf code of a résumé above, and your work shows up here. Or open it and add things by hand.</p>}
      <Fold title={<h2>Your database</h2>} side={`${many(entries.length, "entry", "entries")}, ${many(lines, "line")}, ${many(skills.length, "skill")}`}>
        <p className="mute gap8">
          Everything you did, with all the details. A résumé only has room for a few lines, so for each job I pick the ones that fit it best from here. Add as much as you like. A change here also goes into the résumés I make from now on.
        </p>
        <div className="r g8 wrap gap16">
          {open === "" && (
            <>
              <button className="btn agent small" onClick={() => setOpen("new")}>
                Add a job, project or anything else
              </button>
              <button className="btn line small" onClick={() => setOpen("many")}>
                Paste many at once
              </button>
              {entries.length > 0 && (
                <button className="btn line small" onClick={() => void copyAll()}>
                  Copy all
                </button>
              )}
            </>
          )}
        </div>
        {open === "new" && <EntryForm sections={sections} onClose={() => setOpen("")} />}
        {open === "many" && (
          <div className="gap8">
            <p className="sm mute">Write it like the example. {isNew ? "The entries in your text lose their old lines. All other entries stay as they are." : "What you have already stays, and only gets the lines that are new."}</p>
            <label className="r g8 sm gap8">
              <input type="checkbox" checked={isNew} onChange={(event) => setIsNew(event.target.checked)} />
              Replace the old lines of these entries
            </label>
            <Write label="Many entries at once" rows={9} most={200_000} button="Add all" hint={EXAMPLE} onSave={addMany} onClose={() => setOpen("")} />
          </div>
        )}
        <p className="sm ok-text" role="status">
          {note}
        </p>

        <div ref={github} className="about-group">
          <h3>From GitHub</h3>
          <p className="sm mute">I read what your public projects say about themselves, and you pick the lines. GitHub only sees the name of the account.</p>
          <form
            className="r g8 gap8"
            onSubmit={(event) => {
              event.preventDefault();
              void look();
            }}
          >
            <input className="field raised f" value={owner} maxLength={300} aria-label="Your GitHub account, or the link to one project" placeholder="Your GitHub name, or the link to one project" onChange={(event) => setAccount(event.target.value)} />
            <button className="btn agent small" disabled={!owner.trim() || reading !== ""}>
              Find projects
            </button>
          </form>
          <div role="status">
            {reading && <p className="sm mute gap8">Reading {reading.replace(/^https?:\/\/(www\.)?github\.com\//, "")}. This can take a minute.</p>}
            {said && <p className="sm ok-text gap8">{said}</p>}
          </div>
          <Problem text={error} />
          {found && (
            <Picker
              key={found.link}
              project={found}
              onClose={(text) => {
                setFound(null);
                setSaid(text);
              }}
            />
          )}
          {projects && (
            <div className="db-projects">
              {projects.length === 0 && <p className="sm mute">There are no public projects in this account.</p>}
              {projects.map((project) => (
                <div key={project.url} className="r g8 row">
                  <span className="f c">
                    <span>
                      <span className="b">{project.name}</span>
                      {project.language && <span className="sm mute"> {project.language}</span>}
                    </span>
                    {(project.about || project.entry) && <span className="sm mute">{project.entry ? `In your database as ${project.entry}` : project.about}</span>}
                  </span>
                  <button className="btn line small" disabled={reading !== ""} aria-label={`Read ${project.name}`} onClick={() => void read(project.url)}>
                    Read
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {sections.map((section) => (
          <div key={section} className="about-group">
            <h3>{section || "Other"}</h3>
            {entries.filter((entry) => entry.section === section).map((entry) => (
              <Entry key={entry.id} entry={entry} sections={sections} onGone={tell} onRead={(link) => void read(link)} />
            ))}
          </div>
        ))}
        <Skills skills={skills} onGone={tell} />
        <div role="status">
          {undo && (
            <p className="r g8 sm db-undo">
              <span className="f">{undo.text}</span>
              <button
                className="btn line small"
                onClick={async () => {
                  const problem = await undo.back();
                  setError(problem);
                  setUndo(null);
                }}
              >
                Undo
              </button>
              <button className="btn line small" onClick={() => setUndo(null)}>
                OK
              </button>
            </p>
          )}
        </div>
      </Fold>
    </section>
  );
}
