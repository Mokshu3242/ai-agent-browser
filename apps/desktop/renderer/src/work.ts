/** A question or a task in a tab, as other parts of the app show it. */
export type Work = {
  kind: "question" | "task";
  text: string;
  state: "working" | "needs-ok" | "done" | "stopped" | "failed";
  /** The answer, or what went wrong. */
  result: string;
};

/** What each tab is doing or did last, by tab id. */
export type WorkByTab = Record<number, Work | null>;

export const isGoing = (work: Work | null | undefined) =>
  work?.state === "working" || work?.state === "needs-ok";
