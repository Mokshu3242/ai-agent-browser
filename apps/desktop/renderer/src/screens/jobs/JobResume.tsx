import { useEffect, useState } from "react";
import type { JobResume as Made, JobsData, Resume, ResumeChange, TrackedJob } from "../../api";
import { Icon } from "../../icons";
import type { Do } from "./names";
import { useCopy } from "./useCopy";
import { compare, type Piece } from "./words";

const steps = [
  ["pick", "Pick the résumé that fits best"],
  ["reword", "Fit your lines to this job"],
  ["print", "Print the PDF"],
] as const;

/** What it is doing now, with a way to stop. */
export function Making({ making, company, run }: { making: NonNullable<JobsData["making"]>; company: string; run: Do }) {
  const [now, setNow] = useState(() => Date.now());
  const [isStopping, setIsStopping] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const at = steps.findIndex(([id]) => id === making.step);
  const seconds = Math.max(0, Math.floor((now - making.at) / 1_000));
  return (
    <section className="box job-making" aria-label="Making your résumé">
      <div className="r sb g16">
        <h2>Making your résumé for {company}</h2>
        <span className="mute" aria-hidden="true">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </span>
      </div>
      <ol className="job-steps" role="status">
        {steps.map(([id, name], index) => (
          <li key={id} className={index > at ? "mute" : ""} aria-current={index === at ? "step" : undefined}>
            <span className={index < at ? "ring done" : index === at ? "ring active" : "ring"}>{index < at && <Icon name="check" size={13} />}</span>
            {name}
          </li>
        ))}
      </ol>
      <p className="mute">The model runs on this laptop, so this can take a minute or two. You can go on with something else. The résumé stays here.</p>
      <button
        className="btn line small gap16"
        disabled={isStopping || making.step === "print"}
        onClick={() => {
          setIsStopping(true);
          void run("stop");
        }}
      >
        {isStopping ? "Stopping" : "Stop"}
      </button>
    </section>
  );
}

function StartFrom({ resumes, value, onChange, first }: { resumes: Resume[]; value: string; onChange: (id: string) => void; first: string }) {
  return (
    <label className="c g4 job-from-pick">
      <span className="sm mute">Start from</span>
      <span className="select filled">
        <select value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">{first}</option>
          {resumes.map((resume) => (
            <option key={resume.id} value={resume.id}>
              {resume.name}
              {resume.tex ? "" : " (no code, can't be changed)"}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={15} />
      </span>
    </label>
  );
}

/** Before there is one for this job. */
export function MakeResume({ data, id, run, onAbout }: { data: JobsData; id: string; run: Do; onAbout: () => void }) {
  const [from, setFrom] = useState("");
  const { resumes } = data;
  const canChange = resumes.some(({ tex }) => tex);
  if (resumes.length === 0) {
    return (
      <>
        <h2>Your résumé for this job</h2>
        <p className="mute gap8">Add your résumés first. I pick the best one and fit it to this job, with only what is true.</p>
        <button className="btn agent gap16" onClick={onAbout}>
          Add your résumé
        </button>
      </>
    );
  }
  return (
    <>
      <h2>Your résumé for this job</h2>
      <p className="mute gap8">
        {canChange
          ? "I take the lines from your résumés that matter here, reword some, and print the PDF. You see each change and can undo it."
          : "I can pick the one that fits best. To change it for each job, I need its Overleaf code. Add that in About you."}
      </p>
      {resumes.length > 1 && <StartFrom resumes={resumes} value={from} onChange={setFrom} first="The one that fits best" />}
      <button className="btn agent job-main gap16" disabled={data.making !== null} onClick={() => void run("prepare", id, from)}>
        <Icon name="file-text" size={16} />
        {canChange ? "Make my résumé for this job" : "Pick my best résumé"}
      </button>
      {data.making && <p className="sm mute gap8">I'm making another résumé now. This one can be next.</p>}
      {!canChange && (
        <button className="btn line job-main gap8" onClick={onAbout}>
          Add the Overleaf code
        </button>
      )}
    </>
  );
}

const kindNames: Record<ResumeChange["kind"], string> = {
  line: "Reworded",
  own: "Your words, from another résumé",
  job: "Your newest job",
  project: "Other project",
  order: "New order",
  skills: "Skills",
};

const Pieces = ({ list, as: Tag }: { list: Piece[]; as: "ins" | "del" }) =>
  list.map(({ text, isSame }, index) => (
    <span key={index}>
      {index > 0 && " "}
      {isSame ? text : <Tag>{text}</Tag>}
    </span>
  ));

function Change({ change, disabled, onUndo }: { change: ResumeChange; disabled: boolean; onUndo: () => void }) {
  const isLine = change.kind === "line" || change.kind === "own";
  const pieces = isLine ? compare(change.before, change.after) : null;
  // With hardly a word in common, marks on every word only make it harder to read.
  const isClose = pieces !== null && pieces.after.filter(({ isSame }) => isSame).reduce((all, { text }) => all + text.length, 0) > change.after.length * 0.4;
  return (
    <li className="job-change">
      <div className="r sb g12">
        <span className="sm">
          <span className="b">{kindNames[change.kind]}</span>
          {change.where && <span className="mute"> in {change.where}</span>}
        </span>
        <button className="btn line small" disabled={disabled} aria-label={`Undo: ${change.after}`} onClick={onUndo}>
          Undo
        </button>
      </div>
      {change.before && (
        <p className="job-before">
          <span className="sm">Before</span>
          <span>{isClose ? <Pieces list={pieces!.before} as="del" /> : change.before}</span>
        </p>
      )}
      <p className={change.before ? "job-after" : ""}>
        {change.before && <span className="sm">Now</span>}
        <span>{isClose ? <Pieces list={pieces!.after} as="ins" /> : change.after}</span>
      </p>
      {(change.out ?? []).map(({ where, text }) => (
        <p key={text} className="sm mute">
          Taken out of {where} to make room: {text}
        </p>
      ))}
    </li>
  );
}

function Fit({ made }: { made: Made }) {
  const more = made.fit - made.was;
  return (
    <div className="job-fit">
      <span className="sm mute">How well your résumé covers what the job asks for</span>
      <span className="r g8" role="img" aria-label={`${made.was} before, ${made.fit} now, of 100`}>
        {more !== 0 && (
          <>
            <span className="job-was">{made.was}</span>
            <Icon name="arrow-right" size={18} />
          </>
        )}
        <span className={more > 0 ? "job-now ok-text" : "job-now"}>{made.fit}</span>
        <span className="mute">of 100{more === 0 && ", the same as before"}</span>
      </span>
      <span className="job-bar" aria-hidden="true">
        <span style={{ width: `${made.fit}%` }} />
        <span style={{ width: `${Math.min(made.was, made.fit)}%` }} />
      </span>
    </div>
  );
}

/** The code of this one résumé, to change by hand. */
function Code({ made, id, run, isPrinting, print }: { made: Made; id: string; run: Do; isPrinting: boolean; print: (work: () => Promise<boolean>) => Promise<boolean> }) {
  const [code, setCode] = useState<string | null>(null);
  if (code === null) {
    return (
      <button className="btn line small" disabled={isPrinting} onClick={() => setCode(made.tex)}>
        Edit the code by hand
      </button>
    );
  }
  return (
    <div className="c g8">
      <textarea className="field job-code" rows={22} spellCheck={false} value={code} aria-label="Overleaf code of this résumé" onChange={(event) => setCode(event.target.value)} />
      <div className="r wrap g8">
        <button className="btn agent small" disabled={isPrinting || code === made.tex} onClick={() => void print(() => run("save-tex", id, code)).then((done) => done && setCode(null))}>
          {isPrinting ? "Printing" : "Save and print again"}
        </button>
        <button className="btn line small" disabled={isPrinting} onClick={() => setCode(null)}>
          Cancel
        </button>
        <span className="sm mute">This only changes the résumé for this job.</span>
      </div>
    </div>
  );
}

const canFillIn = (job: TrackedJob) => job.stage === "saved" || job.stage === "filled";

/** The finished résumé for one job: how it looks, what changed, and what to do with it. */
export function JobResume({ job, made, data, run, onError, onAbout }: { job: TrackedJob; made: Made; data: JobsData; run: Do; onError: (error: string) => void; onAbout: () => void }) {
  const [isBig, setIsBig] = useState(false);
  const [from, setFrom] = useState("");
  const [isPrinting, setIsPrinting] = useState(false);
  const [copied, copy] = useCopy();
  const print = async (work: () => Promise<boolean>) => {
    setIsPrinting(true);
    const done = await work();
    setIsPrinting(false);
    return done;
  };
  const isStuck = isPrinting || data.making !== null;
  const ownPdf = !made.tex && data.resumes.find(({ id }) => id === made.from)?.hasPdf;
  const because = made.because.length > 0 ? `, because it names ${made.because.join(", ")}` : "";
  const parts = made.changes.length === 1 ? "1 change" : `${made.changes.length} changes`;

  return (
    <section className={isBig ? "job-made big" : "job-made"} aria-label="Your résumé for this job">
      {made.tex && (
        <div className="job-paper">
          {made.picture ? (
            <button className={isPrinting ? "job-sheet busy" : "job-sheet"} title={isBig ? "Make it smaller" : "Make it bigger"} onClick={() => setIsBig(!isBig)}>
              <img src={made.picture} alt={`Your résumé for ${job.company}, first page`} />
            </button>
          ) : (
            <div className="job-sheet empty">{made.hasPdf ? "I have no picture of it. Save the PDF to look at it." : "The PDF isn't printed yet."}</div>
          )}
          {isPrinting && (
            <span className="chip agent" role="status">
              <Icon name="circle-dashed" size={14} />
              Printing it again
            </span>
          )}
        </div>
      )}

      <div className="job-side">
        <h2 className="r g8">
          {made.hasPdf && <Icon name="check" size={20} />}
          {made.tex ? (made.hasPdf ? "Your résumé is ready" : "Your résumé needs printing") : "This résumé fits best"}
        </h2>
        <p className="mute">
          {made.tex ? "Made from " : ""}
          <span className="job-name">{made.name}</span>
          {because}.
        </p>
        <Fit made={made} />
        {made.pages > 1 && <p className="ask-text">It is {made.pages} pages long, and the picture shows the first one. One page is better early in a career.</p>}
        {made.note && <p className="ask-text">{made.note}</p>}

        <div className="c g8">
          {canFillIn(job) && (made.hasPdf || !made.tex) && (
            <button className="btn agent job-main" disabled={isStuck} onClick={() => void run("apply", job.id)}>
              Fill in the application
              <Icon name="arrow-right" size={16} />
            </button>
          )}
          {made.tex && !made.hasPdf && (
            <button className="btn agent job-main" disabled={isStuck} onClick={() => void print(() => run("save-tex", job.id, made.tex))}>
              Print the PDF
            </button>
          )}
          <div className="r wrap g8">
            {(made.hasPdf || ownPdf) && (
              <button className="btn line small f" disabled={isPrinting} onClick={() => void window.browserAPI.savePdf(job.id).then((result) => onError(result.error ?? ""))}>
                <Icon name="download" size={15} />
                Save PDF
              </button>
            )}
            {made.tex && (
              <button className="btn line small f" onClick={() => copy(made.tex)}>
                {copied || "Copy Overleaf code"}
              </button>
            )}
            {!made.tex && (
              <button className="btn line small f" onClick={onAbout}>
                Add the Overleaf code
              </button>
            )}
          </div>
          {canFillIn(job) && made.hasPdf && <p className="sm mute">The form gets this PDF. You see everything before it is sent.</p>}
        </div>
      </div>

      <div className="job-changes">
        {made.tex && (
          <>
            <h3>{made.changes.length > 0 ? parts : "Nothing changed"}</h3>
            {made.changes.length === 0 && <p className="mute">{made.isOwn ? "This résumé already says what matters for this job, so I left it as it is." : "All changes are undone, or you wrote the code yourself."}</p>}
            {made.changes.length > 0 && (
              <ul className="job-list">
                {made.changes.map((change) => (
                  <Change key={change.id} change={change} disabled={isStuck} onUndo={() => void print(() => run("undo-change", job.id, change.id))} />
                ))}
              </ul>
            )}
          </>
        )}
        {made.refused.length > 0 && (
          <details className="job-refused">
            <summary>
              <Icon name="shield-check" size={16} />
              <span className="f">
                {made.refused.length === 1 ? "1 line I didn't use" : `${made.refused.length} lines I didn't use`}
                <span className="mute"> because they weren't right</span>
              </span>
              <Icon name="chevron-down" size={16} />
            </summary>
            <p className="sm mute">The model wrote these too. Each one is checked against your own résumés, and yours stayed.</p>
            <ul className="job-list">
              {made.refused.map((line, index) => (
                <li key={index} className="job-change">
                  <p className="mute">{line.text}</p>
                  <p className="sm ask-text">{line.why}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="job-again">
          <StartFrom resumes={data.resumes} value={from} onChange={setFrom} first="The one that fits best" />
          <button className="btn line" disabled={isStuck} onClick={() => void run("prepare", job.id, from)}>
            Make it again
          </button>
        </div>
        {made.tex && <Code made={made} id={job.id} run={run} isPrinting={isStuck} print={print} />}
      </div>
    </section>
  );
}
