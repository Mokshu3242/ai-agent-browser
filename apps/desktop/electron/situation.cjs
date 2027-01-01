// Where the person looks for work, and whether they need a visa there. It goes by what
// they said about themselves. What only their schools hint at is a question, never a fact.

const { countriesOf, placesIn } = require("./places.cjs");

const STATUSES = ["", "international", "local"];
const WITH_VISA = /\b(f-?1|opt|cpt|h-?1b|j-?1|m-?1|l-?[12]|o-?1|e-?3|tn|student visa|work visa)\b/i;
const WITHOUT = /\b(citizen|green card|permanent resident|lpr|gc|asylee|refugee)\b/i;
/** "united states" the way people write it. */
const nameOf = (country) => placesIn(country)[0] ?? country;
const the = (country) => (/^(united|netherlands|philippines|czech republic)/i.test(country) ? `the ${country}` : country);

/** "needs", "free", or "" when they haven't said. */
function saidVisa({ person = {}, wishes = {} }) {
  const visa = String(person.visa ?? "");
  if (WITHOUT.test(visa) && !/\b(not|no|pending|applied)\b/i.test(visa)) return "free";
  if (/^\s*yes/i.test(person.sponsorship ?? "")) return "needs";
  if (/^\s*no/i.test(person.sponsorship ?? "")) return "free";
  if (WITH_VISA.test(visa)) return "needs";
  return wishes.status === "international" ? "needs" : wishes.status === "local" ? "free" : "";
}

/** The countries of their schools, the first school first. */
function schoolsOf(library) {
  const yearOf = (dates) => Number(/\b(19|20)\d\d\b/.exec(dates)?.[0] ?? 0);
  return library.entries
    .filter(({ section }) => /education|school/i.test(section))
    .map(({ name, at, dates }) => ({ year: yearOf(dates), country: countriesOf(`${at}, ${name}`)[0] ?? "" }))
    .filter(({ year, country }) => year && country)
    .sort((a, b) => a.year - b.year);
}

/**
 * @returns {{ visa: "needs" | "free" | "ask", why: string, country: string, countries: string[], city: string }}
 * `why` says what made it think of a visa, for the question.
 */
function situationOf({ person = {}, wishes = {}, library = { entries: [] } }) {
  const named = countriesOf(String(wishes.places ?? "").replace(/,?\s*\bremote\b/gi, ""));
  const lives = countriesOf([person.city, person.state, person.country].filter(Boolean).join(", "));
  const countries = named.length > 0 ? named : lives;
  const country = countries.length > 0 ? nameOf(countries[0]) : "";
  const visa = saidVisa({ person, wishes });
  const schools = schoolsOf(library);
  const [first, last] = [schools[0]?.country, schools.at(-1)?.country];
  const isFromAbroad = first && country && !countries.includes(first);
  const why = !isFromAbroad ? "" : last !== first ? `You went to school in ${the(nameOf(first))} and later studied in ${the(nameOf(last))}.` : `You studied in ${the(nameOf(first))} and look for work in ${the(country)}.`;
  return { visa: visa || "ask", why, country: country && the(country), countries, city: String(person.city ?? "") };
}

module.exports = { saidVisa, situationOf, STATUSES };
