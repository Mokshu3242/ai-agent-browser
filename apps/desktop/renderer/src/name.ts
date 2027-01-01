// The name the user says when they mean the browser. In a room there is also a TV, or
// other people, and none of that is for it.

export const DEFAULT_NAME = "Nova";
const LONG_NAME = 5;

const plain = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Whether two words differ in one letter at most. A model often hears a name a bit wrong. */
function isNear(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  return Math.max(a.length, b.length) - start - end <= 1;
}

/** What the user said without the name, or null if the name isn't in it. */
export function withoutName(text: string, name: string) {
  const wanted = plain(name) || plain(DEFAULT_NAME);
  const words = text.trim().split(/\s+/);
  const at = words.findIndex((word) => {
    const heard = plain(word).replace(/[hs]$/, "");
    const own = wanted.replace(/[hs]$/, "");
    return heard === own || (wanted.length >= LONG_NAME && isNear(heard, own));
  });
  if (at < 0) return null;
  const isGreeted = at > 0 && /^(hey|hi|hello|ok|okay|yo)$/.test(plain(words[at - 1]));
  const before = words.slice(0, isGreeted ? at - 1 : at).join(" ");
  const after = words.slice(at + 1).join(" ");
  return `${before} ${after}`.trim().replace(/^[\s,.!?]+$/, "").replace(/,\s*$/, "");
}

/** How long after an answer the user can go on without the name. */
const FOLLOW_MS = 8_000;
/** After this many without the name it wants to hear it again, or a TV could keep it talking. */
const MOST_FOLLOWS = 4;

/** Decides who a sentence is for. */
export function createAttention(now = () => Date.now()) {
  let until = 0;
  let follows = 0;
  return {
    /** The user turned to it, or it just answered. */
    open: () => {
      until = now() + FOLLOW_MS;
    },
    /** The user pressed the logo or the microphone, so the next words are for it. */
    start: () => {
      follows = 0;
      until = now() + FOLLOW_MS * 2;
    },
    /** The words to act on, or null if they weren't for it. `startedAt` is when they began. */
    take: (text: string, name: string, startedAt = now()) => {
      const named = withoutName(text, name);
      if (named !== null) {
        follows = 0;
        return named;
      }
      if (startedAt > until || follows >= MOST_FOLLOWS) return null;
      follows += 1;
      return text;
    },
  };
}
