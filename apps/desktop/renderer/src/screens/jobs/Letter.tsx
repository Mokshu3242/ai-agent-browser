import { useState } from "react";
import type { TrackedJob } from "../../api";
import { useCopy } from "./useCopy";
import type { Do } from "./names";

/** The cover letter for one job, to read and change. */
export function Letter({ job, run, busy }: { job: TrackedJob; run: Do; busy: boolean }) {
  const [text, setText] = useState(job.letter ?? "");
  const [seen, setSeen] = useState(job.letter);
  const [copied, copy] = useCopy();
  if (seen !== job.letter) {
    setSeen(job.letter);
    setText(job.letter ?? "");
  }
  const hasLetter = job.letter !== undefined;
  return (
    <section>
      <h2 className="section">Cover letter</h2>
      {!hasLetter && <p className="mute">Many forms don't ask for one. If this one does, I write it from your résumé.</p>}
      {hasLetter && (
        <textarea
          className="field job-letter"
          rows={12}
          value={text}
          aria-label={`Letter for ${job.company}`}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => text !== job.letter && void run("save-letter", job.id, text)}
        />
      )}
      {(job.check?.length ?? 0) > 0 && (
        <p className="ask-text gap8" role="alert">
          Read these again, they aren't in your résumé or sound stiff: {job.check!.join(", ")}
        </p>
      )}
      {(job.tips?.length ?? 0) > 0 && (
        <>
          <h3 className="gap16">What to stress from your résumé</h3>
          <ul className="always">
            {job.tips!.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </>
      )}
      <div className="r wrap g8 gap8">
        <button className="btn line small" disabled={busy} onClick={() => void run("write", job.id)}>
          {hasLetter ? "Write it again" : "Write a letter"}
        </button>
        {hasLetter && (
          <button className="btn line small" onClick={() => copy(text)}>
            {copied || "Copy"}
          </button>
        )}
      </div>
    </section>
  );
}
