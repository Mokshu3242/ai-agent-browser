// The job on a page that the user has open, for the list of their jobs. It only looks when
// the user presses the button, and only at that one page.

const { postingIn } = require("./listings.cjs");
const { postingFrom } = require("./job-details.cjs");
const { line } = require("./plain-text.cjs");

const isOn = (host, site) => host === site || host.endsWith(`.${site}`);
const isLinkedIn = (host) => isOn(host, "linkedin.com");
const isIndeed = (host) => /(^|\.)indeed\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host);

/** The address of the one job. On a list with a job beside it, that is another page. "" if none is open. */
function ownPage(link) {
  const url = new URL(link);
  if (isLinkedIn(url.hostname)) {
    const id = /^\/jobs\/view\/(?:[^/]*-)?(\d+)/.exec(url.pathname)?.[1] ?? /^\d+$/.exec(url.searchParams.get("currentJobId") ?? "")?.[0];
    return id ? `https://www.linkedin.com/jobs/view/${id}/` : "";
  }
  if (isIndeed(url.hostname)) {
    const id = /^[\da-f]+$/i.exec(url.searchParams.get("jk") ?? url.searchParams.get("vjk") ?? "")?.[0];
    return id ? `https://${url.hostname}/viewjob?jk=${id}` : "";
  }
  return url.href;
}
/** Whether that address is already open, whatever else is in it. */
const isOpen = (link, own) => {
  const [a, b] = [new URL(link), new URL(own)];
  if (isLinkedIn(a.hostname)) return a.pathname.startsWith("/jobs/view/");
  return isIndeed(a.hostname) ? a.pathname === b.pathname : true;
};

/** These want a person to open each job, so the app never opens one there by itself. */
const isForPeople = (link) => URL.canParse(link) && (isLinkedIn(new URL(link).hostname) || isIndeed(new URL(link).hostname));

const isGoogle = (link) => URL.canParse(link) && /^www\.google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(new URL(link).hostname);
const JOB_SITES = ["linkedin.com/jobs/view", "indeed.com/viewjob", "boards.greenhouse.io", "job-boards.greenhouse.io", "jobs.lever.co", "jobs.ashbyhq.com", "myworkdayjobs.com"];
/** One search on Google for the jobs of the last week. */
const placesFor = (place) => {
  const all = place.split(/\s*[,;]\s*/).filter(Boolean).slice(0, 4);
  return all.length < 2 ? place : `(${all.map((one) => `"${one.replace(/"/g, "")}"`).join(" OR ")})`;
};
const googleFor = (title, place) => `https://www.google.com/search?${new URLSearchParams({ q: `"${title.replace(/"/g, "")}" ${placesFor(place)} (${JOB_SITES.map((site) => `site:${site}`).join(" OR ")})`.replace(/ +/g, " "), tbs: "qdr:w", num: "50" })}`;
/** Runs in the page. The results that the user sees there. */
const RESULTS = `[...document.querySelectorAll("a[href] h3")].slice(0, 100).map((name) => ({ title: name.textContent.slice(0, 300), url: name.closest("a").href.slice(0, 2000) }))`;

/** The single jobs in the results, with what their titles name. */
function jobsInResults(results) {
  const seen = new Set();
  return (Array.isArray(results) ? results : []).flatMap((item) => {
    const link = String(item?.url ?? "");
    const inner = isGoogle(link) ? new URL(link).searchParams.get("url") ?? new URL(link).searchParams.get("q") ?? "" : link;
    if (!URL.canParse(inner) || new URL(inner).protocol !== "https:" || isGoogle(inner)) return [];
    const url = ownPage(inner);
    // A board's list of all its jobs isn't a job.
    if (!url || seen.has(url) || new URL(url).pathname.split("/").filter(Boolean).length < (isForPeople(url) ? 1 : 2)) return [];
    seen.add(url);
    const title = String(item.title ?? "").replace(/\s+-\s+LinkedIn\b.*$/i, " | LinkedIn").replace(/\s*(\.\.\.|…)\s*$/, "");
    return [{ url, ...namesIn(title, new URL(url).hostname) }];
  });
}

/** What the title of the page names. */
function namesIn(title, host) {
  const said = line(title, 300).replace(/^\(\d+\+?\)\s*/, "");
  if (isLinkedIn(host)) {
    const rest = said.replace(/\s*\|\s*LinkedIn\s*$/i, "");
    const guest = /^(.+?) hiring (.+?)(?: in (.+))?$/.exec(rest);
    if (guest) return { company: guest[1], title: guest[2], place: guest[3] ?? "" };
    if (/\s\|\s/.test(rest)) {
      const [name, company = ""] = rest.split(/\s+\|\s+/);
      return { title: name, company, place: "" };
    }
    // "ML Engineer (Remote) at Acme — Boston - Jobs" is how Google shows them.
    const short = rest.replace(/\s+[-–—]\s+Jobs$/i, "");
    const at = /^(.+?) at (.+?)(?:\s+[–—]\s+(.+))?$/.exec(short);
    if (at) return { title: at[1], company: at[2], place: at[3] ?? "" };
    const [name, company = ""] = short.split(/\s+[-–—]\s+(?!.*\s[-–—]\s)/);
    return { title: name, company, place: "" };
  }
  if (isIndeed(host)) {
    const [name, place = ""] = said.replace(/\s+[-|]\s+Indeed(\.com)?\s*$/i, "").split(/\s+-\s+(?=[^-]*$)/);
    return { title: name, company: "", place };
  }
  const at = /^(?:Job [Aa]pplication for )?(.+?) (?:at|@) ([^|]+?)(?:\s+[|–-].*)?$/.exec(said);
  if (at) return { title: at[1], company: at[2], place: "" };
  const [name, company = ""] = said.split(/\s+[|–-]\s+/);
  return { title: name, company, place: "" };
}

/**
 * @param {{ url: string, title: string, text: string, data: string[], site: string }} page `data` is what it has for search engines.
 * @returns {{ title: string, company: string, place: string, text: string } | null}
 */
function jobOn({ url, title, text, data, site }) {
  const said = postingIn(data.map((json) => `<script type="application/ld+json">${json}</script>`).join(""));
  if (said?.title && said.company && said.text) return said;
  const names = namesIn(title, new URL(url).hostname);
  // The line under the title often names the company.
  const lines = text.split("\n").map((item) => item.trim()).filter(Boolean);
  const under = isIndeed(new URL(url).hostname) ? lines[lines.findIndex((item) => item.startsWith(names.title)) + 1] : "";
  const job = { title: said?.title || names.title, company: said?.company || names.company || under || site, place: said?.place || names.place };
  const words = said?.text || postingFrom(text, job.title);
  return job.title && job.company && words ? { ...said, ...job, text: words } : null;
}

module.exports = { googleFor, isForPeople, isGoogle, isOpen, jobOn, jobsInResults, ownPage, RESULTS };
