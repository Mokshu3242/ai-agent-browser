import { useEffect, useRef, useState } from "react";
import type { Download, FoundModel, ModelVersions } from "../api";
import { Icon } from "../icons";

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

const shortCount = new Intl.NumberFormat("en", { notation: "compact" });

function DownloadProgress({ download }: { download: Download }) {
  const { state, done, total } = download;
  const percent = total > 0 ? Math.min(100, Math.floor((done / total) * 100)) : 0;
  const note = {
    working: percent === 100 ? "Checking the files" : `${gb(done)} of ${gb(total)}`,
    done: 'Ready. Pick it under "Who does what".',
    stopped: "Stopped. Start it again to go on from here.",
    failed: download.error,
  }[state];

  return (
    <div className="download gap16">
      <div className="r sb g12">
        <span className="c f">
          <span className="b read-name">{download.name}</span>
          <span className={state === "failed" ? "ask-text" : state === "done" ? "ok-text" : "mute"}>
            {note}
          </span>
        </span>
        {state === "working" && (
          <button className="btn line small" onClick={() => void window.browserAPI.stopDownload()}>
            Stop download
          </button>
        )}
      </div>
      {state === "working" && (
        <div
          className="meter gap8"
          role="progressbar"
          aria-label="Download"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
      )}
    </div>
  );
}

function Versions(props: { model: FoundModel; installed: string[]; busy: boolean }) {
  const { model, installed, busy } = props;
  const [result, setResult] = useState<ModelVersions | { error: string } | null>(null);
  const [chosen, setChosen] = useState("");

  useEffect(() => {
    let current = true;
    void window.browserAPI.listVersions(model.id).then((versions) => {
      if (!current) return;
      setResult(versions);
      if ("versions" in versions) setChosen(versions.best ?? versions.versions[0]?.tag ?? "");
    });
    return () => {
      current = false;
    };
  }, [model.id]);

  if (!result) return <p className="versions mute">Loading the versions...</p>;
  if ("error" in result) return <p className="versions ask-text">{result.error}</p>;

  const version = result.versions.find(({ tag }) => tag === chosen);
  if (!version) return <p className="versions mute">Ollama can't load any file from this one.</p>;

  const name = `hf.co/${model.id}:${version.tag}`.toLowerCase();
  const have = installed.some((item) => item.toLowerCase() === name);

  return (
    <div className="versions">
      <div className="r g12">
        <span className="select filled f">
          <select
            value={chosen}
            aria-label={`Version of ${model.id}`}
            onChange={(event) => setChosen(event.target.value)}
          >
            {result.versions.map(({ tag, size }) => (
              <option key={tag} value={tag}>
                {tag}, {gb(size)}
                {tag === result.best ? " (good start)" : ""}
              </option>
            ))}
          </select>
          <Icon name="chevron-down" size={17} />
        </span>
        <button
          className="btn agent"
          disabled={have || busy}
          onClick={() => void window.browserAPI.startDownload(model.id, version.tag)}
        >
          <Icon name="download" />
          {have ? "You have it" : `Download ${gb(version.size)}`}
        </button>
      </div>
      {!version.fits && (
        <p className="gap8 ask-text" role="alert">
          This is big for a graphics card with 8 GB. It may be very slow or not start.
        </p>
      )}
      <p className="gap8 mute">
        Smaller versions are faster and less exact.
        {result.vision && " This one can see pictures."}
      </p>
    </div>
  );
}

/** Finds local models on Hugging Face and lets Ollama download them. */
export function MoreModels(props: { installed: string[]; onChange: () => Promise<void> }) {
  const { installed, onChange } = props;
  const [words, setWords] = useState("");
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<FoundModel[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [download, setDownload] = useState<Download | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const [best, setBest] = useState<{ name: string; size: number } | null>(null);
  useEffect(() => {
    void window.browserAPI.bestModel?.().then(setBest);
  }, []);
  const busy = download?.state === "working";

  useEffect(() => {
    let current = true;
    void window.browserAPI.getDownload().then((state) => {
      if (current) setDownload(state);
    });
    const unsubscribe = window.browserAPI.onDownload((state) => {
      setDownload(state);
      if (state.state === "done") void onChange();
    });
    return () => {
      current = false;
      unsubscribe();
    };
  }, [onChange]);

  // The card is above the list, so bring it into view when a download starts.
  useEffect(() => {
    if (busy) card.current?.scrollIntoView({ block: "nearest" });
  }, [busy]);

  async function search() {
    if (!words.trim() || searching) return;
    setSearching(true);
    setError("");
    const result = await window.browserAPI.searchModels(words);
    setSearching(false);
    setOpen("");
    if ("error" in result) {
      setFound(null);
      setError(result.error);
    } else {
      setFound(result.found);
    }
  }

  return (
    <>
      <h2 className="section">Get more models</h2>
      {best && (
        <div className="best-model r sb g12">
          <span className="c f">
            <span className="b">Best for this app: {best.name}</span>
            <span className="mute">
              {installed.includes(best.name)
                ? "You have it. Every job on Automatic uses it."
                : `Good at using websites, knows a lot and sees pictures. Made to fit a graphics card with 8 GB. Jobs on Automatic will use it.`}
            </span>
          </span>
          {!installed.includes(best.name) && (
            <button className="btn agent" disabled={busy} onClick={() => void window.browserAPI.addBestModel?.()}>
              <Icon name="download" />
              Add it, {gb(best.size)}
            </button>
          )}
        </div>
      )}
      <p className="mute">
        Search Hugging Face for free models that run on this laptop. No account needed. Only your
        search words go there. Anyone can upload a model, so stick to names you know.
      </p>
      <div ref={card}>{download && <DownloadProgress download={download} />}</div>
      <form
        className="r g8 gap16"
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <input
          className="key-field f"
          value={words}
          aria-label="Search Hugging Face"
          placeholder="Model name, such as qwen or gemma"
          spellCheck={false}
          onChange={(event) => setWords(event.target.value)}
        />
        <button className="btn" disabled={!words.trim() || searching}>
          <Icon name="search" />
          {searching ? "Searching" : "Search"}
        </button>
      </form>
      {error && (
        <p className="gap8 ask-text" role="alert">
          {error}
        </p>
      )}
      <div className="gap16">
        {found?.length === 0 && (
          <div className="row mute">Nothing found. Try a shorter name.</div>
        )}
        {found?.map((model) => {
          const on = model.id === open;
          return (
            <div key={model.id}>
              <button
                className="row found"
                aria-expanded={on}
                onClick={() => setOpen(on ? "" : model.id)}
              >
                <span className="b f read-name">{model.id}</span>
                <span className="mute">{shortCount.format(model.downloads)} downloads</span>
                <Icon name="chevron-down" size={17} />
              </button>
              {on && <Versions model={model} installed={installed} busy={busy} />}
            </div>
          );
        })}
      </div>
    </>
  );
}
