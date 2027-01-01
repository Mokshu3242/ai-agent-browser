import type { SitePermission } from "./api";

export const permissionNames: Record<SitePermission, string> = {
  downloads: "Downloads",
  camera: "Camera",
  microphone: "Microphone",
  notifications: "Notifications",
  clipboard: "Copy to clipboard",
};

/** Whether a page looks like it is about one job, by its address. */
export function isJobPage(link: string) {
  if (!URL.canParse(link)) return false;
  const { hostname, pathname, searchParams, protocol } = new URL(link);
  if (protocol !== "https:") return false;
  if (/(^|\.)linkedin\.com$/.test(hostname)) return pathname.startsWith("/jobs/view/") || searchParams.has("currentJobId");
  if (/(^|\.)indeed\./.test(hostname)) return searchParams.has("jk") || searchParams.has("vjk");
  if (/(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|icims\.com|workable\.com)$/.test(hostname)) return pathname.split("/").filter(Boolean).length > 1;
  if ([...searchParams.keys()].some((key) => /^(job_?id|gh_jid|req_?id|jid)$/i.test(key))) return true;
  return (/^(jobs|careers?)\./.test(hostname) && pathname.length > 4) || /\/(jobs?|careers?|positions?|openings?|vacanc(y|ies)|job-listing|viewjob)\/.*[\w-]{3,}/i.test(pathname);
}

/** The same search on sites that only the user may look through. Each opens in a tab. */
export function searchesFor(titles: string, places: string): [string, string][] {
  const title = titles.split(/[,;\n]/)[0].trim();
  // "Boston, MA" is one place, and "Boston, New York" are two.
  const [first, second = ""] = places.split(/[,;\n]/).map((part) => part.trim());
  const place = /^[A-Z]{2}$/.test(second) ? `${first}, ${second}` : first;
  const to = (base: string, words: Record<string, string>) => `${base}?${new URLSearchParams(words)}`;
  return [
    ["LinkedIn", to("https://www.linkedin.com/jobs/search/", { keywords: title, location: place, f_TPR: "r604800" })],
    ["Indeed", to("https://www.indeed.com/jobs", { q: title, l: place, fromage: "7" })],
  ];
}
