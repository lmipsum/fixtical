import type { Annotations } from "./annotations.ts";
import { build, type CalendarResult } from "./build.ts";
import type { Config } from "./config.ts";
import { Geocoder } from "./geocode.ts";
import type { FetchLike } from "./http.ts";
import { contentDigest, writeDirectory } from "./publish/directory.ts";
import type { Client } from "./sources/client.ts";
import { sourceKeys } from "./sources/index.ts";
import type { State } from "./state/state.ts";

/** The API keys a build can use: the geocoder's and the sources' by source name. */
export interface Keys {
  googleKey?: string;
  sources: Readonly<Record<string, string | undefined>>;
}

/** The keys from their environment variables. */
export function readKeys(env: NodeJS.ProcessEnv): Keys {
  return { googleKey: env.FIXTICAL_GOOGLE_MAPS_KEY?.trim(), sources: sourceKeys(env) };
}

export interface SiteOptions {
  /** The directory written, which is published. */
  out: string;
  /** Address the pages are published at; without it they link the files only. */
  siteUrl?: string;
  annotations?: Annotations;
  /** False: only calendars never read are read; the others use their last fixtures. */
  fetch?: boolean;
  keys: Keys;
  fetchFn: FetchLike;
}

/**
 * Builds the calendars and writes them, their pages and the state into `out`:
 * the one way the action and the CLI publish.
 */
export async function buildSite(
  config: Config,
  state: State,
  client: Client,
  now: Date,
  options: SiteOptions,
): Promise<{ results: CalendarResult[]; state: State }> {
  const fetch = options.fetch ?? true;
  const { results, state: next } = await build(config, state, client, now, {
    annotations: options.annotations,
    geocoder: fetch ? new Geocoder({ googleKey: options.keys.googleKey, fetch: options.fetchFn }) : null,
    keys: options.keys.sources,
    fetch,
  });
  next.digest = contentDigest(results, config.pages);
  await writeDirectory(options.out, results, next, { siteUrl: options.siteUrl, pages: config.pages });
  return { results, state: next };
}
