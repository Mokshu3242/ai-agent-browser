import { readStored, saveStored, useStored } from "./hooks";
import type { Job, Privacy, Provider } from "./api";

export const jobs: { id: Job; name: string; about: string }[] = [
  { id: "control", name: "Control", about: "Plans the work and hands each step to a model" },
  { id: "read", name: "Reading", about: "Finds facts, explains and compares" },
  { id: "quick", name: "Quick jobs", about: "Short summaries and lists" },
  { id: "look", name: "Looking", about: "Pictures, colours and layout" },
];

export const jobName = (id: Job) => jobs.find((job) => job.id === id)!.name;

/** Models the user set by hand. A job that isn't here gets one automatically. */
export function useModelChoices() {
  return useStored<Partial<Record<Job, string>>>("models.choices", {});
}

/** Changes the model of one job from outside a component. */
export function chooseModel({ job, model }: { job: Job; model: string }) {
  saveStored("models.choices", { ...readStored<Choices>("models.choices", {}), [job]: model });
  window.dispatchEvent(new Event("models-changed"));
}

export type Choices = ReturnType<typeof useModelChoices>[0];

/** Who may see pages. Until the user changes it, that is nobody but this laptop. */
/** The companies that may hear the user. */
export const useVoiceApproval = () => useStored<string[]>("voice.approved", []);

export function usePrivacy() {
  const [stored, setStored] = useStored<{ mode: string; approved: string[] }>("cloud.privacy", {
    mode: "local",
    approved: [],
  });
  const privacy: Privacy = { cloudOn: stored.mode !== "local", approved: stored.approved };
  const setPrivacy = ({ cloudOn, approved }: Privacy) =>
    setStored({ mode: cloudOn ? "ask" : "local", approved });
  return [privacy, setPrivacy] as const;
}

/** A cloud choice looks like "groq::model". Ollama names never hold "::". */
export function cloudChoice(choice: string | undefined) {
  const [providerId, model] = choice?.split("::") ?? [];
  return model ? { providerId, model } : null;
}

/** The provider that does this job right now, or null if it stays on this laptop. */
export function providerFor(
  job: Job,
  choices: Choices,
  privacy: Privacy,
  providers: Provider[] | null,
) {
  if (!privacy.cloudOn) return null;
  const id = cloudChoice(choices[job])?.providerId;
  return providers?.find((provider) => provider.id === id && provider.keyEnd !== null) ?? null;
}

/** Every provider that may get something from a page with these settings. */
export function providersInUse(
  choices: Choices,
  privacy: Privacy,
  providers: Provider[] | null,
) {
  const found = jobs.map((job) => providerFor(job.id, choices, privacy, providers));
  return [...new Set(found.filter((provider) => provider !== null))];
}

/** One line on where a page may go with these providers. */
export function whereItGoes(inUse: Provider[], privacy: Privacy) {
  if (inUse.length === 0) return "Stays on this laptop";
  return inUse.every(({ id }) => privacy.approved.includes(id))
    ? `May go to ${inUse.map(({ name }) => name).join(", ")}`
    : "Asks before it leaves this laptop";
}
