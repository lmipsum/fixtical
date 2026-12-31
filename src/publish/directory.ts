import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { CalendarResult } from "../build.ts";
import type { PageConfig } from "../config.ts";
import { type PagesOptions, sitePages } from "../formats/pages.ts";
import { STATE_FILE, type State } from "../state/state.ts";

/**
 * The calendars' published content without their generation times: equal
 * digests mean nothing a subscriber sees has changed.
 */
export function contentDigest(results: readonly CalendarResult[], pages: readonly PageConfig[] = []): string {
  const hash = createHash("sha256");
  // The pages and which calendar is on which: a change of them is published too.
  if (pages.length) hash.update(`${JSON.stringify({ pages, on: results.map((r) => [r.slug, r.page]) })}\n`);
  for (const r of results) {
    if (!r.ics || !r.json) continue;
    hash.update(`${r.slug}\n${r.ics.replace(/^DTSTAMP:.*\r\n/gm, "")}\n`);
    hash.update(`${JSON.stringify({ ...r.json, generated_at: null })}\n`);
  }
  return hash.digest("hex");
}

async function writeAtomic(path: string, content: string): Promise<void> {
  const tmp = `${path}.tmp`;
  await writeFile(tmp, content, "utf8");
  await rename(tmp, path);
}

/**
 * Writes the feeds, their JSON, the index pages and the state into `dir`, which is
 * published: the annotations stay in the calendars only, out of the state. The feeds
 * stay at the root, so moving a calendar to another page keeps its address.
 */
export async function writeDirectory(
  dir: string,
  results: readonly CalendarResult[],
  state: State,
  site: PagesOptions = {},
): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  const written: string[] = [];
  for (const r of results) {
    if (!r.ics || !r.json) continue;
    await writeAtomic(join(dir, `${r.slug}.ics`), r.ics);
    await writeAtomic(join(dir, `${r.slug}.json`), `${JSON.stringify(r.json, null, 2)}\n`);
    written.push(`${r.slug}.ics`, `${r.slug}.json`);
  }
  for (const { path, html } of sitePages(results, site)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeAtomic(join(dir, path), html);
    written.push(path);
  }
  const { notes: _notes, ...published } = state;
  await writeAtomic(join(dir, STATE_FILE), `${JSON.stringify(published)}\n`);
  written.push(STATE_FILE);
  return written;
}
