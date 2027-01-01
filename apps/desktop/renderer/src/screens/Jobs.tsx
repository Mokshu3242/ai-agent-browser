import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { JobFilters, JobsData } from "../api";
import { Icon } from "../icons";
import { searchesFor } from "../sites";
import { AboutYou } from "./jobs/AboutYou";
import { Filters } from "./jobs/Filters";
import { JobView } from "./jobs/JobView";
import { ago, NO_FILTERS, openTab, stages, type Do } from "./jobs/names";
import { JobRow, StagePick } from "./jobs/parts";
import { AddJob } from "./jobs/AddJob";
import { Sources } from "./jobs/Sources";
import { YourSituation } from "./jobs/YourSituation";

const MOST_SHOWN = 15;
const WEEK_MS = 7 * 86_400_000;

/** Finds jobs that fit, fits the résumé to each, fills in the form, and keeps track. */
export function Jobs() {
  const [data, setData] = useState<JobsData | null>(null);
  const [error, setError] = useState("");
  const [most, setMost] = useState(MOST_SHOWN);
  const [tab, setTab] = useState<"matches" | "list" | "sources" | "about" | null>(null);
  const [openId, setOpenId] = useState("");
  /** A résumé that got done while the user looked at something else. */
  const [ready, setReady] = useState("");
  const [making, setMaking] = useState<JobsData["making"]>(null);
  const wanted = useRef("");
  const screen = useRef<HTMLDivElement>(null);
  const listTop = useRef(0);
  const showAsked = useRef((_id: string) => {});

  useEffect(() => {
    let current = true;
    const load = () => {
      const id = wanted.current;
      void window.browserAPI.getJobs(id).then((next) => {
        if (!current) return;
        // Asked for in the chat, so it opens by itself.
        if (typeof next.show === "string") showAsked.current(next.show);
        else if (wanted.current === id) setData(next);
        // They opened or closed a job meanwhile, but what changed still has to show.
        else load();
      });
    };
    load();
    const stop = window.browserAPI.onJobs(load);
    return () => {
      current = false;
      stop();
    };
  }, []);
  // A job opens at its top, and the list is where it was.
  useLayoutEffect(() => {
    void screen.current?.scrollTo(0, openId ? 0 : listTop.current);
  }, [openId]);

  if (data && making !== data.making) {
    setMaking(data.making);
    const done = making && !data.making && making.id !== openId && data.tracked.find(({ id }) => id === making.id);
    if (done && (done.resume?.at ?? 0) >= making.at) setReady(making.id);
  }

  const run: Do = async (name, ...input) => {
    setError("");
    const result = await window.browserAPI.doJobs(name, ...input);
    setError(result.error ?? "");
    return !result.error;
  };
  useEffect(() => {
    showAsked.current = (id) => {
      wanted.current = id;
      void window.browserAPI.getJobs(id).then((next) => {
        if (wanted.current !== id) return;
        setData(next);
        setOpenId(id);
        setError("");
        if (!id) setTab("matches");
      });
    };
  }, []);
  if (!data) return <div className="cont" />;

  const open = (id: string) => {
    if (!openId) listTop.current = screen.current?.scrollTop ?? 0;
    wanted.current = id;
    void window.browserAPI.getJobs(id).then((next) => {
      if (wanted.current !== id) return;
      setData(next);
      setOpenId(id);
      setError("");
      if (id === ready) setReady("");
    });
  };
  const close = () => {
    wanted.current = "";
    setOpenId("");
    setError("");
  };
  const showAbout = () => {
    close();
    listTop.current = 0;
    setTab("about");
  };
  const busy = data.working !== "";
  const tracked = data.tracked.find(({ id }) => id === openId) ?? null;
  const job = tracked ?? data.found.find(({ id }) => id === openId);
  const companyOf = (id: string) => [...data.tracked, ...data.found].find((item) => item.id === id)?.company ?? "another job";
  const status = (
    <>
      {data.making && data.making.id !== openId && (
        <div className="job-news" role="status">
          <Icon name="circle-dashed" size={16} />
          <span className="f">Making your résumé for {companyOf(data.making.id)}</span>
          <button className="btn small" onClick={() => open(data.making!.id)}>
            Look
          </button>
        </div>
      )}
      {ready && ready !== openId && (
        <div className="job-news done" role="status">
          <Icon name="check" size={16} />
          <span className="f">Your résumé for {companyOf(ready)} is ready</span>
          <button className="btn small" onClick={() => open(ready)}>
            See it
          </button>
          <button className="ib" title="Hide this" aria-label="Hide this" onClick={() => setReady("")}>
            <Icon name="x" size={15} />
          </button>
        </div>
      )}
      {busy && (
        <div className="job-news" role="status">
          <Icon name="circle-dashed" size={16} />
          <span className="f">{data.working}</span>
          {data.working.startsWith("Reading ") && !data.making && (
            <button className="btn small" onClick={() => void run("stop")}>
              Stop
            </button>
          )}
        </div>
      )}
    </>
  );

  if (job) {
    return (
      <div className="cont" ref={screen}>
        {status}
        <JobView key={job.id} job={job} tracked={tracked} data={data} run={run} busy={busy} error={error} onError={setError} onBack={close} onAbout={showAbout} />
      </div>
    );
  }

  // There is nothing to see before it knows what to look for.
  const shown = tab ?? (data.wishes.titles || data.all > 0 ? "matches" : data.tracked.length > 0 ? "list" : "about");
  const change = (filters: Partial<JobFilters>) => void run("set-filters", filters);
  const look = async () => {
    if (await run("look")) setTab("matches");
  };
  const tabs = [
    ["matches", "Matches", data.found.length],
    ["list", "Your list", data.tracked.length],
    ["sources", "Sources", 0],
    ["about", "About you", 0],
  ] as const;

  return (
    <div className="cont" ref={screen}>
      <div className="r sb g16">
        <h1>Jobs</h1>
        <button className="btn agent" disabled={busy} onClick={look}>
          <Icon name="search" size={16} />
          Find jobs
        </button>
      </div>
      <p className="lead">I find jobs that fit you, fit your résumé to each one, and fill in the form. You see everything before it is sent.</p>
      {error && (
        <p className="ask-text gap8" role="alert">
          {error}
        </p>
      )}
      {status}

      <div className="seg job-tabs gap16" role="group" aria-label="Parts of this screen">
        {tabs.map(([id, name, count]) => (
          <button key={id} aria-pressed={shown === id} className={shown === id ? "never" : ""} onClick={() => { setTab(id); setError(""); }}>
            {name}
            {count > 0 && ` ${count}`}
          </button>
        ))}
      </div>

      {shown === "about" && <AboutYou data={data} />}
      {shown === "sources" && (
        <Sources
          data={data}
          run={run}
          onShow={(key) => {
            change({ ...NO_FILTERS, sort: data.filters.sort, from: [key] });
            setTab("matches");
          }}
        />
      )}
      {shown === "list" && <AddJob run={run} />}
      {shown === "list" && data.tracked.length === 0 && <div className="row mute gap16">Save a job, make a résumé for it or fill in its form, and it shows up here.</div>}
      {shown === "list" &&
        stages.map(([stage, name]) => {
          const jobs = data.tracked.filter((item) => item.stage === stage);
          return jobs.length === 0 ? null : (
            <section key={stage}>
              <h2 className="job-stage">
                {name} <span className="mute">{jobs.length}</span>
              </h2>
              {jobs.map((item) => (
                <JobRow
                  key={item.id}
                  job={item}
                  onOpen={() => open(item.id)}
                  note={
                    <>
                      {item.isGone && <span className="sm ask-text">The company took this job off its list</span>}
                      {item.resume?.hasPdf && <span className="sm ok-text">Your résumé for this job is ready</span>}
                      {stage === "applied" && Date.now() - item.since > WEEK_MS && <span className="sm agent-text">You applied {ago(item.since)}. A short, friendly follow-up can help.</span>}
                    </>
                  }
                >
                  <StagePick job={item} run={run} />
                  {["saved", "filled"].includes(stage) && (
                    <button className="btn agent small" onClick={() => (item.resume ? void run("apply", item.id) : open(item.id))}>
                      {item.resume ? "Fill in the form" : "Open"}
                    </button>
                  )}
                </JobRow>
              ))}
            </section>
          );
        })}

      {shown === "matches" && (
        <>
          {data.wishes.titles && (
            <div className="r wrap g8 gap16" role="group" aria-label="Search other sites">
              <button className="btn small" disabled={busy || data.search.busy} onClick={() => void run("search-google")}>
                <Icon name="search" size={15} />
                {data.search.busy ? "Searching Google" : "Search Google for me"}
              </button>
              <span className="mute">or look yourself on</span>
              {searchesFor(data.wishes.titles, data.wishes.places).map(([name, url]) => (
                <button key={name} className="btn line small" onClick={() => openTab(url)}>
                  {name}
                </button>
              ))}
              {data.search.say && (
                <span className="sm" role="status">
                  {data.search.say}
                </span>
              )}
            </div>
          )}
          {data.all > 0 && <YourSituation data={data} run={run} change={change} />}
          {data.reading && !busy && (
            <p className="sm mute gap8" role="status">
              Opening each posting to read all of it: {data.reading.done} of {data.reading.all}
            </p>
          )}
          {data.all > 0 && <Filters data={data} change={change} />}
          {data.found.length === 0 && (
            <div className="row mute gap16">
              {data.all > 0
                ? "No job passes these filters. Take one off above."
                : data.lookedAt
                  ? "Nothing new that fits. Try another kind of job, or add companies in Sources."
                  : "Say what kind of job you want in About you, then press Find jobs."}
            </div>
          )}
          {data.found.slice(0, most).map((item) => (
            <JobRow key={item.id} job={item} onOpen={() => open(item.id)}>
              <button className="btn line small" onClick={() => void run("set-stage", item.id, "saved")}>
                Save
              </button>
              <button className="btn small" onClick={() => open(item.id)}>
                Open
              </button>
            </JobRow>
          ))}
          {data.found.length > most && (
            <button className="btn line gap8" onClick={() => setMost(most + MOST_SHOWN)}>
              Show more
            </button>
          )}
          {data.lookedAt > 0 && (
            <p className="sm mute gap16">
              Last look: {new Date(data.lookedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.
              {data.problems.length > 0 && ` These didn't answer: ${data.problems.join(" ")}`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
