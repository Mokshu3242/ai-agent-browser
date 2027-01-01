import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";

/** Looks for words in the page. It sits above the page, because the page is drawn on top of the UI. */
export function FindBar({ tabId, start = "", onClose }: { tabId: number; start?: string; onClose: () => void }) {
  const [words, setWords] = useState(start);
  const [found, setFound] = useState<{ current: number; total: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const stopFound = window.browserAPI.onFound?.((result) => {
      if (result.tabId === tabId) setFound(result);
    });
    const stopFind = window.browserAPI.onFind?.((id) => {
      if (id === tabId) input.current?.select();
    });
    return () => {
      stopFound?.();
      stopFind?.();
      void window.browserAPI.stopFind?.().catch(() => {});
    };
  }, [tabId]);

  useEffect(() => {
    if (start) void window.browserAPI.findInPage?.(start);
  }, [start]);

  const step = (back: boolean) => words && void window.browserAPI.findInPage?.(words, { back, again: true });

  return (
    <form
      className="find"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        step(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
        if (event.key === "Enter" && event.shiftKey) {
          event.preventDefault();
          step(true);
        }
      }}
    >
      <Icon name="search" size={15} />
      <input
        ref={input}
        value={words}
        placeholder="Find in this page"
        aria-label="Find in this page"
        onChange={(event) => {
          setWords(event.target.value);
          setFound(null);
          void window.browserAPI.findInPage?.(event.target.value);
        }}
      />
      <span className="mute" role="status">
        {words && found && (found.total ? `${found.current} of ${found.total}` : "Not found")}
      </span>
      <button type="button" className="ib" title="The one before" aria-label="The one before" onClick={() => step(true)}>
        <Icon name="arrow-left" size={16} />
      </button>
      <button type="submit" className="ib" title="Next one" aria-label="Next one">
        <Icon name="arrow-right" size={16} />
      </button>
      <button type="button" className="ib" title="Close" aria-label="Close" onClick={onClose}>
        <Icon name="x" size={16} />
      </button>
    </form>
  );
}
