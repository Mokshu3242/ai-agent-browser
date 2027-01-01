import { useState, type ReactNode } from "react";
import type { TeamBoard, TeamReport } from "../api";
import { Icon } from "../icons";
import type { Task } from "./useTask";

const partStates = {
  open: ["circle-dashed", "Waiting"],
  claimed: ["arrow-right", "Working on it"],
  done: ["check", "Done"],
  missing: ["x", "Nothing found"],
} as const;
/** Findings of a part that show before "Show all". */
const FIRST = 3;

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host.replace(/^www\./, "") : "");

function PageLink({ url, title, children }: { url: string; title: string; children: ReactNode }) {
  return (
    <button className="link" title={title || url} onClick={() => void window.browserAPI.openInTab?.(url)}>
      {children}
    </button>
  );
}

function Marks({ numbers, report }: { numbers: number[]; report: TeamReport }) {
  return numbers.map((number) => {
    const { url, site, title } = report.sources[number - 1];
    return (
      <span key={number} className="sm">
        {" "}
        <PageLink url={url} title={`${site}, ${title}`}>
          [{number}]
        </PageLink>
      </span>
    );
  });
}

function Report({ report }: { report: TeamReport }) {
  const { names, direct, rows, points, unsure, general, sources } = report;
  return (
    <section className="team-report" aria-label="The answer">
      {direct && (
        <p className="team-direct">
          {direct.text}
          <Marks numbers={direct.sources} report={report} />
        </p>
      )}
      {direct && !direct.isChecked && <p className="sm ask-text">This doesn't say which facts it rests on, so check it against what they found.</p>}
      {rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <td />
              {names.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ point, cells }) => (
              <tr key={point}>
                <th scope="row">{point}</th>
                {cells.map((cell, index) => (
                  <td key={index} className={cell ? "" : "mute"}>
                    {cell ? cell.text : "Not found"}
                    {cell && <Marks numbers={cell.sources} report={report} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {points.map((point, index) => (
        <p key={index}>
          {point.text}
          <Marks numbers={point.sources} report={report} />
        </p>
      ))}
      {unsure.length > 0 && (
        <div>
          <h4>What is unsure</h4>
          {unsure.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      )}
      {general.length > 0 && (
        <div>
          <h4>From what the model knows, not checked</h4>
          {general.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      )}
      {sources.length > 0 && (
        <div>
          <h4>Sources</h4>
          {sources.map(({ url, site, title }, index) => (
            <p key={url} className="mute">
              [{index + 1}]{" "}
              <PageLink url={url} title={title}>
                {site}
              </PageLink>
              {title && `, ${title}`}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

function PartFindings({ findings }: { findings: TeamBoard["findings"] }) {
  const [all, setAll] = useState(false);
  const newest = findings.toReversed();
  return (
    <>
      {(all ? newest : newest.slice(0, FIRST)).map(({ id, text, quote, url, title, by, doubts }) => (
        <div key={id} className="team-found">
          <span>{text}</span>
          {quote !== text && <q className="sm mute">{quote}</q>}
          <span className="sm mute">
            <PageLink url={url} title={title}>
              {hostOf(url)}
            </PageLink>
            , {by}
          </span>
          {doubts.map((doubt, index) => (
            <span key={index} className="sm ask-text">
              {doubt.by} doubts this: {doubt.why}
            </span>
          ))}
        </div>
      ))}
      {newest.length > FIRST && (
        <button className="btn line small gap8" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${newest.length}`}
        </button>
      )}
    </>
  );
}

/** The whole board, where the page would be. The answer goes on top once it is there. */
export function TeamView({ task, board }: { task: Task; board: TeamBoard }) {
  const { members, parts, findings, now, report } = board;
  const working = task.state === "working";
  return (
    <div className="team" aria-label="The team's board" role="region">
      <header>
        <h2>{task.goal}</h2>
        <p className={working ? "agent-text" : "mute"} role="status">
          {working ? now || "The team looks at the task" : task.state === "stopped" ? "You stopped it" : "The team is done"}
        </p>
      </header>
      {report && <Report report={report} />}
      <section aria-label="The team">
        <h4>The team</h4>
        <div className="team-members">
          {members.map(({ id, role, model, state, doing, why }) => (
            <div key={id} className={state === "out" ? "team-member mute" : "team-member"} title={model}>
              <span className="r g8 b">
                <span className={state === "in" && working ? "dot agent" : "dot"} />
                {role}
              </span>
              <span className="sm mute">{doing}</span>
              {why && state === "in" && <span className="sm mute">Joined because: {why}</span>}
              <span className="sm mute team-model">{model}</span>
            </div>
          ))}
        </div>
      </section>
      {parts.length > 0 && (
        <section aria-label="Parts of the task">
          <h4>What they find out</h4>
          <div className="team-parts">
            {parts.map(({ id, text, state, by }) => {
              const [icon, label] = partStates[state];
              return (
                <div key={id} className="team-part">
                  <span className="r g8 b">
                    <Icon name={icon} size={15} />
                    <span className="f">{text}</span>
                  </span>
                  <span className="sm mute">{by ? `${label}, ${by}` : label}</span>
                  <PartFindings findings={findings.filter(({ part }) => part === id)} />
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/** The team in the side panel: who does what now, one line each. */
export function TeamLines({ board, working }: { board: TeamBoard; working: boolean }) {
  return (
    <div className="team-lines gap16" aria-label="The team">
      {board.members
        .filter(({ state }) => state === "in")
        .map(({ id, role, doing }) => (
          <div key={id} title={doing}>
            <span className={working ? "dot agent" : "dot"} />
            <span className="b">{role}</span>
            <span className="mute">{doing}</span>
          </div>
        ))}
    </div>
  );
}
