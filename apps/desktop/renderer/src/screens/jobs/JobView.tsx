import { useEffect, useEffectEvent, useState } from "react";
import type { FoundJob, JobResume as Made, JobsData, TrackedJob } from "../../api";
import { Icon } from "../../icons";
import { JobResume, Making, MakeResume } from "./JobResume";
import { Letter } from "./Letter";
import { ago, detailsOf, factsIn, openTab, saysAge, type Do } from "./names";
import { Score, StagePick } from "./parts";

/** The words of a posting, with its lists and headings. It is only ever shown as text. */
function Description({ text }: { text: string }) {
  const blocks: { kind: "list" | "head" | "text"; lines: string[] }[] = [];
  for (const line of text.split("\n").map((item) => item.trim()).filter(Boolean)) {
    const item = /^[-•*]\s+(.+)/.exec(line)?.[1];
    const kind = item ? "list" : line.length < 70 && /[\p{L}\d):?]$/u.test(line) ? "head" : "text";
    const last = blocks.at(-1);
    if (kind === "list" && last?.kind === "list") last.lines.push(item!);
    else blocks.push({ kind, lines: [item ?? line] });
  }
  return (
    <div className="job-text">
      {blocks.map(({ kind, lines }, index) =>
        kind === "list" ? (
          <ul key={index}>
            {lines.map((line, at) => (
              <li key={at}>{line}</li>
            ))}
          </ul>
        ) : kind === "head" ? (
          <h3 key={index}>{lines[0]}</h3>
        ) : (
          <p key={index}>{lines[0]}</p>
        ),
      )}
    </div>
  );
}

/** Some lists only name a job. Its description can be read on its page, or pasted. */
function AddText({ id, run }: { id: string; run: Do }) {
  const [text, setText] = useState("");
  const [isReading, setReading] = useState(true);
  const read = () => void run("set-text", id, "").then(() => setReading(false));
  // It opens the posting by itself, once.
  const start = useEffectEvent(read);
  useEffect(() => start(), []);
  return (
    <form
      className="c g8"
      onSubmit={(event) => {
        event.preventDefault();
        void run("set-text", id, text);
      }}
    >
      <p className="mute">This one came without its description. I need it to fit your résumé to the job.</p>
      <textarea className="field" rows={5} value={text} aria-label="The description of the job" placeholder="Paste the description here" onChange={(event) => setText(event.target.value)} />
      <div className="r wrap g8">
        <button type="button" className="btn agent small" disabled={isReading} onClick={() => { setReading(true); read(); }}>
          {isReading ? "Reading it" : "Read it from the posting"}
        </button>
        <button className="btn line small" disabled={!text.trim()}>
          Keep what I pasted
        </button>
      </div>
    </form>
  );
}

/** What speaks for the job, and what is missing. */
function Why({ job, made, data }: { job: FoundJob; made?: Made; data: JobsData }) {
  // The résumé for this job knows best what it has. One from an earlier version has no lists.
  const words = made && made.matched.length + made.gaps.length > 0 ? made : job.keywords;
  const { matched: have, gaps: missing } = words ?? { matched: [], gaps: [] };
  const against = job.against ?? [];
  const gaps = [job.closer?.missing, ...against].filter(Boolean) as string[];
  const good = [job.closer?.good, ...job.why.filter((why) => !against.includes(why))].filter(Boolean) as string[];
  const hasResume = data.resumes.length > 0;
  return (
    <>
      <h2>Why it fits</h2>
      <ul className="job-why">
        {good.map((why) => (
          <li key={why}>
            <Icon name="check" size={15} />
            {why}
          </li>
        ))}
      </ul>
      {hasResume && have.length > 0 && (
        <>
          <p className="sm mute gap16">It asks for these, and {words === made ? "this résumé has them" : "your résumés have them"}</p>
          <p className="job-skills">
            {have.map((skill) => (
              <span key={skill} className="chip ok">
                {skill}
              </span>
            ))}
          </p>
        </>
      )}
      {(gaps.length > 0 || (hasResume && missing.length > 0)) && <h3 className="gap16">What is missing</h3>}
      {gaps.length > 0 && (
        <ul className="job-why gaps">
          {gaps.map((gap) => (
            <li key={gap}>
              <span className="dot ask" />
              {gap}
            </li>
          ))}
        </ul>
      )}
      {hasResume && missing.length > 0 && (
        <>
          <p className="job-skills">
            {missing.map((skill) => (
              <span key={skill} className="chip cloud">
                {skill}
              </span>
            ))}
          </p>
          <p className="sm mute gap8">It asks for these too, but none of your résumés has them, so I leave them out. If you do know one, add it to a résumé in About you.</p>
        </>
      )}
    </>
  );
}

/** Who may apply and what else the posting asks for, each with its own words. */
function Details({ rows }: { rows: [string, string, string][] }) {
  return (
    <section className="box gap16">
      <h2>The details</h2>
      <dl className="job-details">
        {rows.map(([label, value, quote]) => (
          <div key={label}>
            <dt className="sm mute">{label}</dt>
            <dd>
              <strong>{value}</strong>
              <span className="sm mute">“{quote}”</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** One job, with everything from its text to the résumé for it. */
export function JobView(props: {
  job: FoundJob;
  tracked: TrackedJob | null;
  data: JobsData;
  run: Do;
  busy: boolean;
  error: string;
  onError: (error: string) => void;
  onBack: () => void;
  onAbout: () => void;
}) {
  const { job, tracked, data, run, busy } = props;
  const isMaking = data.making?.id === job.id;
  const made = tracked?.resume;
  const details = job.details ? detailsOf(job.details) : [];
  return (
    <div className="job-view">
      <button className="btn line small job-back" onClick={props.onBack}>
        <Icon name="arrow-left" size={15} />
        All jobs
      </button>
      <header className="job-head">
        <div className="c g4 f">
          <h1>{job.title}</h1>
          <p className="job-company">{[job.company, job.place].filter(Boolean).join(", ")}</p>
          <p className="mute">{[...factsIn(job), job.time && !saysAge(job) && `Posted ${ago(job.time)}`, job.source === "hand" ? "Added by you" : `Found on ${[...new Set([job.from, ...job.seen.map(({ from }) => from)])].join(" and ")}`].filter(Boolean).join(" · ")}</p>
        </div>
        <Score job={job} isBig />
      </header>
      <div className="r wrap g8">
        {tracked ? (
          <StagePick job={tracked} run={run} />
        ) : (
          <button className="btn line small" onClick={() => void run("set-stage", job.id, "saved")}>
            <Icon name="bookmark" size={15} />
            Save
          </button>
        )}
        <button className="btn line small" onClick={() => openTab(job.url)}>
          <Icon name="globe" size={15} />
          Open the posting
        </button>
        {!made && !isMaking && (!tracked || tracked.stage === "saved" || tracked.stage === "filled") && (
          <button className="btn line small" onClick={() => void run("apply", job.id)}>
            Fill in the application
          </button>
        )}
        <button className="btn line small" disabled={isMaking} onClick={() => void run("remove", job.id).then((done) => done && props.onBack())}>
          {tracked ? "Remove from your list" : "Not for me"}
        </button>
      </div>
      {(tracked ?? job).isGone && (
        <p className="job-news gone" role="status">
          {job.company} took this job off its list, so you probably can't apply anymore.
        </p>
      )}
      {props.error && (
        <p className="ask-text" role="alert">
          {props.error}
        </p>
      )}

      {isMaking && <Making making={data.making!} company={job.company} run={run} />}
      {!isMaking && made && <JobResume key={made.at} job={tracked!} made={made} data={data} run={run} onError={props.onError} onAbout={props.onAbout} />}
      <div className={made || isMaking ? "" : "job-start"}>
        <section className="box">
          <Why job={job} made={made} data={data} />
        </section>
        {!made && !isMaking && (
          <section className="box">
            <MakeResume data={data} id={job.id} run={run} onAbout={props.onAbout} />
          </section>
        )}
      </div>
      {details.length > 0 && <Details rows={details} />}
      <Letter job={tracked ?? { ...job, stage: "saved", since: 0 }} run={run} busy={busy} />
      <section>
        <h2 className="section">What the job says</h2>
        {job.text ? <Description text={job.text} /> : <AddText key={job.id} id={job.id} run={run} />}
        <button className="btn line small gap16" onClick={() => openTab(job.url)}>
          {job.source === "hand" || job.source === "" ? "Read it on its page" : job.text ? `Read it on ${job.from}` : "Open the posting"}
        </button>
      </section>
    </div>
  );
}
