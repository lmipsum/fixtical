import { appendFile } from "node:fs/promises";
import { collectNotes } from "./annotations.ts";
import { type CalendarResult, fetchDue } from "./build.ts";
import { type Config, ConfigError, loadConfig, readConfig } from "./config.ts";
import { Client, defaultFetch, type FetchLike } from "./http.ts";
import { parseTopic, sendNtfy } from "./notify/ntfy.ts";
import { Gist, GistError } from "./publish/gist.ts";
import { buildSite, type Keys, readKeys } from "./site.ts";
import { emptyState, parseState, readState, STATE_FILE, type State } from "./state.ts";
import { NOTIFY } from "./texts.ts";

type Env = NodeJS.ProcessEnv;

function input(env: Env, name: string): string {
  return (env[`INPUT_${name.toUpperCase()}`] ?? "").trim();
}

/** Workflow commands and files of GitHub Actions. */
async function setOutput(env: Env, name: string, value: string): Promise<void> {
  if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function addSummary(env: Env, markdown: string): Promise<void> {
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}

function command(name: string, message: string, title?: string): void {
  const encode = (s: string) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  const property = (s: string) => encode(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
  console.log(`::${name}${title ? ` title=${property(title)}` : ""}::${encode(message)}`);
}

/** Hides credentials, and every form of them the run could print, from the log. */
function mask(...values: (string | undefined)[]): void {
  for (const v of values) if (v) console.log(`::add-mask::${v}`);
}

/** The previous state could not be read: building without it would drop the last good fixtures. */
class StateError extends Error {}

async function previousState(
  gistFiles: Map<string, string> | null,
  stateUrl: string,
  out: string,
  fetchFn: FetchLike,
): Promise<State> {
  if (gistFiles) return parseState(gistFiles.get(STATE_FILE) ?? null);
  if (stateUrl) {
    let response: Response;
    try {
      response = await fetchFn(stateUrl, { signal: AbortSignal.timeout(20000) });
    } catch (e) {
      throw new StateError(`previous state: ${e instanceof Error ? e.name : "request failed"}`);
    }
    // Not published yet: the first build.
    if (response.status === 404) return emptyState();
    if (!response.ok) throw new StateError(`previous state: HTTP ${response.status}`);
    return parseState(await response.text());
  }
  return await readState(out);
}

/** The job summary's table of the builds; a status keeps its pipes and backslashes. */
export function summaryTable(results: readonly CalendarResult[]): string {
  const rows = results.map((r) => {
    const status = !r.fetched
      ? "not read this time"
      : !r.error
        ? "updated"
        : r.ics
          ? `not updated: ${r.error}`
          : `failed: ${r.error}`;
    return `| ${r.slug} | ${r.fixtures.length} | ${status.replace(/[\\|]/g, "\\$&")} |`;
  });
  return ["| Calendar | Fixtures | Status |", "|---|---|---|", ...rows].join("\n");
}

async function notify(results: readonly CalendarResult[], topic: string, fetchFn: FetchLike): Promise<void> {
  for (const r of results) {
    if (!r.fetched) continue;
    const message =
      r.error && !r.wasFailing ? NOTIFY.failing(r.error) : !r.error && r.wasFailing ? NOTIFY.recovered : null;
    if (message && !(await sendNtfy(topic, r.name, message, fetchFn))) {
      command("warning", "The notification could not be sent.");
    }
  }
}

/** The credentials of the environment; the ntfy topic is null when it names none. */
interface Credentials {
  token?: string;
  gistId?: string;
  topicSetting?: string;
  topic: string | null;
  keys: Keys;
}

function readCredentials(env: Env): Credentials {
  const topicSetting = env.FIXTICAL_NTFY_TOPIC?.trim();
  return {
    token: env.FIXTICAL_GIST_TOKEN?.trim(),
    gistId: env.FIXTICAL_GIST_ID?.trim(),
    topicSetting,
    topic: topicSetting ? parseTopic(topicSetting) : null,
    keys: readKeys(env),
  };
}

/** Hides the credentials, and every form of them the run could print, from the log. */
function maskCredentials(c: Credentials): void {
  mask(c.token, c.gistId, c.topicSetting, c.topic ?? undefined, c.topic ? `ntfy.sh/${c.topic}` : undefined);
  mask(c.keys.googleKey, ...Object.values(c.keys.sources));
}

/**
 * The configuration: the FIXTICAL_CONFIG variable, when set, takes the place of the file.
 * Null when it is invalid, its problems reported; `config` is null when there is none.
 */
async function loadActionConfig(env: Env): Promise<{ config: Config | null; path: string } | null> {
  const path = input(env, "config") || "fixtical.yml";
  const text = env.FIXTICAL_CONFIG?.trim();
  const name = text ? "FIXTICAL_CONFIG" : "fixtical.yml";
  try {
    return { config: text ? loadConfig(text, name) : await readConfig(path), path };
  } catch (e) {
    if (!(e instanceof ConfigError)) throw e;
    for (const problem of e.problems) command("error", problem, name);
    return null;
  }
}

/** The warnings and errors of the builds, the job summary and the outputs; the exit code. */
async function report(env: Env, results: readonly CalendarResult[], changed: boolean): Promise<number> {
  for (const r of results) {
    if (r.error) command(r.ics ? "warning" : "error", r.error, r.slug);
  }
  await addSummary(env, summaryTable(results));
  await setOutput(env, "configured", "true");
  await setOutput(env, "changed", String(changed));
  return results.some((r) => !r.ics) ? 1 : 0;
}

/**
 * The action: builds the configured calendars into `out` and, with a gist
 * token and id, keeps the state in that gist. Credentials come from the
 * environment (FIXTICAL_GIST_TOKEN, FIXTICAL_GIST_ID, FIXTICAL_NTFY_TOPIC).
 */
export async function run(
  env: Env = process.env,
  client: Client = new Client(),
  fetchFn: FetchLike = defaultFetch,
): Promise<number> {
  const credentials = readCredentials(env);
  maskCredentials(credentials);
  const { topic } = credentials;
  if (credentials.topicSetting && !topic)
    command("warning", "FIXTICAL_NTFY_TOPIC is not an ntfy topic name; notifications are off.");

  const loaded = await loadActionConfig(env);
  if (!loaded) return 1;
  const { config } = loaded;
  if (!config) {
    await addSummary(env, `Not configured: add ${loaded.path} to build calendars.`);
    await setOutput(env, "configured", "false");
    return 0;
  }

  const out = input(env, "out") || "public";
  const { token, gistId } = credentials;
  const gist = token && gistId ? new Gist(token, gistId, fetchFn) : null;
  try {
    const gistFiles = gist ? await gist.files() : null;
    const state = await previousState(gistFiles, input(env, "state_url"), out, fetchFn);
    const now = new Date();
    const { annotations, notes, problems } = collectNotes(state.notes ?? {}, input(env, "dispatch"), now);
    for (const problem of problems) command("warning", problem, "annotations");
    // The sources are read every few hours, or when asked; in between the calendars are
    // built from the fixtures read last, with the current annotations and links.
    const fetch = input(env, "fetch") === "always" || fetchDue(state, now);
    const { results, state: next } = await buildSite(config, state, client, now, {
      out,
      siteUrl: input(env, "site_url"),
      annotations,
      fetch,
      keys: credentials.keys,
      fetchFn,
    });
    // Reading the sources changes the state, which is published too.
    const changed = fetch || next.digest !== state.digest;
    // The gist keeps the state with the annotations, which the published one leaves out.
    if (Object.keys(notes).length) next.notes = notes;
    const stateText = `${JSON.stringify(next)}\n`;
    if (gist && gistFiles?.get(STATE_FILE) !== stateText) await gist.update({ [STATE_FILE]: stateText });
    if (topic) await notify(results, topic, fetchFn);
    if (input(env, "notify_test") === "true") {
      const sent = topic && (await sendNtfy(topic, "fixtical", NOTIFY.test, fetchFn));
      command(sent ? "notice" : "warning", sent ? "Test notification sent." : "Test notification not sent.");
    }
    return await report(env, results, changed);
  } catch (e) {
    if (!(e instanceof GistError || e instanceof StateError)) throw e;
    command("error", e.message, e instanceof GistError ? "gist" : "state");
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await run();
}
