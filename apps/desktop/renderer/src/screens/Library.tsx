import { useEffect, useState } from "react";
import type { Library as Pages, PageFile, SavedPage } from "../api";
import { Icon } from "../icons";

const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.ceil(bytes / 1e3)} KB`);

function describe({ state, done, total, from }: PageFile) {
  if (state === "working") return total > 0 ? `${Math.floor((done / total) * 100)}% of ${size(total)}` : size(done);
  const names = { paused: "Paused", done: size(done), stopped: "Stopped", failed: "Didn't work" };
  return from ? `${names[state]}, from ${from}` : names[state];
}

function List({ pages, kind }: { pages: SavedPage[]; kind: keyof Pages }) {
  if (pages.length === 0) return <p className="mute gap16">Nothing here.</p>;
  return (
    <>
      {pages.map(({ url, title, time }) => (
        <div key={url} className="row model">
          <button className="f page-link" title={url} onClick={() => void window.browserAPI.openInTab?.(url)}>
            <span className="b">{title}</span>
            <span className="mute">{URL.canParse(url) ? new URL(url).host : url}</span>
          </button>
          <span className="mute">{new Date(time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
          <button className="ib" title="Remove" aria-label={`Remove ${title}`} onClick={() => void window.browserAPI.removePage?.(kind, url)}>
            <Icon name="x" size={15} />
          </button>
        </div>
      ))}
    </>
  );
}

/** Downloads, bookmarks and history. All of it stays on this laptop. */
export function Library() {
  const [words, setWords] = useState("");
  const [pages, setPages] = useState<Pages>({ bookmarks: [], history: [] });
  const [files, setFiles] = useState<PageFile[]>([]);
  const [sure, setSure] = useState(false);

  useEffect(() => {
    let isOld = false;
    const load = async () => {
      const found = await window.browserAPI.findPages?.(words);
      if (found && !isOld) setPages(found);
    };
    void load();
    const stop = window.browserAPI.onLibrary?.(() => void load());
    return () => {
      isOld = true;
      stop?.();
    };
  }, [words]);
  useEffect(() => {
    void window.browserAPI.listFiles?.().then(setFiles);
    return window.browserAPI.onFiles?.(setFiles);
  }, []);

  return (
    <div className="cont">
      <h1>History and bookmarks</h1>
      <p className="lead">This stays on your laptop, and no model or agent gets to see it. History goes away after 90 days.</p>
      <div className="search gap16">
        <Icon name="search" size={16} />
        <input value={words} onChange={(event) => setWords(event.target.value)} placeholder="Search your pages" aria-label="Search your pages" />
      </div>

      {files.length > 0 && (
        <>
          <h2 className="section">Downloads</h2>
          {files.map((file) => (
            <div key={file.id} className="row model">
              <span className="b f">{file.name}</span>
              <span className="mute">{describe(file)}</span>
              {(file.state === "working" || file.state === "paused") && (
                <button className="btn line small" onClick={() => void window.browserAPI.stopFile?.(file.id)}>
                  Stop
                </button>
              )}
              {file.state === "done" && (
                <button className="btn line small" onClick={() => void window.browserAPI.showFile?.(file.id)}>
                  Show in folder
                </button>
              )}
            </div>
          ))}
        </>
      )}

      <h2 className="section">Bookmarks</h2>
      <List pages={pages.bookmarks} kind="bookmarks" />

      <div className="r sb section">
        <h2>History</h2>
        {pages.history.length > 0 && (
          <button
            className="btn line small"
            onBlur={() => setSure(false)}
            onClick={() => {
              if (sure) void window.browserAPI.clearHistory?.();
              setSure(!sure);
            }}
          >
            {sure ? "Yes, delete all of it" : "Clear history"}
          </button>
        )}
      </div>
      <List pages={pages.history} kind="history" />
    </div>
  );
}
