import { mlsz } from "./mlsz.ts";
import { mrsz } from "./mrsz.ts";
import { mvlsz } from "./mvlsz.ts";
import type { Source } from "./types.ts";

/** Every source, by the name a calendar's `source` setting uses. */
export const SOURCES: ReadonlyMap<string, Source> = new Map([
  [mlsz.name, mlsz],
  [mvlsz.name, mvlsz],
  [mrsz.name, mrsz],
]);

/** The API keys of the sources that need one, by source name, from their environment variables. */
export function sourceKeys(env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const keys: Record<string, string | undefined> = {};
  for (const source of SOURCES.values()) if (source.keyEnv) keys[source.name] = env[source.keyEnv]?.trim();
  return keys;
}
