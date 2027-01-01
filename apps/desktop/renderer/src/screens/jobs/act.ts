/** Does something and gives back what went wrong, or "". */
export const act = async (name: string, ...input: unknown[]) => (await window.browserAPI.doJobs(name, ...input)).error ?? "";
export const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
