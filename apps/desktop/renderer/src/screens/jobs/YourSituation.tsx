import type { JobFilters, JobsData } from "../../api";
import { Icon } from "../../icons";
import type { Do } from "./names";

/** Where they look and whether they need a visa there, and what that hides. It asks when they haven't said. */
export function YourSituation({ data, run, change }: { data: JobsData; run: Do; change: (filters: Partial<JobFilters>) => void }) {
  const { visa, why, country, city, hidden } = data.situation;
  if (!country) return null;
  const say = (status: "international" | "local") => void run("set-about", { wishes: { status } });
  if (visa === "ask") {
    return (
      <div className="job-news" role="group" aria-label="Your visa">
        <Icon name="globe" size={16} />
        <span className="f">
          {why && `${why} `}Do you need a visa to work in {country}, now or later?
        </span>
        <button className="btn small" onClick={() => say("international")}>
          Yes
        </button>
        <button className="btn small" onClick={() => say("local")}>
          No
        </button>
      </div>
    );
  }
  const isOn = data.filters.forMe;
  if (isOn && hidden === 0) return null;
  const where = `You look in ${country}${city ? ` and live in ${city}` : ""}${visa === "needs" ? ", and you need a visa" : ""}.`;
  const what = visa === "needs" ? "in other countries, or closed to people who need a visa" : "in other countries";
  return (
    <div className="job-news" role="group" aria-label="Your situation">
      <Icon name="globe" size={16} />
      <span className="f">
        {where} {isOn ? `I hid ${hidden === 1 ? "1 job that is" : `${hidden} jobs that are`} ${what}.` : `This list also has jobs that are ${what}.`}
      </span>
      <button className="btn small" onClick={() => change({ forMe: !isOn })}>
        {isOn ? "Show them" : "Hide them"}
      </button>
    </div>
  );
}
