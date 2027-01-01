const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#].*)?$/i;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#].*)?$/i;

/** Turns what the user typed into a URL, or a search if it is not an address. */
export function toUrl(input: string): string {
  if (/^https?:\/\//i.test(input)) return input;

  // Local dev servers normally do not have HTTPS.
  if (LOCAL_HOST.test(input)) return `http://${input}`;
  if (DOMAIN.test(input)) return `https://${input}`;

  return `https://www.google.com/search?q=${encodeURIComponent(input)}`;
}
