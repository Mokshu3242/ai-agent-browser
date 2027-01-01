// What the user can do with the browser by just saying it. Plain requests are
// understood right here, without a model. For other wording the model may name one
// of these commands, and nothing else.
//
// A page can't use this. What can't be undone needs a yes from the user first.

const { KNOWN_SITES } = require("./policy.cjs");

/** Every command, with what "with" means for it. This goes to the model. */
const COMMANDS = {
  new_tab: "open an empty tab",
  close_tab: "close the tab in front, or the tabs whose name has the words in \"with\"",
  close_other_tabs: "close all tabs but the one in front",
  reopen_tab: "bring back the tab that was closed last",
  next_tab: "go to the next tab",
  previous_tab: "go to the tab before",
  switch_tab: "go to the open tab whose name has the words in \"with\"",
  back: "go back a page",
  forward: "go forward a page",
  reload: "load the page again",
  zoom_in: "make the page bigger",
  zoom_out: "make the page smaller",
  zoom_reset: "normal size",
  scroll_down: "scroll down",
  scroll_up: "scroll up",
  scroll_top: "go to the top of the page",
  scroll_bottom: "go to the end of the page",
  find: "find the words in \"with\" on the page",
  bookmark: "keep this page as a bookmark",
  remove_bookmark: "remove the bookmark of this page",
  open_saved: "open the page from their bookmarks or history that has the words in \"with\"",
  show: "show a screen of the browser. \"with\" is tasks, agents, skills, memory, library, jobs or settings. The library has history, bookmarks and downloads",
  mute: "turn the sound of this tab off",
  unmute: "turn the sound of this tab on",
  watch: "tell them when this page changes",
  print: "print this page",
  clear_history: "delete all history",
  find_jobs: "look for new jobs that fit them. \"with\" is the kind of job and the place, or empty",
  google_jobs: "search on Google for jobs, in a tab that they see. \"with\" is the kind of job and the place, or empty",
  filter_jobs: "show only some of the jobs on their list. \"with\" is their own words for it, such as remote, entry level, over 100k or from this week. Empty the filters with \"clear the filters\"",
  list_jobs: "read out the best jobs on their list",
  next_job: "the next job on the list",
  previous_job: "the job before this one on the list",
  tell_job: "tell about a job: what it is, the pay, the place, the visa. For this and all below, \"with\" is their own words for the job, such as the second one or Stripe, or empty for the one they talk about",
  compare_jobs: "compare two jobs on their list. with is both, with a | between them, such as first | second",
  why_job: "why a job fits them, and what is missing",
  open_job: "open the page of a job",
  make_resume: "fit their résumé to a job",
  attach_resume: "put their résumé into the form on the page that is open",
  resume_changes: "what was changed in the résumé for a job",
  undo_change: "put back changes in the résumé. \"with\" is which, such as the second or all",
  save_pdf: "save the résumé for a job as a PDF",
  write_letter: "write a cover letter for a job",
  apply_job: "fill in the application for a job",
  mark_job: "write down how far a job is. \"with\" is saved, applied, interview, offer or closed, a comma, and the job. Not interested is closed",
  applied_jobs: "which jobs they applied to. \"with\" can also be saved, interview, offer or closed",
  job_status: "how far one job is",
  remember_me: "remember a fact about them for applications, such as visa, start date, pay or phone",
  forget_me: "forget a fact about them",
  about_me: "what is known about them for applications",
  list_sources: "where jobs are looked for",
  add_source: "look for jobs at one more company or job board",
  add_job: "put the job on the page that is open, or at a link, on their list",
  remove_source: "stop looking at a company or job board",
  jobs_help: "what they can say about jobs",
};
/** These are about the user and their jobs. See job-talk.cjs. */
const JOB_COMMANDS = Object.keys(COMMANDS).slice(Object.keys(COMMANDS).indexOf("find_jobs"));
const NAMES = Object.keys(COMMANDS);
/** These come back with a question first. */
const NEEDS_YES = ["clear_history", "close_other_tabs"];

const SCREEN_WORDS = {
  tasks: "tasks", agents: "agents", skills: "skills", memory: "memory", notes: "memory",
  history: "library", bookmarks: "library", downloads: "library", library: "library",
  settings: "settings", options: "settings", jobs: "jobs", "job tracker": "jobs", applications: "jobs", "my jobs": "jobs",
};

const POLITE = /^(?:(?:hey|ok|okay|please|now|and|then|so|can you|could you|would you|will you|i want you to|i want to|let's|just)[\s,]+)+/i;
const THIS_PAGE = "(?: (?:this|the|that|current))?(?: (?:page|site|website))?";
const RULES = [
  [/^(?:open |make |start )?(?:a |an )?(?:new|empty|another) tab$/, "new_tab"],
  [/^close (?:all )?(?:the |my )?other tabs$|^close (?:all|everything)(?: tabs)? (?:but|except) this(?: one| tab)?$/, "close_other_tabs"],
  [/^close (?:this|the|that|it|current)?(?: ?(?:current )?(?:tab|page|one))?$/, "close_tab"],
  [/^(?:(?:i am|i'm|im) (?:done|finished) with (?:this|it)(?: one| tab| page)?[, ]*(?:and |so )?)?(?:get rid of|close) (?:this|it|that)(?: one| tab| page)?$/, "close_tab"],
  [/^close (?:the |my )?(.+?) tabs?$/, "close_tab"],
  [/^(?:reopen|bring back|undo close|open again)(?: (?:the|that|my))?(?: (?:last|closed|last closed))*(?: tab| page)?$/, "reopen_tab"],
  [/^(?:go to (?:the )?|switch to (?:the )?|show (?:me )?(?:the )?)?next tab$/, "next_tab"],
  [/^(?:go to (?:the )?|switch to (?:the )?|show (?:me )?(?:the )?)?(?:previous|last) tab$/, "previous_tab"],
  [/^(?:go|switch|change) (?:back )?to (?:the |my )?(.+?) tab$/, "switch_tab"],
  [/^(?:go )?back(?: a page| one page| to the last page)?$/, "back"],
  [/^(?:go )?forward(?: a page| one page)?$/, "forward"],
  [new RegExp(`^(?:reload|refresh)${THIS_PAGE}(?: again)?$`), "reload"],
  [/^(?:zoom in|make (?:it|this|the text|the page|this page) (?:bigger|larger)|bigger)$/, "zoom_in"],
  [/^(?:the |this )?(?:text|letters|words|font|writing|page)(?: here)? (?:is|are|looks?) (?:so |too |very |really )*(?:small|tiny|little)(?:[, ]+(?:i|and i) (?:can't|cannot|can not) read (?:it|them|this))?$/, "zoom_in"],
  [/^(?:zoom out|make (?:it|this|the text|the page|this page) smaller|smaller)$/, "zoom_out"],
  [/^(?:(?:reset|normal) (?:the )?(?:zoom|size)|back to normal size|zoom to normal)$/, "zoom_reset"],
  [/^(?:scroll|go|page) down(?: a bit| more)?$/, "scroll_down"],
  [/^(?:scroll|go|page) up(?: a bit| more)?$/, "scroll_up"],
  [/^(?:scroll |go )(?:back )?(?:up )?to the top(?: of (?:the|this) page)?$/, "scroll_top"],
  [/^(?:scroll |go )(?:down )?to the (?:bottom|end)(?: of (?:the|this) page)?$/, "scroll_bottom"],
  [/^(?:find|search for|look for|highlight) (.+?) (?:on|in) (?:this|the) page$/, "find"],
  [new RegExp(`^(?:bookmark|save|keep)${THIS_PAGE.replaceAll(")?", ")?")}(?: (?:as a bookmark|to (?:my )?bookmarks|in (?:my )?bookmarks|for later))?$`), "bookmark"],
  [/^bookmark it$/, "bookmark"],
  [/^add (?:this|it|this page|the page) to (?:my )?bookmarks$/, "bookmark"],
  [/^(?:remove|delete) (?:this|the) bookmark$|^(?:unbookmark|remove) (?:this|this page|it)(?: from (?:my )?bookmarks)?$/, "remove_bookmark"],
  [/^mute(?: (?:this|the|it))?(?: (?:tab|page|sound|video))?$|^turn (?:off the sound|the sound off)$/, "mute"],
  [/^unmute(?: (?:this|the|it))?(?: (?:tab|page|sound|video))?$|^turn (?:on the sound|the sound on)$/, "unmute"],
  [/^(?:watch this page|tell me (?:when|if) (?:this|the) page changes)$/, "watch"],
  [new RegExp(`^print${THIS_PAGE}$`), "print"],
  [/^(?:clear|delete|erase|wipe) (?:all )?(?:of )?(?:my |the )?(?:browsing |browser )?history$/, "clear_history"],
  [/^((?:(?:only )?show|filter)(?: me)? (?:only )?(?:the |my )?.*\bjobs?\b.*)$/, "filter_jobs"],
  [/^((?:clear|reset|remove) (?:all )?(?:the |my )?(?:job )?filters)$/, "filter_jobs"],
  [/^apply (?:to|for|at) (.+?)(?: job| role| position)?$/, "apply_job"],
  [/^fill (?:in|out) (?:the |my )?application (?:for|at) (.+)$/, "apply_job"],
  [/^(?:find|get|search|look for|show)(?: me)?(?: (?:some|new|good|more))* jobs(?: (?:for me|that fit(?: me)?|like mine))?$/, "find_jobs"],
];

/** The site for "open YouTube", when the user names one that everybody knows. */
function siteNamed(name) {
  const host = Object.hasOwn(KNOWN_SITES, name) ? KNOWN_SITES[name] : null;
  return host && `https://${host}/`;
}

/**
 * A plain request to the browser, or null if a model has to work it out.
 * @returns {{ command: string, with: string } | { command: "open", with: string } | null}
 */
function readCommand(words) {
  const said = String(words)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?\s]+$/, "")
    .replace(/[\s,]+(please|now|for me please|thanks|thank you)$/i, "")
    .replace(POLITE, "");
  const low = said.toLowerCase();
  if (!low || low.length > 120) return null;

  const screen = /^(?:open|show me|show|go to|take me to|bring up)(?: up)? (?:the |my )?(.+?)(?: (?:screen|page|tab))?$/.exec(low)?.[1];
  if (screen && Object.hasOwn(SCREEN_WORDS, screen)) return { command: "show", with: SCREEN_WORDS[screen] };

  for (const [pattern, command] of RULES) {
    const found = pattern.exec(low);
    if (!found) continue;
    // The user's own capitals.
    const words = found[1] ? said.slice(low.indexOf(found[1]), low.indexOf(found[1]) + found[1].length) : "";
    return { command, with: words.replace(/^["']|["']$/g, "") };
  }

  const site = /^(?:open|go to|take me to|visit|launch) (?:the )?(?:website |site )?(.+?)(?: website| site| in a new tab)?$/.exec(low)?.[1];
  if (!site) return null;
  const known = siteNamed(site);
  if (known) return { command: "open", with: known };
  if (/^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/.test(site)) {
    const address = said.slice(low.lastIndexOf(site), low.lastIndexOf(site) + site.length);
    return { command: "open", with: /^https?:/i.test(address) ? address : `https://${address}` };
  }
  return null;
}

// The Jobs helper. People say these in many ways, and voice adds typos of its own.
const ONE = "(?:one|job|role|position|opening|posting|listing|match|company)";
const RESUME = "(?:(?:my|the|a|an|that|this|your) )?(?:(?:new|good|tailored|custom|better|own) )*resume";
const LETTER = "(?:(?:my|the|a) )?(?:cover |motivation )?letter";
const IS = "(?:'s| is|s)";
const HAVE = "(?:'ve| have|ve)?";
/** What people say for how far a job is. The first that fits counts. */
const STAGE_WORDS = [
  [/\b(not interested|no interest|reject\w*|turned down|closed|not for me|declined|hide|dismiss)\b/i, "closed"],
  [/\b(interview\w*)\b/i, "interview"],
  [/\b(offer)\b/i, "offer"],
  [/\b(appli\w*|sent|submitted)\b/i, "applied"],
  [/\b(filled)\b/i, "filled"],
  [/\b(save[ds]?|keep|later|bookmark\w*)\b/i, "saved"],
];
const stageIn = (words) => STAGE_WORDS.find(([pattern]) => pattern.test(words))?.[1] ?? "";

const rule = (pattern, command, about = (found) => found[1] ?? "") => [new RegExp(`^(?:${pattern})$`, "i"), command, about];
/** The first group that caught something. */
const any = (found) => found.slice(1).find(Boolean) ?? "";
const mark = (stage) => (found) => `${stage}, ${any(found)}`;
const JOB_RULES = [
  // "Jobs at Google" is a company, and Steve Jobs is a person.
  rule("(?!.*\\b(?:at|with) google\\b)(?!.*\\bsteve\\b)(?=.*\\bgoogle\\b)(?=.*\\b(?:find|search|look|get|google)\\b)(?=.*\\b(?:jobs|roles|positions|internships)\\b)(.+)", "google_jobs"),
  rule(`(?:(?:show|give|read|tell|go|move|skip)(?: me)?(?: on)?(?: to)? )?(?:the |my )?next(?: ${ONE})?(?: on the list)?|(?:show |give )?(?:me )?another(?: ${ONE})?|skip(?: (?:it|this|that|this ${ONE}|that ${ONE}))?|what${IS} next`, "next_job", () => ""),
  rule(`(?:(?:show|give|go|read)(?: me)?(?: back)?(?: to)? )?(?:the )?(?:previous|last)(?: ${ONE})|(?:go back to )?the (?:one|job) before(?: (?:this|that|it))?`, "previous_job", () => ""),
  rule(`(?:(?:read|list|show|tell|give|open|go to|see)(?: me)? )?(?:(?:the|my|out) )*(?:job|jobs|match|matches) list(?: out)?|my (?:jobs|matches)|what jobs (?:do i have|are there|are on my list)|(?:(?:are there |do you have )?any )?new (?:jobs|matches)(?: for me| today)?|(?:show|tell)(?: me)? the (?:jobs|matches) (?:that )?you (?:found|have|picked)`, "list_jobs", () => ""),
  rule(`what(?: jobs)? (?:did|have|do) you (?:find|found|have|got)(?: got)?(?: for me)?|how many (?:jobs|matches)(?: (?:are there|do you have|did you find))?|what else (?:is there|do you have|did you find)|(?:read|list|show|tell|give)(?: me)? (?:(?:the|my|out) )*(?:list|jobs|matches|best jobs|best matches|(?:top|best) (?:\\d|three|five|ten|few)(?: (?:jobs|matches|ones))?)(?: out)?|what are (?:my|the) (?:(?:best|top) )?(?:jobs|matches|ones)|(?:show me )?more (?:jobs|matches|of them)`, "list_jobs", () => ""),

  rule(`(?:(?:show|tell|read|list|give)(?: me)? )?what (?:did you change|(?:you )?(?:have )?(?:you )?changed|you've changed|is different|was changed|changes did you make)(?: (?:in|on|about|to) (?:${RESUME}|it))?(?: (?:for|at) (.+))?|what's (?:different|changed|new)(?: (?:in|on|about) (?:${RESUME}|it))?|(?:show|read|list|tell|give)(?: me)? (?:(?:all|the|my|your|resume) )*(?:changes|edits)(?: (?:in|to|on) ${RESUME})?(?: (?:again|you made))?(?: for (.+))?|how did you change ${RESUME}(?: for (.+))?`, "resume_changes", any),
  rule(`(?:remove|reject|drop)(?: (.*?(?:changes?|edits?)))(?: (?:in|on|to|from) ${RESUME})?|(?:undo|revert|reverse|take back|put back|restore|bring back)(?: (.*?(?:changes?|edits?|lines?|bullets?|everything|all|one|ones|it|that|this|them)))(?: (?:in|on|to|from) ${RESUME})?(?: back)?|put (?:the )?(.+?)(?: (?:change|line|one))? back(?: the way it was)?|i (?:don't|do not|dont) (?:like|want) (?:the )?(.+? (?:change|edit|line))|(?:undo|revert)|undo (?:change |number )*(\\d+)`, "undo_change", any),
  rule(`(?:save|download|export|get|give)(?: me)? (?:${RESUME}|it|this|that|the file)?(?: ?(?:for|to) (.+?))?(?: ?(?:as|in|to) (?:a |the )?pdf| pdf)(?: (?:for|of) (.+))?|(?:save|download|export|get|give)(?: me)? (?:the |my |a )?pdf(?: (?:of|for) (?:${RESUME}(?: for)?)?(?: ?(.+))?)?|(?:save|download|export) ${RESUME}(?: (?:for|to) (.+))?`, "save_pdf", (found) => any(found).replace(/^(?:my )?downloads$|^my (?:computer|laptop)$/i, "")),
  rule(`(?:(?:make|create|build|write|prepare|fit|tailor|adapt|customi[sz]e|optimi[sz]e|generate|do|draft|get)(?: me)?|i need|i want|give me) ${RESUME}(?: (?:ready|fit|match|suit))?(?: ?(?:for|to|towards|based on) (.+)| (this ${ONE}|it))?|(?:change|update|adjust|rewrite) ${RESUME} (?:for|to(?: fit| match)?) (.+)|${RESUME} for (.+)|(?:tailor|fit|adapt) it (?:for|to) (.+)`, "make_resume", any),
  rule(`(?:write|make|create|draft|prepare|do|i need|give)(?: me)? ${LETTER}(?: (?:for|to) (.+))?`, "write_letter"),

  rule(`(?:did|have) i (?:already |ever )?(?:apply|applied)(?: already)?(?: (?:to|for|at|with) (.+?))?(?: already| yet)?|(?:what${IS}|show(?: me)?|tell me)(?: the)? status(?: (?:of|for|with|at) (.+?))?|how far (?:is|am i with) (.+)|where am i with (.+)`, "job_status", any),
  rule(`(?:(?:which|what|how many)(?: \\w+)? (?:did|have) i (?:already )?(?:apply|applied)(?: (?:to|for|at|already|so far|yet))*|where (?:did|have) i (?:already )?(?:apply|applied)(?: (?:to|already|so far))*|(?:show|list|read|tell|give)(?: me)? (?:(?:all|the|my|to) )*(?:jobs|ones|companies|places|where|which ones) i(?:'ve| have)? (?:already )?(?:applied|apply)(?: (?:to|for|at|already|so far))*|(?:list|read) (?:me )?my applications|what have i applied(?: to| for)?)`, "applied_jobs", () => "applied"),
  rule(`(?:show|list|read)(?: me)? (?:the |my )?(applied|sent) (?:jobs|ones)|(?:which|what)(?: (?:jobs|ones))? (?:did i|have i|are|i have) (saved?|filled in|closed)|(?:show|list|read)(?: me)? (?:the |my )?(saved|closed) (?:jobs|ones)|(?:do i have|are there|which|what|show me|list)(?: (?:any|my|the))? (interviews|offers)(?: (?:do i have|coming up|yet))*`, "applied_jobs", (found) => stageIn(any(found))),

  rule(`(?:i'?m |i am )?not interested(?: in (.+))?|(?:that's |this is |it's )?not (?:for me|my thing)|i (?:don't|do not|dont) (?:like|want) (it|this|that|this ${ONE}|that ${ONE}|the .+ ${ONE})|(?:hide|dismiss|remove|delete|drop) (it|this|that|(?:this |that |the ).*${ONE})(?: from (?:my|the) list)?|i got (?:rejected|turned down)(?: (?:by|from|at) (.+))?|(.+) (?:rejected me|turned me down|said no)`, "mark_job", mark("closed")),
  rule(`(?:mark|set|move|put|count) (.*?) ?(?:as|to) (?:an? |my )?(applied|sent|submitted|saved|not interested|interview(?:ing)?|offer|closed|rejected|done)`, "mark_job", (found) => `${stageIn(found[2].replace(/^done$/i, "applied"))}, ${found[1]}`),
  rule(`i${HAVE} (?:already |just )?(?:applied|sent (?:it|that|my application))(?: already| myself)?(?: (?:to|for|at) (.+?))?(?: already| myself| yesterday| today)*`, "mark_job", mark("applied")),
  rule(`i(?:'ve got| have got| got| have)? (?:an |the )?(?:job )?(interview|offer) (?:with|at|from|for) (.+)|(.+) (?:invited me|wants to interview me)(?: (?:to|for) an interview)?`, "mark_job", (found) => `${stageIn(found[1] ?? "") || "interview"}, ${found[2] ?? found[3] ?? ""}`),
  rule(`add (?:this|that|the|a) (?:job|posting|role)(?: here| on (?:this|the) page| by hand)?(?: (?:to|on|in) my (?:job )?list)?(?::? (https:\\/\\/\\S+))?|add (https:\\/\\/\\S+) (?:to|on|in) my (?:job )?(?:list|jobs)`, "add_job", any),
  rule(`i (?:really )?(?:like|love) (it|this|that|(?:this |that |the ).*${ONE})|(?:save|keep) (it|this|that|(?:this |that |the ).*${ONE})(?: (?:for later|on my list|in my list|to my list))?|(?:save|keep) (.+) for later|(?:add|put) (.+) (?:to|on) my list`, "mark_job", mark("saved")),

  rule(`(?:upload|attach|put|add|drop|use)(?: in)? ${RESUME}(?: (?:for|from) .+?)?(?: (?:here|in|(?:in|on|to|into|onto|with|for) (?:it|(?:the|this|that) (?:form|page|site|application|job))))?`, "attach_resume", () => ""),
  rule("apply with my resume", "apply_job", () => ""),
  rule(`(?:apply|send (?:in )?(?:my |the |an )?(?:application|resume))(?: now| already)?(?: (?:to|for|at|with) (.+))?|(?:fill (?:in|out)|start|do|begin|complete)(?: (?:the|my|an|that|this))? (?:job )?(?:application|form|application form)(?: (?:for|at|to|of) (.+))?`, "apply_job", any),

  rule(`compare (?:the )?(?:(?:first|top|best) )?(?:two|2)(?: ${ONE}s?| ones| jobs| matches)?`, "compare_jobs", () => "first | second"),
  rule(`(?:compare|which(?: ${ONE})? is better(?: for me)?,?) (?:the )?(.+?) (?:and|or|with|to|vs\\.?|versus) (?:the )?(.+)`, "compare_jobs", (found) => `${found[1]} | ${found[2]}`),
  rule(`(?:tell me )?why (?:does|do|would|is|did|should|are)(?: (?:you|i)\\b)? ?(?:pick|picked|choose|suggest|recommend|show(?: me)?|apply (?:to|for)|like)? ?(.*?)(?: (?:fits?|match(?:es)?|suits?|good|a (?:good )?(?:fit|match)|(?:a )?good(?: for me)?|right|at the top|first))?(?: (?:me|for me|with me))?|(?:tell me )?why (it|this|that|this ${ONE}|that ${ONE}|the .+ ${ONE})(?: (?:fits?|matches|suits)(?: me)?)?|why`, "why_job", any),
  rule(`how (?:well|good) (?:does|do|is|would) (.+?) (?:fit|match|suit)(?: me)?|how good (?:is|of a (?:fit|match) is) (.+?)(?: for me)?|(?:is|would) (.+?)(?: be)? (?:a )?(?:good|right|great)(?: (?:fit|match|one))?(?: for me)?|(?:does|do) (.+?) (?:fit|match|suit) me|(?:am i|would i be|do i|can i)(?: (?:a|be|get))*(?: good)? ?(?:fit|match|qualified|qualify|have a chance|good enough)(?: (?:for|with|at) (.+))?|what(?:'s| is| am i) missing(?: (?:for|in|at) (.+))?`, "why_job", any),

  rule(`(?:how much|what) (?:does|do|would|will) (.+?) (?:pay|offer)|what${IS} the (?:pay|salary)(?: (?:for|at|of) (.+))?|how much is (it|that|this)|(?:does|do|will|would|can) (.+?) (?:sponsor|give|offer)(?: (?:me|a|an|my|any))*(?: ?(?:visas?|h-?1b|sponsorship))?|is (.+?) (?:remote|hybrid|on ?site|in (?:the|an) office|full[- ]time|entry[- ]level)|where is (it|this|that|this ${ONE}|that ${ONE}|the .+ ${ONE})(?: located| based)?|how many years(?: of experience)? (?:does|do) (.+?) (?:want|need|ask for|require)|(?:when was|how old is) (.+?)(?: posted)?|is (.+?) (?:still (?:open|there|up|online|available)|closed)`, "tell_job", any),
  rule(`(?:read|show|tell)(?: me)? (?:the )?(?:job )?(?:description|details)(?: (?:of|for) (.+))?|where is (?:it|the job)|(?:tell|show)(?: me)? the (first|second|third|fourth|fifth)|(?:tell me|say|read me|i want to know|give me)(?: (?:some|a bit|a little))?(?: more)?(?: (?:details|info|information))? (?:about|on) (.+)|(?:tell me|say) more|(?:more|the) (?:details|info|information)(?: (?:about|on|for) (.+))?|what${IS} (it|this|that|this ${ONE}|that ${ONE}|the .+ ${ONE})(?: about| like)?|(?:read|show|describe)(?: me)? (it|this|that|(?:this |that |the |job ).*?)(?: to me| again)?|what (?:would|do|will) (?:i|you) do (?:there|in it|at .+)|(?:(?:what|how) about )?((?:the|that) .+ ${ONE})|(?:(?:what|how) about )?the (first|second|third|fourth|fifth)`, "tell_job", any),
  rule(`(?:open|go to|visit)(?: up)? (it|this|that|(?:this |that |the |job ).*?)(?: in a (?:new )?tab)?|(?:open|go to|show me) the (?:job )?(?:posting|page|website|site|link)(?: (?:of|for) (.+))?|open the job (?:at |from )(.+)`, "open_job", any),

  rule(`(?:tell me )?what (?:do|did|have) (?:you|i) (?:know|remember|saved?|learn(?:ed)?|tell you|told you|have)(?: (?:about|on|of)) (?:me|myself)|(?:show|tell|read)(?: me)? what you (?:know|remember|have saved|have) (?:about|on) me|who am i`, "about_me", () => ""),
  rule(`what${IS} my (phone(?: number)?|e-?mail(?: address)?|visa(?: status)?|address|gpa|start date|salary expectation|expected (?:pay|salary)|linkedin|github|website|degree|school|major|graduation(?: date)?|name)|do i need (sponsorship)|when can i (start)`, "about_me", any),
  rule(`(?:forget|delete|remove|don't remember)(?: about)?(?: that)? (my .+|(?:i |i'm |i am ).+)`, "forget_me"),
  rule(`(?:which|what)(?: job)? (?:sources|boards|job boards|sites|companies) (?:do|are) you (?:use|look at|check|search|using|looking at|checking)|where do you (?:look|search)(?: for jobs)?|(?:list|show|read)(?: me)? (?:the |my |your )?(?:job )?(?:sources|boards)`, "list_sources", () => ""),
  rule(`(?:add|follow|watch|use|check|include|turn on|switch on)(?: a)? ?(?:new )?(?:source|job board|board)?:? ?(.+?) (?:as a (?:job )?(?:source|board|job board)|to (?:my |the |your )?(?:job )?(?:sources|boards))|(?:add|follow|watch) (this company|this board|this source)|add (?:a |another )?(?:new )?(?:job )?(?:source|board)(?::? (.+))?|(?:add|follow) ((?:https?:\\/\\/)?\\S*(?:greenhouse\\.io|lever\\.co|ashbyhq\\.com)\\S*)|(?:turn|switch) on (himalayas|remotive|jobicy|remote ?ok|arbeitnow)`, "add_source", any),
  rule(`(?:remove|delete|stop using|drop|turn off|switch off)(?: the)?(?: source)? (.+?) (?:as a source|from (?:my |the |your )?(?:job )?(?:sources|boards)|source)|(?:unfollow|stop looking at|stop checking) (.+)|(?:turn|switch) off (himalayas|remotive|jobicy|remote ?ok|arbeitnow)`, "remove_source", any),
  rule("(?:what|how) can (?:you|i) (?:do|say|help)(?: me)?(?: here)?(?: (?:with|about|for))? (?:my |the )?(?:jobs?|job search|applications?|resume)|help me (?:with )?(?:my |the )?(?:job search|find a job|get a job|find work)", "jobs_help", () => ""),

  rule(`(?:find|get|search(?: for)?|look for|i'?m looking for|i am looking for|i (?:want|need)|are there(?: any)?|do you have(?: any)?|show)(?: me)? (.*\\b(?:jobs?|roles?|positions?|internships?|openings?|work)\\b.*)`, "find_jobs"),
  rule(`(?:(?:show|give|keep|find)(?: me)? )?(?:only|just) (.+)|(?:show|hide|filter)(?: me)?(?: out)? (.+ (?:ones|only|first))|(?:hide|no|without|exclude|not)(?: any)? (.+)|sort (?:them |it )?by (.+)|(?:what about|how about|and|with|from|in|over|under) (.+)|(?:the )?(?:newest|best paid|highest paid|remote|hybrid|entry level) (?:ones|first)|(?:remote|hybrid|on ?site|entry level|last week|this week|today|sponsorship)|(?:ones? |those )(?:with|from|in|that) (.+)|(?:show me )?(?:any |the )?(?:jobs|ones|anything|something) (?:in|at|with|from|that|which|near) (.+)|do you have (?:any|some)(?:thing| jobs) (?:in|at|with) (.+)|(?:which|what)(?: one| job)? pays (?:the )?(?:most|best)|(?:clear|remove|reset)(?: (?:all|the|my))* filters?|show(?: me)? (?:all|everything)(?: of them| again)?`, "filter_jobs", (found) => found[0]),
];
/** Said about anything, so they only count while the talk is about jobs, or with one of the words below. */
const SURE_WORDS = /\b(jobs?|roles?|positions?|internships?|resume|cover letter|application|sources?|job board|interview|sponsor\w*)\b/i;
const ALWAYS = ["apply_job", "attach_resume", "applied_jobs", "job_status", "about_me", "list_sources", "add_source", "add_job", "remove_source", "jobs_help", "forget_me"];

const SHORT = { tel: "tell", shw: "show", nxt: "next", u: "you", ur: "your", wat: "what", abt: "about", ths: "this", thsi: "this", teh: "the", dont: "don't", im: "I'm", ive: "I've", whats: "what's", cv: "resume", curriculum: "resume", pls: "please", plz: "please", rezume: "resume" };
const JOB_VOCABULARY = "resume only remote hybrid sponsorship sponsor sponsors applied apply application applications interested interview interviews offer changes change changed undo first second third fourth fifth internship internships company letter cover source sources remember about next another previous show tell open save download find mark make tailor what which where does match matches fits missing level entry senior junior last week month jobs position engineer developer filters forget board boards"
  .split(" ");
const KNOWN_WORDS = new Set([...JOB_VOCABULARY, "apple", "reply", "fire", "word", "words", "said", "send", "lever", "chance", "charge", "shop", "same", "opens", "text", "marked", "matter", "sounds", "covers", "month", "mouth", "week", "weeks", "board", "undone", "firms", "there", "where", "these", "those"]);

/** How many letters are wrong, missing or swapped between two words. Stops counting at three. */
function lettersOff(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let [older, old] = [[], Array.from({ length: b.length + 1 }, (_item, index) => index)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(old[j] + 1, row[j - 1] + 1, old[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1);
    }
    [older, old] = [old, row];
  }
  return Math.min(3, old[b.length]);
}
/** Whether a word is the other one with a typo. Short words have to be right. */
const isTypoOf = (typed, word) => typed.length >= 4 && word.length >= 4 && lettersOff(typed, word) <= (Math.min(typed.length, word.length) >= 8 ? 2 : 1);

function fixTypos(words, names) {
  return words.replace(/[\p{L}']+/gu, (typed) => {
    const low = typed.toLowerCase();
    if (Object.hasOwn(SHORT, low)) return SHORT[low];
    if (low.length < 4 || KNOWN_WORDS.has(low) || names.has(low)) return typed;
    const near = JOB_VOCABULARY.filter((word) => isTypoOf(low, word));
    // Swapped letters are the likeliest.
    const letters = (word) => [...word].sort().join("");
    return near.find((word) => letters(word) === letters(low)) ?? near[0] ?? typed;
  });
}

const JOB_POLITE = /^(?:(?:um+|uh+|hey|hi|ok|okay|alright|please|now|and|then|so|also|well|actually|yes|yeah|sure|great|cool|nice|thanks|can you|could you|would you|will you|can we|can i|could i|you can|i want you to|i want to|i'd like you to|i'd like to|i would like to|let's|lets|let me|go ahead and|help me|just|maybe)[\s,]+)+(?=\S)/i;
const JOB_ENDING = /[\s,]+(?:please|now|for me|for me please|thanks|thank you|again please|right now|then|ok|okay)$/i;

/**
 * What the user wants from the Jobs helper. `isSure` is false for words that could be about
 * anything, such as "tell me more". Null if it is something else.
 * @param {string[]} [names] Words that aren't typos, such as the names of companies.
 */
function readJobWords(words, names = []) {
  const said = String(words)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u2019/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?\s]+$/, "");
  if (!said || said.length > 200) return null;
  // A link has no typos.
  const fixed = /:\/\/|\.\w+\//.test(said) ? said : fixTypos(said, new Set(names));
  for (const version of new Set([said, fixed])) {
    for (const short of new Set([version.replace(JOB_ENDING, "").replace(JOB_POLITE, "").replace(JOB_ENDING, ""), version])) {
      for (const [pattern, command, about] of JOB_RULES) {
        const found = pattern.exec(short);
        if (found) return { command, with: about(found).trim(), said: short, isSure: ALWAYS.includes(command) ? !/^apply(?: now)?$/i.test(short) : SURE_WORDS.test(short) };
      }
    }
  }
  return null;
}

/** What to keep, from "remember that I like window seats". Only ever from the user's own words. */
function readMemo(words) {
  const memo = /^(?:please\s+)?(?:remember|note|keep in mind|don'?t forget)(?:\s*[:,]|\s+that)?\s+(.{4,300})$/i.exec(String(words).trim())?.[1];
  return memo && !/\?$/.test(memo) && !/^(when|what|where|who|how|the time|me\b)/i.test(memo) ? memo.replace(/\s+/g, " ") : null;
}

/** The one that has all the words, or most of them. */
function bestMatch(items, words, textOf) {
  const parts = String(words).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((part) => part && !["a", "an", "the", "my", "in", "to", "for", "tab", "page", "at", "job", "one"].includes(part));
  if (parts.length === 0) return null;
  const scored = items.map((item) => ({ item, hits: parts.filter((part) => new RegExp(`(^|[^\\p{L}\\p{N}])${part}`, "u").test(textOf(item).toLowerCase())).length }));
  const best = scored.reduce((a, b) => (b.hits > a.hits ? b : a), { item: null, hits: 0 });
  return best.hits >= Math.ceil(parts.length / 2) ? best.item : null;
}

module.exports = { COMMANDS, JOB_COMMANDS, NAMES, NEEDS_YES, bestMatch, isTypoOf, readCommand, readJobWords, readMemo, stageIn };
