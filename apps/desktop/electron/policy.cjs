// Decides whether an agent may do something. This is plain code, so nothing a
// page or a model says can change the outcome.

const PAY = /\b(buy|pay|purchase|check ?out|place (your |my )?order|order now|subscribe|donate|book now|bid)\b/i;
const ACCOUNT = /\b(sign ?(up|in|out)|log ?(in|out|off)|register|create|delete|remove|deactivate|close account|change|update|save|confirm|authori[sz]e|grant|allow|connect|install|unsubscribe|reset|cancel|trash|archive|block|revoke|enable|disable|turn (on|off))\b/i;
const SEND = /\b(send|submit|post|publish|share|reply|comment|message|invite|apply|upload|accept|agree|continue|yes|ok|transfer|withdraw|approve|follow|tweet|repost|rsvp|reserve|vote)\b/i;
// A link normally just opens a page. These often do something right away.
const RISKY_LINK = /^(log ?(out|off)|sign ?out|delete|remove|deactivate|unsubscribe|confirm|authori[sz]e|cancel|accept)\b/i;

/** The rules on the Agents screen. `least` is as loose as a rule may get. */
const RULES = {
  openPublic: { key: "Navigator/Open public sites", initial: "allow", least: "allow" },
  otherTabs: { key: "Navigator/Use your other tabs", initial: "ask", least: "allow" },
  models: { key: "Orchestrator/Change models", initial: "allow", least: "allow" },
  openLocal: { key: "Navigator/Open sites on this laptop", initial: "ask", least: "allow" },
  links: { key: "Interaction Agent/Click links", initial: "allow", least: "allow" },
  fill: { key: "Interaction Agent/Fill in fields", initial: "allow", least: "allow" },
  send: { key: "Interaction Agent/Send forms", initial: "ask", least: "ask" },
  account: { key: "Interaction Agent/Change accounts", initial: "ask", least: "ask" },
  pay: { key: "Interaction Agent/Pay for things", initial: "never", least: "ask" },
  remember: { key: "Memory Manager/Remember between tasks", initial: "allow", least: "allow" },
  addTasks: { key: "Planner/Add tasks to your list", initial: "allow", least: "allow" },
  startTasks: { key: "Planner/Start those by itself", initial: "ask", least: "allow" },
};
const STRICTNESS = ["allow", "ask", "never"];
const stricter = (a, b) => (STRICTNESS.indexOf(a) > STRICTNESS.indexOf(b) ? a : b);

/** What a rule is set to now, by the user or else by the app. */
const ruleValue = (rules, { key, initial, least }) =>
  stricter(STRICTNESS.includes(rules[key]) ? rules[key] : initial, least);

/** An agent may make its own rules stricter. Anything looser is up to the user. */
function checkRuleChange(rules, key, value) {
  const rule = Object.values(RULES).find((item) => item.key === key);
  if (!rule || !STRICTNESS.includes(value)) return { verdict: "never", why: "There is no such rule." };
  if (stricter(value, rule.least) !== value) return { verdict: "never", why: "This always needs a person." };
  return stricter(value, ruleValue(rules, rule)) === value
    ? { verdict: "allow", why: "" }
    : { verdict: "ask", why: "This gives the agents more freedom, in this task and later ones." };
}

/** A web address the agent may use at all, or null. */
function parseUrl(value) {
  if (typeof value !== "string" || value.length > 2048 || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  // "https://bank.example@evil.example" looks like the bank.
  if (url.username || url.password) return null;
  return url;
}

/** This laptop, the home network, or anything else that isn't the public web. */
function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[")) return true;
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    return (
      [0, 10, 127].includes(a) ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  return !host.includes(".") || /\.(localhost|local|internal|lan|home|arpa|ts\.net)$/.test(host);
}

// These accounts are for the person. Their terms don't let an app run them.
const AI_CHATS = ["claude.ai", "chatgpt.com", "chat.openai.com", "gemini.google.com", "grok.com"];
const AI_CHAT_REASON = "Agents don't work on AI chat sites. Those accounts are only for you.";

function isAiChat(value) {
  const host = parseUrl(value)?.hostname.replace(/\.$/, "");
  return host !== undefined && AI_CHATS.some((site) => host === site || host.endsWith(`.${site}`));
}

// Where people sign in, or let one site into their account on another.
const LOGIN_HOSTS = [
  "accounts.google.com",
  "accounts.youtube.com",
  "myaccount.google.com",
  "login.microsoftonline.com",
  "login.live.com",
  "account.microsoft.com",
  "appleid.apple.com",
  "account.apple.com",
];
const GITHUB_LOGIN = /^\/(login|logout|sessions?|settings|join|signup|password_reset|account)(\/|$)/i;
const LOGIN_REASON = "Only you can use login pages.";

/** These open the window where a file is picked. */
const PICKS_FILE = /^\s*(attach|upload|browse)( files?)?\s*$|^\s*(attach|upload|choose|browse for|select|add)( an?| your| my| the)?( file| files| resume| résumé| cv| cover letter| document)s?\b/i;
// One click on these uses a saved login on another site.
const SAVED_LOGIN =
  /\b(continue|sign ?(in|up)|log ?in|connect|authori[sz]e|link|register|join)\b.*\b(google|github|gitlab|apple|microsoft|facebook|twitter|linkedin|discord|slack|sso|passkey)\b/i;

function isLoginPage(value) {
  const url = parseUrl(value);
  if (!url) return false;
  const host = url.hostname.replace(/\.$/, "");
  return LOGIN_HOSTS.includes(host) || (host === "github.com" && GITHUB_LOGIN.test(url.pathname));
}

/** Why agents stay off this page, or null if they may work there. */
function offLimits(value) {
  if (isAiChat(value)) return AI_CHAT_REASON;
  return isLoginPage(value) ? LOGIN_REASON : null;
}

/** Sites written in the goal, such as "nodejs.org" or "localhost:4000". */
function sitesInGoal(goal) {
  const found =
    goal.match(/\b(https?:\/\/)?(localhost|[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}|\d+(\.\d+){3})(:\d+)?/gi) ?? [];
  return found.flatMap((text) => {
    const url = parseUrl(/^https?:/i.test(text) ? text : `http://${text}`);
    return url ? [url.host] : [];
  });
}

/** Sites people call by their name. Nobody else can read what is asked there. */
const KNOWN_SITES = {
  wikipedia: "wikipedia.org", youtube: "www.youtube.com", google: "www.google.com", "google maps": "www.google.com/maps",
  duckduckgo: "duckduckgo.com", bing: "www.bing.com", github: "github.com", reddit: "www.reddit.com", amazon: "www.amazon.com",
  linkedin: "www.linkedin.com", "stack overflow": "stackoverflow.com", stackoverflow: "stackoverflow.com", netflix: "www.netflix.com",
  gmail: "mail.google.com", imdb: "www.imdb.com", ebay: "www.ebay.com", twitter: "x.com", facebook: "www.facebook.com",
  instagram: "www.instagram.com", spotify: "open.spotify.com", bbc: "www.bbc.com", cnn: "www.cnn.com", npm: "www.npmjs.com",
  pypi: "pypi.org", mdn: "developer.mozilla.org", "hugging face": "huggingface.co", "hacker news": "news.ycombinator.com",
  indeed: "www.indeed.com", glassdoor: "www.glassdoor.com",
};
/** Of those, the ones an agent may look something up in without asking first. They only show public pages. */
const LOOKUP_SITES = ["wikipedia.org", "www.google.com", "duckduckgo.com", "www.bing.com", "stackoverflow.com", "www.imdb.com", "pypi.org", "www.npmjs.com", "developer.mozilla.org"];
/** What someone's own things are often on. */
const PRIVATE_HOST = /(^|[.-])(mail|webmail|calendar|drive|docs|bank|banking|account|accounts|my|chat|messages?|health|portal|intranet)([.-]|$)/i;

/** Sites called by name in the goal, such as "Wikipedia". */
const sitesByName = (goal) =>
  Object.entries(KNOWN_SITES)
    .filter(([name]) => new RegExp(`\\b${name}\\b`, "i").test(goal))
    .map(([, site]) => site.split("/")[0]);

/** "en.wikipedia.org" is Wikipedia too. */
const plainHost = (host) => host.replace(/^([a-z]{2,3}|www)\.(?=[^.]+\.[a-z]{2,}$)/, "");
const isLookupSite = (host) => LOOKUP_SITES.some((site) => plainHost(site) === plainHost(host));

const sameSite = (host, known) => host === known || host === `www.${known}` || `www.${host}` === known;

/**
 * The same policy for a task that runs when nobody may be there. It only reads, stays on
 * the sites in the task, and whatever would need an OK is not done.
 */
function onlyReading(policy) {
  const never = (why) => ({ verdict: "never", why });
  const quiet = (check) => (...args) => {
    const result = check(...args);
    return result.verdict === "ask" ? never(`Nobody is there to say yes. ${result.why}`) : result;
  };
  const no = () => never("This task only reads.");
  return {
    ...policy,
    remember: no,
    addTask: no,
    setModel: no,
    addModel: no,
    type: no,
    attach: no,
    useTab: no,
    closeTab: no,
    otherTabs: no,
    open: quiet(policy.open),
    revisit: quiet(policy.revisit),
    click: (facts) => (facts.link ? quiet(policy.click)(facts) : no()),
  };
}

/**
 * @param {object} options
 * @param {string} options.goal
 * @param {boolean} options.byAgent The goal was written by an agent, so the sites in it count for nothing.
 * @param {string} options.startUrl
 * @param {boolean} options.onlyNamedSites Stay on the first site and those in the goal.
 * @param {boolean} options.askEveryTime
 * @param {Record<string, string>} options.rules What the user set on the Agents screen.
 * @param {string[]} options.agentsOff
 */
function createPolicy({ goal, byAgent = false, startUrl, onlyNamedSites, askEveryTime, rules, agentsOff }) {
  const start = parseUrl(startUrl);
  /** Sites the user picked. The agent may type here. */
  const sitesFrom = (words) => [...sitesInGoal(words), ...sitesByName(words)];
  const trusted = [...(start ? [start.host] : []), ...(byAgent ? [] : sitesFrom(goal))];
  /** Sites it has been let into during this task. */
  const opened = [...trusted];

  const isSame = (host, known) => sameSite(host, known) || (Object.values(KNOWN_SITES).includes(known) && plainHost(host) === plainHost(known));

  /** Sites the user wrote down, or agreed to. The page the task started on isn't one by itself. */
  const isNamed = (host) => trusted.slice(start ? 1 : 0).some((known) => isSame(host, known));
  /** Addresses that were on a page. */
  const links = new Set();
  /** It has read more than the site it started on, so it could carry something from one to the other. */
  let hasMixed = false;
  /** It has read something that may be the user's own, such as the page they had open. */
  let sawPrivate = false;

  const isTrusted = (host) => trusted.some((known) => isSame(host, known));
  const isOpen = (host) => isTrusted(host) || opened.some((known) => sameSite(host, known));

  function rule(name) {
    const { key, initial, least } = RULES[name];
    const chosen = STRICTNESS.includes(rules[key]) ? rules[key] : initial;
    const [agent] = key.split("/");
    if (agentsOff.includes(agent)) return { verdict: "never", why: `The ${agent} is turned off.` };
    const verdict = stricter(chosen, least);
    // A yes that was only heard isn't enough for these.
    const serious = (name === "pay" || name === "account") && { serious: true };
    const rule = `Your "${key.split("/")[1]}" rule`;
    if (verdict === "never") return { verdict, why: `${rule} is set to Never.` };
    if (chosen === "allow") return { verdict, why: "This always needs your OK.", ...serious };
    return { verdict, why: `${rule} says to ask first.`, ...serious };
  }

  /** The strictest of several checks wins. */
  function strictest(...checks) {
    const strict = checks.reduce((a, b) => (stricter(a.verdict, b.verdict) === a.verdict ? a : b));
    return strict.verdict === "ask" && checks.some(({ serious }) => serious) ? { ...strict, serious: true } : strict;
  }
  const ask = (why) => ({ verdict: "ask", why });
  const never = (why) => ({ verdict: "never", why });
  /** The user can do this themselves, so the agent asks them to. */
  const onlyYou = (why) => ({ verdict: "never", why, onlyYou: true });
  const everyTime = () => (askEveryTime ? [ask("You asked to check every step.")] : []);

  function checkSite(value, { fromPage }) {
    const url = parseUrl(value);
    if (!url) return never("That isn't a normal web address.");
    const reason = offLimits(value);
    if (reason) return isLoginPage(value) ? onlyYou(reason) : never(reason);
    if (isOpen(url.host)) return { verdict: "allow", why: "" };
    if (onlyNamedSites) return never("You asked it to stay on the sites in your task.");
    if (isPrivateHost(url.hostname)) return strictest(rule("openLocal"));
    if (!fromPage && !byAgent && !sawPrivate && url.protocol === "https:" && isLookupSite(url.host)) return rule("openPublic");
    // The address itself could carry something it read to another site.
    return fromPage
      ? rule("openPublic")
      : strictest(rule("openPublic"), ask("It wrote this address itself."));
  }

  /** An address the model wrote. The words in it reach the site, like typing does. */
  function checkWritten(value) {
    const url = parseUrl(value);
    const isKnown = url !== null && links.has(url.href);
    const site = checkSite(value, { fromPage: isKnown });
    if (site.verdict === "never" || isKnown || !isOpen(url.host) || isNamed(url.host)) return site;
    if (!byAgent && !sawPrivate && isLookupSite(url.host)) return site;
    const isPlain = url.pathname === "/" && !url.search && !url.hash;
    if (isPlain || (isTrusted(url.host) && !hasMixed)) return site;
    return strictest(site, ask("It wrote this address itself, and it could carry something it read to this site."));
  }

  return {
    /** Call this for each page it reads. */
    sawPage(value, urls) {
      const url = parseUrl(value);
      if (!url) return;
      if (!start || !sameSite(url.host, start.host)) hasMixed = true;
      const isTheirs = start !== null && sameSite(url.host, start.host) && !isNamed(url.host) && !isLookupSite(url.host);
      if (isTheirs || PRIVATE_HOST.test(url.hostname) || isPrivateHost(url.hostname)) sawPrivate = true;
      for (const link of [value, ...urls]) if (URL.canParse(link)) links.add(new URL(link).href);
    },

    /** Changes to notes and skills. */
    remember: () => strictest(rule("remember"), ...everyTime()),
    addTask: () =>
      byAgent
        ? never("A task that an agent added can't add more tasks.")
        : strictest(rule("addTasks"), ...everyTime()),

    /** Seeing which tabs the user has open. */
    otherTabs({ cloud }) {
      const allowed = strictest(rule("otherTabs"), ...everyTime());
      hasMixed = true;
      sawPrivate = true;
      // On this laptop the names go nowhere, so only a Never counts.
      return cloud || askEveryTime || allowed.verdict === "never" ? allowed : { verdict: "allow", why: "" };
    },
    /** Working in a tab the user opened. */
    useTab: (value) => {
      sawPrivate = true;
      return strictest(
        rule("otherTabs"),
        ...(value === "" || value === "about:blank" ? [] : [checkSite(value, { fromPage: true })]),
        ...everyTime(),
      );
    },
    closeTab: () => strictest(rule("otherTabs"), ask("You opened this tab yourself.")),
    /** Going back or forward. */
    revisit: (value) => strictest(checkSite(value, { fromPage: true }), ...everyTime()),

    setModel: ({ cloud }) =>
      strictest(
        rule("models"),
        ...(cloud ? [ask("This model isn't on your laptop. It may cost money, and it sees your pages.")] : []),
        ...everyTime(),
      ),
    addModel: () => strictest(rule("models"), ask("It takes space on your disk.")),

    /** The user said more while the agent was working. */
    addWords: (text) => trusted.push(...sitesFrom(text)),

    open: (value) => strictest(checkWritten(value), ...everyTime()),

    click(facts) {
      const outside = facts.frame ? offLimits(facts.frame) : null;
      if (outside) return never(outside);
      if (facts.field?.kind === "file") return onlyYou("I can't pick files on your laptop.");
      if (PICKS_FILE.test(facts.name) && !facts.link) return onlyYou("I can't pick files on your laptop.");
      if (SAVED_LOGIN.test(facts.name)) {
        return onlyYou("Only you can use your saved logins.");
      }
      if (facts.link) {
        const risk = PAY.test(facts.name) && facts.name.length < 30 ? [rule("pay")] : [];
        if (RISKY_LINK.test(facts.name)) risk.push(rule("account"));
        return strictest(
          rule("links"),
          checkSite(facts.link, { fromPage: true }),
          ...risk,
          ...everyTime(),
        );
      }

      const checks = [rule("links"), ...everyTime()];
      if (PAY.test(facts.name)) checks.push(rule("pay"));
      if (facts.search) {
        checks.push(checkSite(facts.sendsTo, { fromPage: true }));
        return strictest(...checks);
      }
      if (facts.submits) checks.push(rule("send"));
      // Ticking a box or opening a list changes nothing until it is sent.
      if (facts.field && !facts.submits && facts.role !== "switch") return strictest(rule("fill"), ...everyTime());

      // A switch often saves right away.
      if (ACCOUNT.test(facts.name) || facts.role === "switch") checks.push(rule("account"));
      if (SEND.test(facts.name)) checks.push(rule("send"));
      // Many pages send without a real form.
      if (facts.fields.length > 0) checks.push(rule("send"));
      const readable = /[a-z0-9]/i.test(facts.name) && !/[^\u0000-\u024F\u2000-\u2BFF]/.test(facts.name);
      if (!readable || (facts.language && !/^en\b/i.test(facts.language))) {
        checks.push(ask("The app can't tell what this button does."));
      }
      return strictest(...checks);
    },

    /** `typedBefore` is what the agent itself last put in this field. */
    type(facts, currentUrl, typedBefore, { enter = false } = {}) {
      const outside = facts.frame ? offLimits(facts.frame) : null;
      if (outside) return never(outside);
      if (!facts.field || ["checkbox", "radio"].includes(facts.field.kind)) {
        return never("That isn't a field to type in.");
      }
      if (facts.field.kind === "file") return onlyYou("I can't pick files on your laptop.");
      if (facts.field.secret) return onlyYou("I never fill in passwords, codes or card details.");

      const checks = [rule("fill"), ...everyTime()];
      if (!isTrusted(new URL(currentUrl).host)) {
        checks.push(ask("You didn't name this site, and it can read what is typed."));
      }
      const isList = facts.field.kind.startsWith("select");
      if (!isList && facts.field.value && facts.field.value !== typedBefore) {
        checks.push(ask("There is already something in this field."));
      }
      if (enter) {
        if (!facts.enter) return never("Enter does nothing useful in this field.");
        checks.push(facts.enter.search ? checkSite(facts.enter.sendsTo, { fromPage: true }) : rule("send"));
      }
      return strictest(...checks);
    },

    /** Putting a file of the person into a form. The app only ever offers the résumé that they picked. */
    attach(value) {
      const url = parseUrl(value);
      if (!url || offLimits(value)) return never(offLimits(value) ?? "That isn't a normal web address.");
      return strictest(rule("send"), ask("This gives the file to the site."));
    },

    /** Call this once going there has been allowed. */
    allowSite(value) {
      const url = parseUrl(value);
      if (url && !isOpen(url.host)) opened.push(url.host);
    },
    allowTyping(value) {
      const { host } = new URL(value);
      if (!isTrusted(host)) trusted.push(host);
    },

    /** Whether a page may send the agent there by itself, such as with a redirect. */
    mayLandOn(value) {
      const url = parseUrl(value);
      if (!url || offLimits(value)) return false;
      return isOpen(url.host) || (!onlyNamedSites && !isPrivateHost(url.hostname));
    },
  };
}

module.exports = {
  KNOWN_SITES,
  checkRuleChange,
  createPolicy,
  isAiChat,
  isPrivateHost,
  offLimits,
  onlyReading,
  parseUrl,
  ruleValue,
  sitesInGoal,
  RULES,
  STRICTNESS,
};
