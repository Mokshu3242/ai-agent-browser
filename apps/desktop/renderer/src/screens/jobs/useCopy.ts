import { useEffect, useState } from "react";

/** Copies a text, and says for a moment how that went. */
export function useCopy() {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(setSaid, 2_500, "");
    return () => clearTimeout(timer);
  }, [said]);
  const copy = (text: string) =>
    void window.browserAPI.copyText(text).then(
      () => setSaid("Copied"),
      () => setSaid("That didn't work"),
    );
  return [said, copy] as const;
}
