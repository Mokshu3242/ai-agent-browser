import { useState } from "react";
import { Icon } from "../../icons";
import type { Do } from "./names";

const EMPTY = { url: "", title: "", company: "", place: "", text: "" };

/** Puts a job on the list that the user found somewhere else. */
export function AddJob({ run }: { run: Do }) {
  const [isOpen, setOpen] = useState(false);
  const [isAdding, setAdding] = useState(false);
  const [job, setJob] = useState(EMPTY);
  if (!isOpen)
    return (
      <button className="btn line small gap16" onClick={() => setOpen(true)}>
        <Icon name="plus" size={15} />
        Add a job by hand
      </button>
    );
  const field = (key: "title" | "company" | "place", label: string) => <input className="field raised f" value={job[key]} maxLength={200} aria-label={label} placeholder={label} onChange={(event) => setJob({ ...job, [key]: event.target.value })} />;
  return (
    <form
      className="box c g8 gap16"
      onSubmit={(event) => {
        event.preventDefault();
        setAdding(true);
        void run("add-job", job).then((done) => {
          setAdding(false);
          if (!done) return;
          setJob(EMPTY);
          setOpen(false);
        });
      }}
    >
      <h2>Add a job by hand</h2>
      <p className="mute">Paste its link. I read the rest from the page if I can, and what you type here always wins.</p>
      <input className="field raised" autoFocus value={job.url} aria-label="Link to the job" placeholder="Link to the job" onChange={(event) => setJob({ ...job, url: event.target.value })} />
      <div className="r g8">
        {field("title", "Job title")}
        {field("company", "Company")}
        {field("place", "Place")}
      </div>
      <textarea className="field raised" rows={5} value={job.text} aria-label="Description" placeholder="Description, if the page can't be read" onChange={(event) => setJob({ ...job, text: event.target.value })} />
      <div className="r g8">
        <button className="btn agent" disabled={!job.url.trim() || isAdding}>
          {isAdding ? "Reading the page" : "Add to your list"}
        </button>
        <button type="button" className="btn line" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
