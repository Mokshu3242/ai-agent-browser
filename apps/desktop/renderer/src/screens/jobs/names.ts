import type { FoundJob, JobDetails, JobFilters, JobKind, JobLevel, JobMode, JobStage } from "../../api";

/** Does something with the jobs. False if it went wrong. */
export type Do = (name: string, ...input: unknown[]) => Promise<boolean>;

export const stages: [JobStage, string][] = [
  ["saved", "Saved"],
  ["filled", "Filled in, not sent"],
  ["applied", "Applied"],
  ["interview", "Interview"],
  ["offer", "Offer"],
  ["closed", "Closed"],
];
export const modes: [JobMode, string][] = [["remote", "Remote"], ["hybrid", "Hybrid"], ["office", "On site"]];
export const levels: [JobLevel, string][] = [["intern", "Intern"], ["entry", "Entry level"], ["mid", "Mid level"], ["senior", "Senior"], ["lead", "Lead or manager"]];
export const kinds: [JobKind, string][] = [["full", "Full time"], ["part", "Part time"], ["contract", "Contract"], ["intern", "Internship"]];
export const nameIn = (list: [string, string][], id: string) => list.find(([key]) => key === id)?.[1];

/** No filter is on. */
export const NO_FILTERS: JobFilters = {
  words: "", sort: "fit", posted: 0, modes: [], levels: [], kinds: [], pay: 0, years: 0, visa: "any", fit: 0, from: [], companies: [],
  sure: false, hideFar: true, hideAgencies: false, hideClearance: false, onlyNew: false,
  citizen: "any", opt: "any", degree: "", onlyVerify: false, onlyMoving: false, hideTravel: false, hideLanguage: false, forMe: true,
};

export const ago = (time: number) => {
  const days = Math.floor((Date.now() - time) / 86_400_000);
  return !time ? "" : days < 1 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};
export const openTab = (url: string) => void window.browserAPI.openInTab?.(url);

/** What the reasons say already isn't said again. */
const SAID: [RegExp, RegExp][] = [
  [/^\d+\+ years$/, /^Asks for \d+\+ years/],
  [/^No visa sponsorship$/, /^Doesn't sponsor visas/],
  [/^US citizens or green card only$/, /^Only for US citizens/],
  [/^US citizens only$/, /^Only for US citizens/],
  [/^No OPT or CPT$/, /^Doesn't take OPT/],
  [/^Needs a clearance$/, /^Needs a security clearance/],
  [/^Asks for a PhD$/, /^Asks for a PhD/],
  [/^Senior$/, /^A senior role/],
  [/^Lead or manager$/, /^A lead role/],
  [/^Intern$/, /^An internship/],
];
/** Whether the reasons say when it was posted. */
export const saysAge = ({ against = [] }: FoundJob) => against.some((why) => /^Posted \d+ days ago/.test(why));
/** The reasons that a row doesn't show in another line: the place, the level, visas and how new it is. */
export const shortWhy = ({ why, against = [] }: FoundJob) =>
  why.filter((item) => !against.includes(item) && !/^(Entry level|Open to new graduates|Sponsors visas|New this week|Remote)$/.test(item));

/** The facts of a job in a few words each. */
export const factsIn = ({ facts, pay, against = [] }: FoundJob) =>
  [
    nameIn(modes, facts.mode),
    nameIn(levels, facts.level),
    facts.newGrad && "New grads welcome",
    facts.kind !== facts.level && nameIn(kinds, facts.kind),
    facts.years !== null && facts.years > 0 && `${facts.years}+ years`,
    pay,
    facts.visa === "yes" && "Sponsors visas",
    facts.visa === "no" && "No visa sponsorship",
    facts.citizenOnly ? "US citizens only" : facts.citizens && "US citizens or green card only",
    facts.opt === "yes" && "Takes OPT or CPT",
    facts.opt === "no" && "No OPT or CPT",
    facts.verify && "E-Verify",
    facts.clearance && "Needs a clearance",
    facts.phd && "Asks for a PhD",
    facts.agency && "Agency",
  ].filter((fact) => typeof fact === "string" && fact !== "" && !SAID.some(([one, other]) => one.test(fact) && against.some((why) => other.test(why)))) as string[];

const degreeNames: Record<string, string> = { none: "No degree needed", bachelor: "Bachelor's", master: "Master's", phd: "PhD" };
/** The details of a posting as label, value and the sentence that says so. */
export function detailsOf({ citizen, verify, opt, degree, language, travel, moving, deadline, start }: JobDetails): [string, string, string][] {
  const rows: [string, string, string][] = [
    ["Who may apply", citizen && "US citizens only", citizen],
    ["OPT or CPT", { yes: "Yes", no: "No" }[opt.value] ?? "", opt.quote],
    ["E-Verify", verify && "Yes", verify],
    ["Degree", degreeNames[degree.value] ?? "", degree.quote],
    ["Language", language.value, language.quote],
    ["Travel", travel.value === null ? "" : travel.value === 0 ? "None" : `Up to ${travel.value}%`, travel.quote],
    ["Help to move", { yes: "Yes", no: "No" }[moving.value] ?? "", moving.quote],
    ["Apply by", deadline.value, deadline.quote],
    ["Starts", start.value, start.quote],
  ];
  return rows.filter(([, value]) => value !== "");
}
