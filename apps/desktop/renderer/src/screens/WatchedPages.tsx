import { useEffect, useState } from "react";
import { toUrl } from "../address";
import type { WatchedPage } from "../api";

/** Pages the browser looks at now and then, to say when something is new. */
export function WatchedPages() {
  const [pages, setPages] = useState<WatchedPage[]>([]);
  const [url, setUrl] = useState("");
  const [every, setEvery] = useState<WatchedPage["every"]>("hour");
  const [error, setError] = useState("");

  useEffect(() => {
    void window.browserAPI.listWatched?.().then(setPages);
    return window.browserAPI.onWatched?.(setPages);
  }, []);

  async function add() {
    const result = await window.browserAPI.addWatched?.({ url: toUrl(url.trim()), every });
    setError(result?.error ?? "");
    if (result && !result.error) setUrl("");
  }

  return (
    <>
      <h2 className="section">Watch a page</h2>
      <p className="mute">You get a Windows message when something new is on it. No model sees the page. The browser has to be open.</p>
      {pages.map((page) => (
        <div key={page.id} className="row">
          <div className="c f">
            <span className="b read-text">{page.url}</span>
            <span className={page.problem ? "ask-text" : "mute"}>
              {page.problem ||
                (page.changed
                  ? `Changed ${new Date(page.changed).toLocaleString()}`
                  : page.checked
                    ? `No change yet. Last look: ${new Date(page.checked).toLocaleTimeString()}`
                    : "Not looked at yet")}
            </span>
            {page.news.map((line, index) => (
              <span key={index} className="read-text">
                {line}
              </span>
            ))}
          </div>
          <button className="btn line small" onClick={() => void window.browserAPI.removeWatched?.(page.id)}>
            Remove
          </button>
        </div>
      ))}
      <form
        className="timed-form gap8"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <input
          className="field f"
          value={url}
          aria-label="Address of the page"
          placeholder="nodejs.org/en/blog"
          onChange={(event) => setUrl(event.target.value)}
        />
        <select className="field" value={every} aria-label="How often" onChange={(event) => setEvery(event.target.value as WatchedPage["every"])}>
          <option value="hour">Every hour</option>
          <option value="day">Every day</option>
        </select>
        <button className="btn" disabled={!url.trim()}>
          Watch
        </button>
      </form>
      {error && (
        <p className="ask-text gap8" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
