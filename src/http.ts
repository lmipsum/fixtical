export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** The runtime's fetch, as the default of every injectable one. */
export const defaultFetch: FetchLike = (url, init) => fetch(url, init);

/** Waits `ms` milliseconds: the default of every injectable sleep. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
