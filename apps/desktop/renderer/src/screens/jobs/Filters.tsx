import { useEffect, useEffectEvent, useState } from "react";
import type { JobFilters, JobsData, JobSource } from "../../api";
import { Icon } from "../../icons";
import { useStored } from "../../hooks";
import { Switch } from "../../ui";
import { kinds, levels, modes, nameIn, NO_FILTERS } from "./names";

function Pick<T extends string | number>(props: { label: string; isBare?: boolean; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <label className="c g4 job-pick">
      {!props.isBare && <span className="sm mute">{props.label}</span>}
      <span className="select filled">
        <select aria-label={props.label} value={String(props.value)} onChange={(event) => props.onChange(props.options.find(([value]) => String(value) === event.target.value)![0])}>
          {props.options.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={15} />
      </span>
    </label>
  );
}

/** Several can be on. None means all. */
function Several<T extends string>(props: { label: string; value: T[]; options: [T, string][]; onChange: (value: T[]) => void }) {
  return (
    <div className="c g4" role="group" aria-label={props.label}>
      <span className="sm mute">{props.label}</span>
      <div className="r wrap g8">
        {props.options.map(([id, name]) => {
          const on = props.value.includes(id);
          return (
            <button key={id} aria-pressed={on} className={on ? "pill on" : "pill"} onClick={() => props.onChange(on ? props.value.filter((item) => item !== id) : [...props.value, id])}>
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const postedNames: [number, string][] = [[0, "Any time"], [1, "Last 24 hours"], [3, "Last 3 days"], [7, "Last 7 days"], [30, "Last 30 days"]];
const payNames: [number, string][] = [[0, "Any pay"], ...[40, 60, 80, 100, 120, 150, 200].map((k): [number, string] => [k * 1000, `$${k}k or more`])];
const yearNames: [number, string][] = [[0, "Any"], [1, "Up to 1 year"], [2, "Up to 2 years"], [3, "Up to 3 years"], [5, "Up to 5 years"], [8, "Up to 8 years"]];
const visaNames: [JobFilters["visa"], string][] = [["any", "Doesn't matter"], ["not-no", "Hide \"no sponsorship\""], ["yes", "Says it sponsors"]];
const citizenNames: [JobFilters["citizen"], string][] = [["any", "Doesn't matter"], ["not-only", "Hide citizens only"], ["not-need", "Hide citizen or green card"], ["only", "Only these"]];
const optNames: [JobFilters["opt"], string][] = [["any", "Doesn't matter"], ["not-no", "Hide \"no OPT\""], ["yes", "Says it takes it"]];
const degreeNames: [JobFilters["degree"], string][] = [["", "Any degree"], ["none", "No degree"], ["bachelor", "Up to a bachelor's"], ["master", "Up to a master's"]];
const fitNames: [number, string][] = [[0, "Any fit"], [50, "50 or more"], [60, "60 or more"], [70, "70 or more"], [80, "80 or more"]];
/** A value from the chat, such as $90k, that isn't in the list. */
const withOwn = (list: [number, string][], value: number, name: string) => (list.some(([item]) => item === value) ? list : [...list, [value, name] as [number, string]]);

/** What each filter that is on says, and what turns it off. */
function filtersOn(filters: JobFilters, sources: JobSource[]) {
  const on: [string, Partial<JobFilters>][] = [];
  if (filters.words) on.push([`"${filters.words}"`, { words: "" }]);
  if (filters.posted) on.push([nameOfNumber(postedNames, filters.posted), { posted: 0 }]);
  for (const id of filters.modes) on.push([nameIn(modes, id)!, { modes: filters.modes.filter((item) => item !== id) }]);
  for (const id of filters.levels) on.push([nameIn(levels, id)!, { levels: filters.levels.filter((item) => item !== id) }]);
  for (const id of filters.kinds) on.push([nameIn(kinds, id)!, { kinds: filters.kinds.filter((item) => item !== id) }]);
  if (filters.pay) on.push([`$${Math.round(filters.pay / 1000)}k or more`, { pay: 0 }]);
  if (filters.years) on.push([nameOfNumber(yearNames, filters.years) || `Up to ${filters.years} years`, { years: 0 }]);
  if (filters.visa !== "any") on.push([visaNames.find(([id]) => id === filters.visa)![1], { visa: "any" }]);
  if (filters.citizen !== "any") on.push([filters.citizen === "only" ? "Citizens or green card only" : citizenNames.find(([id]) => id === filters.citizen)![1], { citizen: "any" }]);
  if (filters.opt !== "any") on.push([filters.opt === "yes" ? "Takes OPT or CPT" : "Hide \"no OPT\"", { opt: "any" }]);
  if (filters.degree) on.push([degreeNames.find(([id]) => id === filters.degree)![1], { degree: "" }]);
  if (filters.onlyVerify) on.push(["E-Verify", { onlyVerify: false }]);
  if (filters.onlyMoving) on.push(["Helps to move", { onlyMoving: false }]);
  if (filters.hideTravel) on.push(["Little travel", { hideTravel: false }]);
  if (filters.hideLanguage) on.push(["English is enough", { hideLanguage: false }]);
  if (filters.fit) on.push([`Fit ${filters.fit} or more`, { fit: 0 }]);
  for (const key of filters.from) on.push([`From ${sources.find((source) => source.key === key)?.name ?? key}`, { from: filters.from.filter((item) => item !== key) }]);
  for (const name of filters.companies) on.push([`Without ${name}`, { companies: filters.companies.filter((item) => item !== name) }]);
  if (filters.onlyNew) on.push(["Only new", { onlyNew: false }]);
  if (filters.hideAgencies) on.push(["No agencies", { hideAgencies: false }]);
  if (filters.hideClearance) on.push(["No clearance", { hideClearance: false }]);
  if (filters.sure) on.push(["Only if it says so", { sure: false }]);
  return on;
}
const nameOfNumber = (list: [number, string][], value: number) => list.find(([item]) => item === value)?.[1] ?? "";

export function Filters({ data, change }: { data: JobsData; change: (filters: Partial<JobFilters>) => void }) {
  const { filters } = data;
  const [open, setOpen] = useStored("jobs.filters", false);
  const [words, setWords] = useState(filters.words);
  const [seen, setSeen] = useState(filters.words);
  const [sent, setSent] = useState(filters.words);
  if (seen !== filters.words) {
    setSeen(filters.words);
    // The answer to an own search. They may have typed on by now.
    if (filters.words !== sent) setWords(filters.words);
  }
  const look = () => {
    setSent(words.trim());
    change({ words: words.trim() });
  };
  // It searches while they type, a moment after the last letter.
  const search = useEffectEvent(look);
  const isSearched = words.trim() === filters.words;
  useEffect(() => {
    if (isSearched) return;
    const timer = setTimeout(search, 350);
    return () => clearTimeout(timer);
  }, [words, isSearched]);
  const on = filtersOn(filters, data.sources);
  const flag = (key: "sure" | "hideFar" | "hideAgencies" | "hideClearance" | "onlyNew" | "onlyVerify" | "onlyMoving" | "hideTravel" | "hideLanguage" | "forMe", label: string) => (
    <span className="r g8">
      <Switch label={label} on={filters[key]} onChange={(value) => change({ [key]: value })} />
      <span>{label}</span>
    </span>
  );
  return (
    <div className="gap16">
      <div className="r g8 job-search">
        <input
          className="field f"
          value={words}
          aria-label="Words in the job"
          placeholder="Search these jobs, such as React"
          onChange={(event) => setWords(event.target.value)}
          onBlur={() => !isSearched && look()}
          onKeyDown={(event) => event.key === "Enter" && look()}
        />
        <Pick label="Sort by" isBare value={filters.sort} options={[["fit", "Best fit first"], ["new", "Newest first"], ["pay", "Best paid first"]]} onChange={(sort) => change({ sort })} />
        <button className={open ? "btn" : "btn line"} aria-expanded={open} onClick={() => setOpen(!open)}>
          Filters{on.length > 0 ? ` (${on.length})` : ""}
        </button>
      </div>
      {open && (
        <div className="box c g16 gap8 job-filters">
          <div className="job-picks">
            <Pick label="Posted" value={filters.posted} options={postedNames} onChange={(posted) => change({ posted })} />
            <Pick label="Pay a year" value={filters.pay} options={withOwn(payNames, filters.pay, `$${filters.pay.toLocaleString("en-US")} or more`)} onChange={(pay) => change({ pay })} />
            <Pick label="Experience asked for" value={filters.years} options={withOwn(yearNames, filters.years, `Up to ${filters.years} years`)} onChange={(years) => change({ years })} />
            <Pick label="Visa" value={filters.visa} options={visaNames} onChange={(visa) => change({ visa })} />
            <Pick label="US citizenship" value={filters.citizen} options={citizenNames} onChange={(citizen) => change({ citizen })} />
            <Pick label="OPT or CPT" value={filters.opt} options={optNames} onChange={(opt) => change({ opt })} />
            <Pick label="Degree asked for" value={filters.degree} options={degreeNames} onChange={(degree) => change({ degree })} />
            <Pick label="Fit" value={filters.fit} options={withOwn(fitNames, filters.fit, `${filters.fit} or more`)} onChange={(fit) => change({ fit })} />
          </div>
          <Several label="Where you work" value={filters.modes} options={modes} onChange={(value) => change({ modes: value })} />
          <Several label="Level" value={filters.levels} options={levels} onChange={(value) => change({ levels: value })} />
          <Several label="Kind of work" value={filters.kinds} options={kinds} onChange={(value) => change({ kinds: value })} />
          <div className="job-flags">
            {flag("onlyNew", "Only new since the last look")}
            {flag("forMe", "Hide jobs I can't get")}
            {flag("hideFar", "Hide remote jobs closed to my country")}
            {flag("hideAgencies", "Hide staffing agencies")}
            {flag("hideClearance", "Hide jobs that need a security clearance")}
            {flag("onlyVerify", "Only companies in E-Verify")}
            {flag("onlyMoving", "Only with help to move")}
            {flag("hideTravel", "Hide jobs with a lot of travel")}
            {flag("hideLanguage", "Hide jobs that need another language")}
            {flag("sure", "Hide jobs that don't say")}
          </div>
          <p className="sm mute">Many postings leave out the pay or the level. Those stay in, unless you hide jobs that don't say.</p>
        </div>
      )}
      <div className="r wrap g8 job-count" role="group" aria-label="Filters that are on">
        <span className="mute" role="status">
          {data.found.length === data.all ? `${data.all} jobs` : `${data.found.length} of ${data.all} jobs`}
        </span>
        {on.map(([name, off]) => (
          <button key={name} className="pill on" title={`Turn off: ${name}`} onClick={() => change(off)}>
            {name}
            <Icon name="x" size={13} />
          </button>
        ))}
        {on.length > 0 && (
          <button className="link sm" onClick={() => change({ ...NO_FILTERS, sort: filters.sort })}>
            Clear all
          </button>
        )}
      </div>
    </div>
  );
}
