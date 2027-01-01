import type { ReactNode } from "react";
import type { FoundJob, TrackedJob } from "../../api";
import { Icon } from "../../icons";
import { ago, factsIn, openTab, saysAge, shortWhy, stages, type Do } from "./names";

export function Score({ job, isBig = false }: { job: FoundJob; isBig?: boolean }) {
  const fit = job.closer?.fit ?? job.points;
  const how = job.closer ? "A model on this laptop read this job" : "Counted from your wishes and your résumés";
  return (
    <span className={`score${fit >= 70 ? " ok-text" : ""}${isBig ? " big" : ""}`} title={`Fits ${fit} of 100. ${how}`}>
      {fit}
      {isBig && <span className="sm mute">fit of 100</span>}
    </span>
  );
}

export function StagePick({ job, run }: { job: TrackedJob; run: Do }) {
  return (
    <span className="select filled stage">
      <select value={job.stage} aria-label={`How far is ${job.title}`} onChange={(event) => void run("set-stage", job.id, event.target.value)}>
        {stages.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      <Icon name="chevron-down" size={15} />
    </span>
  );
}

/** A job in a list. A click anywhere opens it, and the title does so for the keyboard. */
export function JobRow({ job, onOpen, note, children }: { job: FoundJob; onOpen: () => void; note?: ReactNode; children: ReactNode }) {
  const against = job.against ?? [];
  return (
    <div
      className="row job"
      onClick={(event) => {
        if (!(event.target as Element).closest("button, .select")) onOpen();
      }}
    >
      <Score job={job} />
      <span className="c f job-about">
        <button className="b job-title" onClick={onOpen}>
          {job.title}
        </button>
        <span>
          {[job.company, job.place].filter(Boolean).join(", ")}
          {job.isNew && <span className="agent-text sm"> New</span>}
        </span>
        <span className="sm mute">{factsIn(job).join(" · ")}</span>
        <span className="sm mute">{job.closer?.good || shortWhy(job).join(". ")}</span>
        {against.length > 0 && <span className="sm ask-text">{against.join(". ")}</span>}
        {job.closer?.missing && <span className="sm ask-text">Missing: {job.closer.missing}</span>}
        <span className="sm mute">
          {job.source === "hand" ? "" : "From "}
          <button className="link job-from" title={job.url} onClick={() => openTab(job.url)}>
            {job.source.includes(":") ? `${job.company}'s own list on ${job.from}` : job.from}
          </button>
          {job.time && !saysAge(job) ? `, posted ${ago(job.time)}` : ""}
        </span>
        {note}
      </span>
      <span className="job-do">{children}</span>
    </div>
  );
}
