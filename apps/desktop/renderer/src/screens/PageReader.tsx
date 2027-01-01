import { useState } from "react";
import type { Observation, Tab } from "../api";
import { Icon } from "../icons";

const parts = ["Text", "Controls", "Outline", "Picture"] as const;
type Part = (typeof parts)[number];

function Result({ page, part }: { page: Observation; part: Part }) {
  if (part === "Text") {
    return page.text ? (
      <p className="read-text">{page.text}</p>
    ) : (
      <p className="mute">There is no readable text on this page.</p>
    );
  }

  if (part === "Controls") {
    if (page.elements.length === 0) {
      return <p className="mute">There are no buttons, links or fields on this page.</p>;
    }
    return page.elements.map((element) => (
      <div key={element.id} className="read-row">
        <span className="cite">{element.id}</span>
        <span className="f read-name">{element.name || "No name"}</span>
        <span className="sm mute">
          {element.role}
          {element.disabled && ", off"}
          {element.filled && ", filled in"}
        </span>
      </div>
    ));
  }

  if (part === "Outline") {
    return page.outline.map((item, index) => (
      <div
        key={index}
        className="read-row"
        style={{ paddingLeft: Math.min(item.depth, 6) * 12 }}
      >
        <span className="f read-name">{item.name || item.role}</span>
        <span className="sm mute">
          {item.role}
          {item.level && ` ${item.level}`}
        </span>
      </div>
    ));
  }

  return page.screenshot ? (
    <img className="read-picture" src={page.screenshot} alt="What the page looked like" />
  ) : (
    <p className="mute">No picture was taken.</p>
  );
}

/** Shows exactly what an agent would get from the page in this tab. */
export function PageReader({ tab }: { tab: Tab }) {
  const [page, setPage] = useState<Observation | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [part, setPart] = useState<Part>("Text");

  async function read() {
    setReading(true);
    setError("");

    const result = await window.browserAPI.observePage();
    setReading(false);
    if ("error" in result) {
      setPage(null);
      setError(result.error);
    } else {
      setPage(result);
    }
  }

  const moved = page !== null && page.url !== tab.url;
  const shortened = page && (page.truncated.text || page.truncated.elements);

  return (
    <>
      <p className="mute">
        Read this page to check what an agent would get from it. Nothing leaves this laptop.
      </p>
      <button
        className={page && !moved ? "btn line gap16" : "btn agent gap16"}
        disabled={reading || tab.loading}
        onClick={() => void read()}
      >
        <Icon name="scan-text" />
        {reading ? "Reading..." : page && !moved ? "Read again" : "Read this page"}
      </button>
      {error && (
        <p className="ask-text gap16" role="alert">
          {error}
        </p>
      )}

      {page && (
        <>
          {moved && (
            <p className="mute gap16 read-text">This is from {page.title || page.url}, not the page you see now.</p>
          )}
          <div className="seg read-parts" role="group" aria-label="What to show">
            {parts.map((name) => (
              <button
                key={name}
                aria-pressed={name === part}
                className={name === part ? "never" : ""}
                onClick={() => setPart(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="read-result" tabIndex={0} aria-label={part}>
            <Result page={page} part={part} />
          </div>
          <p className="sm mute gap8">
            {page.elements.length} controls found. What you type in fields is left out of the
            text, but it can show in the picture.
            {shortened && " This page is long, so only the first part was read."}
          </p>
        </>
      )}
    </>
  );
}
