#!/usr/bin/env node
import { parseArgs } from "node:util";
import { type Config, ConfigError, readConfig } from "./config.ts";
import { defaultFetch, type FetchLike } from "./http.ts";
import { buildSite, readKeys } from "./site.ts";
import { Client } from "./sources/client.ts";
import { readState, type State, StateError } from "./state/state.ts";

const USAGE = `Usage: fixtical build [--config fixtical.yml] [--out public] [--state DIR]

Builds one .ics feed (and a .json) per configured calendar into --out.
The state (last good fixtures) is written to --out and read from --state,
by default the output directory.`;

export async function main(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
  client: Client = new Client(),
  fetchFn: FetchLike = defaultFetch,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      config: { type: "string", default: "fixtical.yml" },
      out: { type: "string", default: "public" },
      state: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || positionals[0] !== "build") {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }
  let config: Config | null;
  try {
    config = await readConfig(values.config);
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(e.message);
      return 2;
    }
    throw e;
  }
  if (!config) {
    console.log(`Not configured: no ${values.config}.`);
    return 2;
  }
  let state: State;
  try {
    state = await readState(values.state ?? values.out);
  } catch (e) {
    if (!(e instanceof StateError)) throw e;
    console.error(e.message);
    return 1;
  }
  const { results } = await buildSite(config, state, client, new Date(), {
    out: values.out,
    keys: readKeys(env),
    fetchFn,
  });
  let missing = 0;
  for (const r of results) {
    if (!r.error) {
      console.log(`${r.slug}: ${r.fixtures.length} fixtures`);
    } else if (r.ics) {
      console.log(
        `${r.slug}: not updated (${r.error}); kept ${r.fixtures.length} fixtures from ${r.updatedAt}`,
      );
    } else {
      console.log(`${r.slug}: failed (${r.error}); nothing to publish yet`);
      missing += 1;
    }
  }
  return missing ? 1 : 0;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
