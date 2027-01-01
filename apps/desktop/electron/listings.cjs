// Reads jobs out of things that people publish as a file or a page: the lists on GitHub,
// RSS and Atom feeds, and the facts that a posting has for search engines. No model is
// asked. Everything in here is someone else's text, so it is only looked through once,
// from start to end, however strange it is.

const { line, plain, unescape } = require("./plain-text.cjs");

const DAY_MS = 86_400_000;
const LIMITS = { rows: 20_000, cell: 6_000, feed: 2_000, scripts: 40 };

/** The parts between `<tag …>` and `</tag>`, without looking into them. */
function rowsOf(xml, tag, most = LIMITS.feed) {
  const rows = [];
  let at = 0;
  while (rows.length < most) {
    const start = xml.indexOf(`<${tag}`, at);
    if (start < 0) break;
    at = start + tag.length + 1;
    // "<item" is also the start of "<items".
    if (!/[\s>/]/.test(xml[at] ?? "")) continue;
    const open = xml.indexOf(">", at);
    if (open < 0) break;
    if (xml[open - 1] === "/") {
      rows.push("");
      at = open + 1;
      continue;
    }
    const end = xml.indexOf(`</${tag}>`, open);
    if (end < 0) break;
    rows.push(xml.slice(open + 1, end));
    at = end + tag.length + 3;
  }
  return rows;
}
const CDATA = "<![CDATA[";
/** What the first `<tag>` says, or "". */
function valueOf(xml, tag) {
  const raw = (rowsOf(xml, tag, 1)[0] ?? "").trim();
  if (!raw.startsWith(CDATA)) return unescape(raw);
  const end = raw.indexOf("]]>");
  return raw.slice(CDATA.length, end < 0 ? undefined : end).trim();
}

/** "Engineer at Acme" and "Acme: Engineer" name the company too. */
function splitTitle(title, company) {
  const at = title.lastIndexOf(" at ");
  if (at > 2 && title.length - at < 64) return { title: title.slice(0, at).trim(), company: title.slice(at + 4).trim() };
  const colon = title.indexOf(": ");
  if (!company && colon > 1 && colon < 40) return { title: title.slice(colon + 2).trim(), company: title.slice(0, colon).trim() };
  return { title, company };
}
/** The jobs of an RSS or Atom feed, or null if it is something else. */
function readFeed(xml, name = "") {
  const start = xml.slice(0, 3_000);
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(start)) return null;
  const isAtom = /<feed[\s>]/i.test(start);
  return rowsOf(xml, isAtom ? "entry" : "item").map((item) => {
    const given = plain(valueOf(item, "title"));
    const said = plain(valueOf(item, "company") || valueOf(item, "job:company") || valueOf(item, "job_listing:company"));
    const { title, company } = said ? { title: given, company: said } : splitTitle(given, "");
    const url = isAtom ? unescape(/<link\b[^<>]{0,600}?\bhref=["']([^"'<>]{1,2000})["']/i.exec(item)?.[1] ?? "") : valueOf(item, "link") || valueOf(item, "guid");
    return {
      title, company: company || name, url: url.trim(),
      place: plain(valueOf(item, "location") || valueOf(item, "job:location") || valueOf(item, "job_listing:location") || valueOf(item, "region")),
      text: valueOf(item, "content:encoded") || valueOf(item, "description") || valueOf(item, "content") || valueOf(item, "summary"),
      time: valueOf(item, "pubDate") || valueOf(item, "published") || valueOf(item, "updated") || valueOf(item, "dc:date"),
    };
  });
}
/** What a feed calls itself. */
const feedName = (xml) => line(plain(valueOf(xml.slice(0, 20_000), "title")), 60);

/** The day of "13d", "2mo", "Today" or "Dec 31". */
function dayOf(said, now) {
  const text = said.trim().toLowerCase().replace(/^(first seen|posted|added) /, "");
  if (/^(today|just now|new)$/.test(text)) return now;
  if (text === "yesterday") return now - DAY_MS;
  const ago = /^(\d{1,3})\s?(mo|m|h|d|w|y)[a-z]*(?: ago)?$/.exec(text);
  if (ago) return now - ago[1] * { mo: 30 * DAY_MS, m: 60_000, h: 3_600_000, d: DAY_MS, w: 7 * DAY_MS, y: 365 * DAY_MS }[ago[2]];
  if (!/^[a-z]{3,9}\.? \d{1,2}(,? \d{4})?$|^\d{4}-\d\d-\d\d|^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(text)) return 0;
  const time = Date.parse(/\d{4}/.test(text) || text.includes("/") ? text : `${text} ${new Date(now).getFullYear()}`);
  if (!Number.isFinite(time)) return 0;
  // "Dec 31" on the first of January was yesterday.
  if (time <= now + 2 * DAY_MS) return time;
  const before = new Date(time);
  before.setFullYear(before.getFullYear() - 1);
  return before.getTime();
}

/** The cells of one row of a table in Markdown. A "\|" is a part of the words. */
const cellsOf = (row) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, "|").trim().slice(0, LIMITS.cell));
/** Web addresses in a cell, in their order, without the ones of pictures. */
const linksIn = (cell) =>
  [...cell.matchAll(/\bhref=["'](https:\/\/[^"'\s<>]+)["']|(?<!!\[[^\]]{0,200})\]\((https:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)/gi)]
    .map(([, one, other]) => (one ?? other).replace(/&amp;/g, "&"))
    .filter((url) => !/\.(png|svg|jpe?g|gif)(\?|$)/i.test(url));
const wordsIn = (cell) =>
  line(plain(cell.replace(/!\[[^\]]{0,300}\]\([^()]{0,2000}\)/g, " ").replace(/\[([^\]]{0,400})\]\([^()]{0,2000}\)/g, "$1").replace(/<\/?br\s*\/?>/gi, "; ").replace(/<summary>[^<>]{0,60}<\/summary>/gi, " ")).replace(/\*\*|__|`/g, "").replace(/\s+;/g, ";"), 1_000);
const PARTS = [
  ["company", /\b(company|employer|organi[sz]ation)\b/i],
  ["title", /\b(role|title|position|job)\b/i],
  ["place", /\b(location|place|city|where)\b/i],
  ["pay", /\b(salary|pay|compensation)\b/i],
  ["visa", /\b(visa|sponsor\w*|h-?1b)\b/i],
  ["mode", /\b(work model|work type|remote|mode|workplace)\b/i],
  ["day", /^(?!.*\b(grad\w*|start|deadline)\b).*\b(date|posted|age|added|seen)\b/i],
  ["link", /\b(apply|links?|application|posting|url|actions?)\b/i],
  ];
/** Which cell says what, from the row at the top of a table. Null if it isn't a table of jobs. */
function partsOf(cells) {
  const parts = {};
  cells.forEach((cell, index) => {
    const name = PARTS.find(([key, pattern]) => !(key in parts) && pattern.test(wordsIn(cell)))?.[0];
    if (name) parts[name] = index;
  });
  return "company" in parts && "title" in parts ? parts : null;
}
/** Sites that only stand between the list and the real posting. */
const BETWEEN = /(^|\.)(simplify\.jobs|applyguy\.ai|jobright\.ai|swelist\.com)$/;
const MARKS = /[\u{1f1e6}-\u{1f1ff}\u{1f300}-\u{1faff}\u2600-\u27bf\ufe0f\u200d]/gu;
/** The jobs in the tables of a page in Markdown, like the README of a list on GitHub. */
function readTables(text, now = Date.now()) {
  const jobs = [];
  let parts = null;
  let company = "";
  const add = (cells) => {
    const say = (name) => (name in parts ? wordsIn(cells[parts[name]] ?? "") : "");
    const all = cells.join(" ");
    const named = say("company").replace(MARKS, "").trim();
    // An arrow is the company of the row above.
    if (!/^(↳|⤷|└|"|-)?$/.test(named)) company = named;
    const title = say("title").replace(MARKS, "").replace(/\s+/g, " ").trim();
    const links = [parts.link, parts.title].flatMap((index) => (index === undefined ? [] : linksIn(cells[index] ?? "")));
    const url = links.find((link) => URL.canParse(link) && !BETWEEN.test(new URL(link).hostname)) ?? links[0];
    // A lock is what most lists put on a job that is closed.
    if (!title || !company || !url || (all.includes("🔒") && !linksIn(cells[parts.link] ?? "").length) || /🔒/.test(cells[parts.title])) return;
    const visa = say("visa");
    const mode = say("mode").toLowerCase();
    const pay = say("pay");
    const [, sign, low, k, by] = /^([$€£])(\d{1,3}(?:,\d{3})+|\d{2,6}(?:\.\d{1,2})?)\s?(k)?\s?\/\s?(hr|hour|yr|year)$/i.exec(pay) ?? [];
    const amount = low && Number(low.replace(/,/g, "")) * (k ? 1_000 : 1);
    jobs.push({
      title, company, url, place: say("place"), pay, time: dayOf(say("day"), now), text: "",
      says: {
        mode: /remote/.test(mode) ? "remote" : /hybrid/.test(mode) ? "hybrid" : /on.?site|office/.test(mode) ? "office" : "",
        ...(amount ? { min: amount, max: amount, currency: { $: "USD", "€": "EUR", "£": "GBP" }[sign], period: /^h/i.test(by) ? "hour" : "year" } : { pay }),
        visa: /🛂/.test(all) || /\b(no|not|doesn'?t)\b/i.test(visa) ? "no" : /\b(yes|sponsors?|offers?)\b|✅/i.test(visa) ? "yes" : "",
        citizens: all.includes("🇺🇸"),
      },
    });
  };
  let top = null;
  for (const row of text.split("\n")) {
    if (jobs.length >= LIMITS.rows) break;
    if (!row.trim().startsWith("|") || row.length > 30_000) {
      parts = null;
      top = null;
      continue;
    }
    const cells = cellsOf(row);
    if (!top) top = cells;
    else if (cells.every((cell) => /^:?-+:?$/.test(cell))) parts = partsOf(top);
    else if (parts) add(cells);
  }
  // Some lists write their tables in HTML.
  for (const table of rowsOf(text, "table", 60)) {
    company = "";
    parts = null;
    for (const row of rowsOf(table, "tr", LIMITS.rows)) {
      if (!parts) parts = partsOf(rowsOf(row, "th", 20));
      else if (jobs.length < LIMITS.rows) add(rowsOf(row, "td", 20));
    }
  }
  return jobs;
}

/** The jobs of a `listings.json`, which several big lists on GitHub have. */
function readListings(all) {
  if (!Array.isArray(all) || !all.some((item) => item?.company_name && item.title && item.url)) return null;
  return all.filter((item) => item && item.active !== false && item.is_visible !== false).map((item) => {
    const degrees = Array.isArray(item.degrees) ? item.degrees : [];
    const sponsor = String(item.sponsorship ?? "");
    return {
      title: item.title, company: item.company_name, url: item.url, time: item.date_posted, text: "",
      place: (Array.isArray(item.locations) ? item.locations : []).join("; "),
      says: { visa: /not offer/i.test(sponsor) ? "no" : /^offers/i.test(sponsor) ? "yes" : "", citizens: /citizen/i.test(sponsor), phd: degrees.length > 0 && degrees.every((degree) => /ph\.?d/i.test(degree)) },
    };
  });
}

const UNITS = { HOUR: "hour", DAY: "day", WEEK: "week", MONTH: "month", YEAR: "year" };
const first = (value) => (Array.isArray(value) ? value[0] : value);
/** The posting that a page describes for search engines, or null. */
function postingIn(html) {
  let at = 0;
  for (let i = 0; i < LIMITS.scripts; i++) {
    const start = html.indexOf("<script", at);
    const open = start < 0 ? -1 : html.indexOf(">", start);
    const end = open < 0 ? -1 : html.indexOf("</script", open);
    if (end < 0) return null;
    at = end;
    if (!html.slice(start, open).toLowerCase().includes("application/ld+json")) continue;
    let said;
    try {
      // Line breaks inside of a text aren't allowed there, but some sites have them.
      said = JSON.parse(html.slice(open + 1, end).replace(/[\u0000-\u001f]+/g, " "));
    } catch {
      continue;
    }
    const isPosting = (item) => [item?.["@type"]].flat().includes("JobPosting");
    const job = [said, said?.["@graph"]].flat().filter(Boolean).find(isPosting);
    if (!job) continue;
    const place = [job.jobLocation].flat().filter(Boolean).slice(0, 20).map((item) => {
      const where = first(item.address) ?? item;
      if (typeof where === "string") return where;
      const country = where.addressCountry?.name ?? where.addressCountry;
      return [where.addressLocality, where.addressRegion, country].filter((part) => typeof part === "string" && part).join(", ");
    });
    const isRemote = /telecommute/i.test(job.jobLocationType ?? "");
    const pay = first(job.baseSalary);
    const range = pay?.value ?? {};
    return {
      title: plain(job.title), company: plain(job.hiringOrganization?.name ?? (typeof job.hiringOrganization === "string" ? job.hiringOrganization : "")),
      place: [...new Set(place)].filter(Boolean).join("; "), remote: isRemote, text: job.description, time: job.datePosted,
      says: { mode: isRemote ? "remote" : "", kind: [job.employmentType].flat().filter(Boolean).join(" ").replace(/_/g, " ").toLowerCase(), min: range.minValue ?? range.value, max: range.maxValue ?? range.value, currency: pay?.currency, period: UNITS[String(range.unitText).toUpperCase()] ?? "year" },
    };
  }
  return null;
}

module.exports = { feedName, postingIn, readFeed, readListings, readTables, rowsOf, valueOf };
