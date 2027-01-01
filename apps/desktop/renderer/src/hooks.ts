import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Knowledge } from "./api";

/** What useStored last saved. */
export function readStored<T>(key: string, initial: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? initial : (JSON.parse(saved) as T);
  } catch {
    return initial;
  }
}

const stored = new Map<string, unknown>();
const watchers = new Map<string, Set<() => void>>();

/** Saves a value, and tells every part of the app that uses it. */
export function saveStored<T>(key: string, value: T) {
  stored.set(key, value);
  localStorage.setItem(key, JSON.stringify(value));
  void window.browserAPI.saveSettingsCopy({ ...localStorage });
  watchers.get(key)?.forEach((watcher) => watcher());
}

/**
 * Like useState, but the value is still there after a restart, and every part of
 * the app that uses the same key sees a change right away.
 */
export function useStored<T>(key: string, initial: T) {
  const subscribe = useCallback(
    (watcher: () => void) => {
      const all = watchers.get(key) ?? new Set();
      watchers.set(key, all.add(watcher));
      return () => all.delete(watcher);
    },
    [key],
  );
  const value = useSyncExternalStore(subscribe, () => {
    if (!stored.has(key)) stored.set(key, readStored(key, initial));
    return stored.get(key) as T;
  });
  const setValue = useCallback((next: T) => saveStored(key, next), [key]);
  return [value, setValue] as const;
}

/** Loads something, and loads it again everywhere when one user of it reloads. */
function useLoaded<T>(name: string, load: () => Promise<T>) {
  const [value, setValue] = useState<T | null>(null);

  useEffect(() => {
    let current = true;
    const refresh = () =>
      void load().then((result) => {
        if (current) setValue(result);
      });
    refresh();
    window.addEventListener(name, refresh);
    return () => {
      current = false;
      window.removeEventListener(name, refresh);
    };
  }, [name, load]);

  const reload = useCallback(async () => {
    window.dispatchEvent(new Event(name));
  }, [name]);
  return [value, reload] as const;
}

const loadModels = () => window.browserAPI.listModels();
const loadProviders = () => window.browserAPI.listProviders();

/** The models Ollama has on this laptop. Null until it answers. */
export function useOllama() {
  const [ollama, reload] = useLoaded("models-changed", loadModels);
  useEffect(() => {
    if (!ollama?.starting) return;
    const timer = setTimeout(() => void reload(), 1_500);
    return () => clearTimeout(timer);
  }, [ollama, reload]);
  return [ollama, reload] as const;
}

/** The cloud providers and whether each has a key. Null until they load. */
export const useProviders = () => useLoaded("providers-changed", loadProviders);

/** What the agents know and may do. Null until it loads. */
export function useKnowledge() {
  const [knowledge, setKnowledge] = useState<Knowledge | null>(null);

  useEffect(() => {
    const unsubscribe = window.browserAPI.onKnowledge(setKnowledge);
    void window.browserAPI.getKnowledge().then(setKnowledge);
    return unsubscribe;
  }, []);

  return knowledge;
}

/** The installed app starts with the settings from the version before it. */
export async function loadSettings() {
  if (localStorage.length > 0) return window.browserAPI.saveSettingsCopy({ ...localStorage });
  for (const [key, value] of Object.entries(await window.browserAPI.getSettingsCopy())) {
    localStorage.setItem(key, value);
  }
}

/** Hands over the settings that older versions kept in the UI. */
export function moveOldSettings() {
  const old: Record<string, unknown> = {};
  for (const [name, key] of [
    ["off", "agents.off"],
    ["rules", "agents.rules"],
    ["skillsOn", "skills.on"],
  ]) {
    if (localStorage.getItem(key) !== null) old[name] = readStored<unknown>(key, null);
  }
  if (Object.keys(old).length === 0) return;
  void window.browserAPI.importKnowledge(old).then(() => {
    for (const key of ["agents.off", "agents.rules", "skills.on"]) localStorage.removeItem(key);
  });
}
