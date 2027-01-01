import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { AboutField, JobsData, Resume, SavedAnswer } from "../../api";
import { Icon } from "../../icons";
import { Switch } from "../../ui";
import "./about.css";
import { act, many } from "./act";
import { Database } from "./Database";
import { Problem } from "./about-parts";

const hasCode = (text: string) => /\\documentclass|\\begin\s*\{document\}/.test(text);

/** Keeps what is typed, and saves it when the user leaves the field or the screen. */
function useDraft(saved: string, save: (text: string) => Promise<string>) {
  const [draft, setDraft] = useState<string | null>(null);
  const [state, setState] = useState<"" | "saved" | "typing">("");
  const [error, setError] = useState("");
  // What was typed is in the data now.
  if (draft !== null && state === "saved" && draft === saved) setDraft(null);

  const commit = async (text: string | null = draft) => {
    if (text === null || state === "saved") return;
    const next = text.trim();
    if (next === saved) {
      setDraft(null);
      setState("");
      return;
    }
    setDraft(next);
    const problem = await save(next);
    setError(problem);
    setState(problem ? "" : "saved");
  };
  const leave = useEffectEvent(() => {
    if (draft !== null && state === "typing" && draft.trim() !== saved) void save(draft.trim());
  });
  useEffect(() => () => leave(), []);
  useEffect(() => {
    if (state !== "saved") return;
    const timer = setTimeout(() => setState(""), 2_500);
    return () => clearTimeout(timer);
  }, [state]);

  return {
    value: draft ?? saved,
    isSaved: state === "saved",
    error,
    commit,
    type: (text: string) => {
      setDraft(text);
      setState("typing");
    },
  };
}

function Label({ id, text, isSaved }: { id: string; text: string; isSaved: boolean }) {
  return (
    <span className="about-label sm">
      <label className="mute" htmlFor={id}>
        {text}
      </label>
      <span className="ok-text" role="status">
        {isSaved ? "Saved" : ""}
      </span>
    </span>
  );
}

function TextField(props: { label: string; value: string; hint?: string; type?: string; rows?: number; most?: number; empty?: boolean; onSave: (text: string) => Promise<string> }) {
  const id = useId();
  const draft = useDraft(props.value, props.onSave);
  const isOdd = props.type === "email" && props.value !== "" && !/^\S+@\S+\.\S+$/.test(props.value);
  const shared = {
    id,
    className: "field raised",
    value: draft.value,
    placeholder: props.hint,
    maxLength: props.most ?? 2_000,
    "data-empty": props.empty || undefined,
    "aria-describedby": isOdd ? `${id}-note` : undefined,
    onBlur: () => void draft.commit(),
  };
  return (
    <div className={props.rows ? "about-field wide" : "about-field"}>
      <Label id={id} text={props.label} isSaved={draft.isSaved} />
      {props.rows ? (
        <textarea {...shared} rows={props.rows} onChange={(event) => draft.type(event.target.value)} />
      ) : (
        <input
          {...shared}
          inputMode={props.type as "email" | undefined}
          spellCheck={false}
          onChange={(event) => draft.type(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && void draft.commit()}
        />
      )}
      {isOdd && (
        <span id={`${id}-note`} className="sm ask-text">
          This doesn't look like an e-mail address.
        </span>
      )}
      <Problem text={draft.error} />
    </div>
  );
}

/** A question with a few fixed answers. Pressing the one that is on takes it off again. */
function ChoiceField({ field, value, onSave }: { field: AboutField; value: string; onSave: (text: string) => Promise<string> }) {
  const id = useId();
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError] = useState("");
  const options = field.options ?? [];
  const pick = async (next: string) => {
    const problem = await onSave(next);
    setError(problem);
    setIsSaved(!problem);
  };
  useEffect(() => {
    if (!isSaved) return;
    const timer = setTimeout(() => setIsSaved(false), 2_500);
    return () => clearTimeout(timer);
  }, [isSaved, value]);
  // The chat or an older version may have put in something else.
  const all = value && !options.includes(value) ? [...options, value] : options;
  return (
    <div className="about-field">
      <span className="about-label sm">
        <label className="mute" id={`${id}-label`} htmlFor={all.length > 4 ? id : undefined}>
          {field.label}
        </label>
        <span className="ok-text" role="status">
          {isSaved ? "Saved" : ""}
        </span>
      </span>
      {all.length > 4 ? (
        <span className="select filled">
          <select id={id} value={value} data-empty={!value || undefined} onChange={(event) => void pick(event.target.value)}>
            <option value="">Not said yet</option>
            {all.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
          <Icon name="chevron-down" size={15} />
        </span>
      ) : (
        <div className="r wrap g8" role="group" aria-labelledby={`${id}-label`}>
          {all.map((option, index) => (
            <button
              key={option}
              className={value === option ? "pill on" : "pill"}
              aria-pressed={value === option}
              data-empty={(!value && index === 0) || undefined}
              onClick={() => void pick(value === option ? "" : option)}
            >
              {value === option && <Icon name="check" size={14} />}
              {option}
            </button>
          ))}
        </div>
      )}
      <Problem text={error} />
    </div>
  );
}

function Wishes({ data }: { data: JobsData }) {
  const { wishes } = data;
  const save = (change: Partial<JobsData["wishes"]>) => act("set-about", { wishes: change });
  return (
    <section className="box">
      <h2>The job you want</h2>
      <div className="about-fields">
        <TextField label="Kind of job" value={wishes.titles} most={300} hint="Machine learning engineer" onSave={(titles) => save({ titles })} />
        <TextField label="Places" value={wishes.places} most={300} hint="New York, Boston" onSave={(places) => save({ places })} />
        <TextField label="Leave out" value={wishes.skip} most={300} hint="senior, manager" onSave={(skip) => save({ skip })} />
      </div>
      <div className="r wrap g16 gap16">
        <span className="r g8">
          <Switch label="Remote jobs too" on={wishes.remote} onChange={(remote) => void save({ remote })} />
          <span>Remote jobs too</span>
        </span>
        <span className="r g8">
          <Switch label="Look every day by itself" on={wishes.daily} onChange={(daily) => void save({ daily })} />
          <span>Look every day by itself</span>
        </span>
      </div>
    </section>
  );
}

/** Asks for the code of a résumé. */
function CodeBox(props: { label: string; start: string; name?: string; save: string; note?: string; onSave: (text: string, name: string) => Promise<string>; onClose: () => void }) {
  const [text, setText] = useState(props.start);
  const [name, setName] = useState(props.name ?? "");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const submit = async () => {
    setIsBusy(true);
    const problem = await props.onSave(text, name);
    setIsBusy(false);
    setError(problem);
    if (!problem) props.onClose();
  };
  const isCode = hasCode(text);
  const missesFiles = isCode && /^[^%\n]*\\(input|include|subfile)\s*\{(?!glyphtounicode)/m.test(text);
  return (
    <form
      className="about-panel c g8"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => event.key === "Escape" && text === props.start && props.onClose()}
    >
      {props.name !== undefined && (
        <input className="field raised" value={name} aria-label="Name of this résumé" placeholder="A name for it, such as AI jobs" maxLength={60} onChange={(event) => setName(event.target.value)} />
      )}
      <textarea
        autoFocus
        className="field raised about-code"
        rows={14}
        value={text}
        spellCheck={false}
        aria-label={props.label}
        placeholder={"\\documentclass{article}\n\nIn Overleaf, open main.tex, press Ctrl+A and Ctrl+C. Then press Ctrl+V here."}
        onChange={(event) => {
          setText(event.target.value);
          setError("");
        }}
      />
      <div role="status" className="sm">
        {text.trim() !== "" && !isCode && <p className="ask-text">This isn't LaTeX code, so it is kept as plain words. Then it can't be changed for a job.</p>}
        {missesFiles && <p className="ask-text">This code uses other files, with \input or \include. Paste what is in them here too, or their part is missing.</p>}
      </div>
      {props.note && <p className="sm mute">{props.note}</p>}
      <Problem text={error} />
      <div className="r g8">
        <button className="btn agent small" disabled={isBusy || !text.trim() || text === props.start}>
          {props.save}
        </button>
        <button type="button" className="btn line small" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ResumeRow({ resume, onSay, onGone }: { resume: Resume; onSay: (text: string) => void; onGone: () => void }) {
  const [open, setOpen] = useState<"" | "code" | "words" | "name" | "remove">("");
  const [name, setName] = useState(resume.name);
  const [error, setError] = useState("");
  const row = useRef<HTMLDivElement>(null);
  const opened = useRef("");
  /** Goes back to the button that opened it. */
  const close = (from: string) => {
    opened.current = from;
    setOpen("");
    setError("");
  };
  useEffect(() => {
    if (open || !opened.current) return;
    row.current?.querySelector<HTMLElement>(`[data-opens="${opened.current}"]`)?.focus();
    opened.current = "";
  }, [open]);
  const opener = (what: typeof open, text: string) => (
    <button className="btn line small" data-opens={what} aria-expanded={open === what} aria-label={`${text}: ${resume.name}`} onClick={() => setOpen(open === what ? "" : what)}>
      {text}
    </button>
  );
  const rename = async () => {
    const problem = name.trim() === resume.name ? "" : await act("change-resume", resume.id, { name });
    setError(problem);
    if (!problem) close("name");
  };
  const remove = async () => {
    const problem = await act("remove-resume", resume.id);
    if (problem) return setError(problem);
    onSay(`Removed ${resume.name}.`);
    onGone();
  };
  const replace = async (text: string) => {
    const problem = await act("change-resume", resume.id, { text });
    if (!problem) onSay(`Saved ${resume.name}.`);
    return problem;
  };
  const escape = (from: string) => (event: KeyboardEvent) => event.key === "Escape" && close(from);

  return (
    <div ref={row}>
      <div className="row wrap">
        <Icon name="file-text" size={18} />
        {open === "name" ? (
          <form
            className="r g8 f"
            onKeyDown={escape("name")}
            onSubmit={(event) => {
              event.preventDefault();
              void rename();
            }}
          >
            <input autoFocus className="field raised f" value={name} maxLength={60} aria-label={`New name for ${resume.name}`} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} />
            <button className="btn small" disabled={!name.trim()}>
              Save
            </button>
            <button type="button" className="btn line small" onClick={() => close("name")}>
              Cancel
            </button>
          </form>
        ) : (
          <>
            <div className="c f">
              <span className="b">{resume.name}</span>
              {resume.tex ? (
                <span className="sm ok-text">Has its code{resume.hasPdf ? " and a PDF" : ""}. It can be changed to fit a job.</span>
              ) : (
                <span className="sm mute">{resume.hasPdf ? "Only a PDF, and a PDF can't be edited." : "Only words, without a layout."} Add its Overleaf code to fit it to a job.</span>
              )}
            </div>
            <div className="r wrap g8">
              {resume.tex ? opener("code", "Code") : opener("code", "Add code")}
              {!resume.tex && opener("words", "Words")}
              {resume.hasPdf && (
                <button className="btn line small" aria-label={`Save the PDF: ${resume.name}`} onClick={() => void window.browserAPI.savePdf(resume.id).then((result) => setError(result.error ?? ""))}>
                  Save PDF
                </button>
              )}
              <button
                className="btn line small"
                data-opens="name"
                aria-label={`Rename: ${resume.name}`}
                onClick={() => {
                  setName(resume.name);
                  setOpen("name");
                }}
              >
                Rename
              </button>
              {opener("remove", "Remove")}
            </div>
          </>
        )}
      </div>
      {open === "remove" && (
        <div className="about-panel r wrap g8" role="group" aria-label={`Remove ${resume.name}?`} onKeyDown={escape("remove")}>
          <span className="f">Remove {resume.name} from this laptop? This can't be undone.</span>
          <button className="btn small" onClick={() => void remove()}>
            Yes, remove it
          </button>
          <button autoFocus className="btn line small" onClick={() => close("remove")}>
            Keep it
          </button>
        </div>
      )}
      {open === "code" && (
        <CodeBox
          label={`Code of ${resume.name}`}
          start={resume.tex}
          save={resume.tex ? "Save the code" : "Add the code"}
          note={resume.hasPdf ? "The PDF you added goes away then, because it may say something else than the new code." : ""}
          onSave={replace}
          onClose={() => close("code")}
        />
      )}
      {open === "words" && (
        <div className="about-panel" onKeyDown={escape("words")}>
          <p className="sm mute">This is what was read from it. If words are missing here, paste them or the code instead.</p>
          <p className="read-text gap8" tabIndex={0} aria-label={`Words of ${resume.name}`}>
            {resume.text}
          </p>
        </div>
      )}
      <Problem text={error} />
    </div>
  );
}

function Resumes({ data }: { data: JobsData }) {
  const [isPasting, setIsPasting] = useState(false);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const adder = useRef<HTMLButtonElement>(null);
  const paster = useRef<HTMLButtonElement>(null);
  const { resumes } = data;
  const withCode = resumes.filter(({ tex }) => tex).length;
  const addFiles = async () => {
    setSaid("");
    const result = await window.browserAPI.pickResume();
    setError(result.error ?? "");
    const added = (await window.browserAPI.getJobs()).resumes.length - resumes.length;
    if (added > 0) setSaid(`Added ${many(added, "résumé")}.`);
  };
  return (
    <section className="box">
      <div className="r sb g16">
        <h2>Your résumés</h2>
        {resumes.length > 0 && (
          <span className="mute">
            {many(resumes.length, "résumé")}, {withCode} with code
          </span>
        )}
      </div>
      <p className="mute">
        {resumes.length === 0
          ? "Start here. Add every résumé you have, and paste the Overleaf code if you use it. For each job, it picks the best one and fits it."
          : "Add every version you have. For each job, it picks the best one and only uses what your résumés say."}
      </p>
      {resumes.length > 0 && (
        <div className="gap8">
          {resumes.map((resume) => (
            <ResumeRow key={resume.id} resume={resume} onSay={setSaid} onGone={() => adder.current?.focus()} />
          ))}
        </div>
      )}
      {isPasting ? (
        <div className="gap16">
          <CodeBox
            label="Overleaf code"
            start=""
            name=""
            save="Add this résumé"
            onSave={async (text, name) => {
              const problem = (await window.browserAPI.setResume(text, name)).error ?? "";
              if (!problem) setSaid("Added your résumé.");
              return problem;
            }}
            onClose={() => {
              setIsPasting(false);
              requestAnimationFrame(() => paster.current?.focus());
            }}
          />
        </div>
      ) : (
        <div className="r wrap g8 gap16">
          <button ref={adder} className={resumes.length === 0 ? "btn agent" : "btn"} onClick={() => void addFiles()}>
            <Icon name="plus" size={16} />
            Add files
          </button>
          <button ref={paster} className="btn line" onClick={() => setIsPasting(true)}>
            Paste Overleaf code
          </button>
          <span className="sm mute">.tex, PDF, Word or text. You can pick several at once.</span>
        </div>
      )}
      <p className="sm ok-text gap8" role="status">
        {said}
      </p>
      <Problem text={error} />
    </section>
  );
}

const groups: [AboutField["group"], string, string][] = [
  ["you", "You", ""],
  ["links", "Links", ""],
  ["work", "Work", "Only you can answer these, so it never guesses them."],
  ["study", "School and last job", ""],
  ["own", "Only if you want", ""],
];
const hints: Record<string, string> = {
  email: "you@example.com", linkedin: "linkedin.com/in/you", github: "github.com/you", start: "June 2027, or in two weeks", pay: "$120,000 a year",
  heard: "LinkedIn", degree: "Master's degree", graduation: "May 2027", gpa: "3.8", years: "1", pronouns: "they/them",
};

function Details({ data }: { data: JobsData }) {
  const [said, setSaid] = useState("");
  const [error, setError] = useState("");
  const box = useRef<HTMLElement>(null);
  const { fields, person } = data;
  // Nobody has to say these.
  const asked = fields.filter(({ group }) => group !== "own");
  const isEmpty = ({ id }: AboutField) => !person[id]?.trim();
  const empty = asked.filter(isEmpty).length;
  const save = (id: string) => (text: string) => act("set-about", { person: { [id]: text } });
  const fill = async () => {
    const problem = await act("fill-about");
    setError(problem);
    if (problem) return setSaid("");
    const next = (await window.browserAPI.getJobs()).person;
    const found = fields.filter((field) => isEmpty(field) && next[field.id]);
    setSaid(found.length > 0 ? `Filled in ${found.map(({ label }) => label).join(", ")}. Check if it's right.` : "Your résumés say nothing more. The rest is up to you.");
  };
  return (
    <section className="box" ref={box}>
      <div className="r sb g16">
        <h2>Your details</h2>
        <span className={empty > 0 ? "mute" : "ok-text"} role="status">
          {empty > 0 ? `${empty} of ${asked.length} still empty` : "All filled in"}
        </span>
      </div>
      <p className="mute">Forms ask for these again and again. What is empty here, it asks you when a form needs it.</p>
      <div className="r wrap g8 gap16">
        <button className="btn" disabled={data.resumes.length === 0 || empty === 0} onClick={() => void fill()}>
          Fill from my résumé
        </button>
        {empty > 0 && (
          <button className="btn line" onClick={() => box.current?.querySelector<HTMLElement>("[data-empty]")?.focus()}>
            Go to the first empty one
          </button>
        )}
        {data.resumes.length === 0 && <span className="sm mute">Add a résumé first, then it can fill in some of these.</span>}
      </div>
      <p className="sm ok-text gap8" role="status">
        {said}
      </p>
      <Problem text={error} />
      {groups.map(([group, title, note]) => {
        const own = fields.filter((field) => field.group === group);
        return own.length === 0 ? null : (
          <div key={group} className="about-group" role="group" aria-label={title}>
            <h3>{title}</h3>
            {note && <p className="sm mute">{note}</p>}
            <div className="about-fields">
              {own.map((field) =>
                field.options ? (
                  <ChoiceField key={field.id} field={field} value={person[field.id] ?? ""} onSave={save(field.id)} />
                ) : (
                  <TextField
                    key={field.id}
                    label={field.label}
                    value={person[field.id] ?? ""}
                    hint={hints[field.id] && `Such as ${hints[field.id]}`}
                    type={{ email: "email", phone: "tel" }[field.id]}
                    empty={group !== "own" && isEmpty(field)}
                    onSave={save(field.id)}
                  />
                ),
              )}
            </div>
          </div>
        );
      })}
      <div className="about-fields about-group">
        <TextField label="Anything else a form may ask" value={person.notes ?? ""} rows={3} hint="I speak Spanish. I can travel up to a week a month." onSave={save("notes")} />
      </div>
    </section>
  );
}

function AnswerRow({ item, onForget }: { item: SavedAnswer; onForget: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const row = useRef<HTMLDivElement>(null);
  const close = () => {
    setText(null);
    setError("");
    requestAnimationFrame(() => row.current?.querySelector<HTMLElement>("[data-edit]")?.focus());
  };
  const save = async () => {
    const problem = await act("save-answer", item.question, text, item.key, item.company);
    setError(problem);
    if (!problem) close();
  };
  return (
    <div className="row wrap" ref={row}>
      <div className="c g4 f">
        <span className="sm mute">
          {item.question}
          {item.company && ` (only for ${item.company})`}
        </span>
        {text === null ? (
          <span className="read-text">{item.answer}</span>
        ) : (
          <form
            className="c g8"
            onKeyDown={(event) => event.key === "Escape" && close()}
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <textarea autoFocus className="field raised" rows={Math.min(8, 2 + Math.floor(text.length / 90))} value={text} maxLength={3_000} aria-label={`Your answer to: ${item.question}`} onChange={(event) => setText(event.target.value)} />
            <div className="r g8">
              <button className="btn agent small" disabled={!text.trim()}>
                Save
              </button>
              <button type="button" className="btn line small" onClick={close}>
                Cancel
              </button>
            </div>
          </form>
        )}
        <Problem text={error} />
      </div>
      {text === null && (
        <div className="r g8">
          <button data-edit className="btn line small" aria-label={`Edit the answer to: ${item.question}`} onClick={() => setText(item.answer)}>
            Edit
          </button>
          <button className="btn line small" aria-label={`Forget the answer to: ${item.question}`} onClick={onForget}>
            Forget
          </button>
        </div>
      )}
    </div>
  );
}

const MOST_ANSWERS = 10;

function Answers({ data }: { data: JobsData }) {
  const [words, setWords] = useState("");
  const [showsAll, setShowsAll] = useState(false);
  const [gone, setGone] = useState<SavedAnswer | null>(null);
  const [error, setError] = useState("");
  const undo = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { answers } = data;
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  const found = answers.filter((item) => {
    const text = `${item.question} ${item.answer} ${item.company}`.toLowerCase();
    return wanted.every((word) => text.includes(word));
  });
  const shown = showsAll ? found : found.slice(0, MOST_ANSWERS);
  const forget = async (item: SavedAnswer) => {
    const problem = await act("save-answer", item.question, "", item.key, item.company);
    setError(problem);
    if (problem) return;
    setGone(item);
    requestAnimationFrame(() => undo.current?.focus());
  };
  const bringBack = async (item: SavedAnswer) => {
    const problem = await act("save-answer", item.question, item.answer, "", item.company);
    setError(problem);
    if (problem) return;
    setGone(null);
    title.current?.focus();
  };
  return (
    <section className="box">
      <div className="r sb g16">
        <h2 ref={title} tabIndex={-1}>
          Your answers
        </h2>
        {answers.length > 0 && <span className="mute">{answers.length}</span>}
      </div>
      <p className="mute">
        {answers.length === 0
          ? "Nothing yet. Fill in the form of a job. What it asks you there is kept here, so that you say it only once."
          : "What you said when a form asked. It uses these again when another form asks the same."}
      </p>
      {answers.length > 3 && (
        <div className="r g8 gap16">
          <input className="field raised f" type="search" value={words} aria-label="Search your answers" placeholder="Search your answers" onChange={(event) => setWords(event.target.value)} />
        </div>
      )}
      <div role="status">
        {gone && (
          <p className="r g8 gap8 sm">
            <span className="mute">Forgot your answer to "{gone.question}"</span>
            <button ref={undo} className="btn line small" onClick={() => void bringBack(gone)}>
              Undo
            </button>
          </p>
        )}
        {wanted.length > 0 && <p className="sm mute gap8">{found.length === 0 ? "No answer has these words. Try fewer." : many(found.length, "answer")}</p>}
      </div>
      <Problem text={error} />
      <div className="gap8">
        {shown.map((item) => (
          <AnswerRow key={`${item.key} ${item.company}`} item={item} onForget={() => void forget(item)} />
        ))}
      </div>
      {found.length > shown.length && (
        <button className="btn line gap8" onClick={() => setShowsAll(true)}>
          Show all {found.length}
        </button>
      )}
    </section>
  );
}

/** What the job helper knows about the user: résumés, details, answers, and all of their work. */
export function AboutYou({ data }: { data: JobsData }) {
  return (
    <div className="about">
      <p className="mute">All of this is encrypted and stays on this laptop. Only models on this laptop read it. A company only gets what you send with a form.</p>
      <Resumes data={data} />
      <Wishes data={data} />
      <Details data={data} />
      <Answers data={data} />
      <Database data={data} />
    </div>
  );
}
