import { useState } from "react";
import type { JobsData, JobSource } from "../../api";
import { Icon } from "../../icons";
import { Switch } from "../../ui";
import { openTab, type Do } from "./names";

/** Where the jobs come from. Each one can be switched off. */
export function Sources({ data, run, onShow }: { data: JobsData; run: Do; onShow: (key: string) => void }) {
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const [isAdding, setAdding] = useState(false);
  /** What was added last, by its key, so it can be seen at once. */
  const [before, setBefore] = useState<string[] | null>(null);
  const [words, setWords] = useState("");
  const boards = (group: JobSource["group"]) => data.sources.filter((source) => source.group === group);
  const own = boards("own");
  const added = before && data.sources.filter(({ key }) => !before.includes(key));
  const companies = data.sources.filter(({ isCompany }) => isCompany);
  // The ones with jobs for this person first. The others are only there to manage.
  const listed = companies.filter(({ name }) => name.toLowerCase().includes(words.trim().toLowerCase())).sort((a, b) => b.found - a.found || a.name.localeCompare(b.name));
  const row = (source: JobSource) => (
    <div key={source.key} className="row">
      <span className="c f">
        <button className="b link-title" title={source.site} onClick={() => openTab(source.site)}>
          {source.name}
        </button>
        <span className="sm mute">
          {source.about}
          {". "}
          {!source.on ? "Off" : source.askedAt ? `Last asked ${new Date(source.askedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "Not asked yet"}
        </span>
        {source.on && source.problem && <span className="sm ask-text">{source.problem}</span>}
      </span>
      {source.found > 0 && (
        <button className="btn line small" onClick={() => onShow(source.key)}>
          Show {source.found} {source.found === 1 ? "job" : "jobs"}
        </button>
      )}
      {(source.isCompany || source.group === "own") && (
        <button className="ib" title={`Remove ${source.name}`} aria-label={`Remove ${source.name}`} onClick={() => void run("remove-company", source.key)}>
          <Icon name="x" size={15} />
        </button>
      )}
      <Switch label={`Look at ${source.name}`} on={source.on} onChange={(on) => void run("set-source", source.key, on)} />
    </div>
  );
  return (
    <>
      <p className="mute gap16">These are the only places it looks. Each one only gets the kind of job you want, and nothing about you. Switching one off also takes its jobs off your matches.</p>
      <h2 className="section">Add a source</h2>
      <p className="mute">Type the name of a company, or paste a link. It can be a careers page, one job, a list on GitHub, or an RSS feed.</p>
      <form
        className="timed-form gap8"
        onSubmit={(event) => {
          event.preventDefault();
          const keys = data.sources.map(({ key }) => key);
          setAdding(true);
          setBefore(null);
          void run("add-source", link, name).then((done) => {
            setAdding(false);
            if (!done) return;
            setBefore(keys);
            setLink("");
            setName("");
          });
        }}
      >
        <input className="field f" value={link} aria-label="Name of a company, or a link" placeholder="Company name or link" onChange={(event) => setLink(event.target.value)} />
        <input className="field source-name" value={name} maxLength={60} aria-label="What to call it, if you like" placeholder="Call it (optional)" onChange={(event) => setName(event.target.value)} />
        <button className="btn" disabled={!link.trim() || isAdding}>
          {isAdding ? "Looking" : "Add"}
        </button>
      </form>
      {before && (
        <p className="ok-text sm gap8" role="status">
          {added && added.length > 0 ? `Added ${added.map((source) => `${source.name}. ${source.about}`).join(", ")}. Press Find jobs to look there.` : "You have this one already, and it's on."}
        </p>
      )}
      {own.length > 0 && <h2 className="section">Lists and feeds you added</h2>}
      {own.map(row)}
      <h2 className="section">New grad and internship lists</h2>
      <p className="mute">People keep these on GitHub and update them every day. They name the job, and I read the description on its own page.</p>
      {boards("list").map(row)}
      <h2 className="section">Job boards</h2>
      {boards("board").map(row)}
      {!data.wishes.remote && <p className="sm ask-text gap8">You turned off remote jobs in About you, so the remote boards aren't asked.</p>}
      {boards("remote").map(row)}
      <h2 className="section">
        Companies you follow <span className="mute">{companies.length}</span>
      </h2>
      <p className="mute">I read each company's own list of jobs, so you see new ones early.</p>
      {companies.length > 12 && <input className="field job-find" value={words} aria-label="Find a company you follow" placeholder="Find one you follow" onChange={(event) => setWords(event.target.value)} />}
      {listed.map(row)}
      {listed.length === 0 && <div className="row mute">{words ? "You don't follow a company with that name." : "You don't follow any yet."}</div>}
    </>
  );
}
