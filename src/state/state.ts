import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Fixture } from "../fixture.ts";
import type { PlaceCache } from "../geocode.ts";
import type { Resolved } from "../sources/types.ts";

export const STATE_FILE = "state.json";

export interface CalendarState {
  resolved: Resolved | null;
  /** The last good fixtures: published again while the source cannot be read. */
  fixtures: Fixture[];
  /** When the fixtures last changed; unchanged builds leave the state as it was. */
  updatedAt: string | null;
  /** Since when the source cannot be read; null while it can. */
  failingSince: string | null;
}

export interface State {
  schema: 1;
  calendars: Record<string, CalendarState>;
  /** Venue addresses, shared by every calendar. */
  places: PlaceCache;
  /** Annotation files producers sent with a repository dispatch, by producer. */
  notes?: Record<string, string>;
  /** When the sources were last read (or tried). */
  fetchedAt?: string;
  /** The published calendars' content, without generation times: see contentDigest(). */
  digest?: string;
}

/** The previous state could not be read: building without it would drop the last good fixtures. */
export class StateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StateError";
  }
}

export function emptyState(): State {
  return { schema: 1, calendars: {}, places: {} };
}

function isCalendarState(value: unknown): value is CalendarState {
  const v = value as CalendarState;
  return (
    !!v &&
    typeof v === "object" &&
    Array.isArray(v.fixtures) &&
    (v.resolved === null || typeof v.resolved === "object")
  );
}

/**
 * The state from its JSON text; none (null or empty) is the first build.
 * Throws StateError when the text is not a state of this schema.
 */
export function parseState(text: string | null): State {
  if (!text) return emptyState();
  let data: State;
  try {
    data = JSON.parse(text) as State;
  } catch {
    throw new StateError("previous state: not JSON");
  }
  if (data?.schema !== 1 || typeof data.calendars !== "object" || data.calendars === null)
    throw new StateError("previous state: not a state of schema 1");
  const calendars: Record<string, CalendarState> = {};
  for (const [slug, cal] of Object.entries(data.calendars)) {
    if (isCalendarState(cal)) calendars[slug] = { ...cal, failingSince: cal.failingSince ?? null };
  }
  const places =
    typeof data.places === "object" && data.places !== null && !Array.isArray(data.places) ? data.places : {};
  const notes: Record<string, string> = {};
  if (typeof data.notes === "object" && data.notes !== null) {
    for (const [name, text] of Object.entries(data.notes)) if (typeof text === "string") notes[name] = text;
  }
  return {
    schema: 1,
    calendars,
    places,
    ...(Object.keys(notes).length ? { notes } : {}),
    ...(typeof data.fetchedAt === "string" ? { fetchedAt: data.fetchedAt } : {}),
    ...(typeof data.digest === "string" ? { digest: data.digest } : {}),
  };
}

/** The state written into `dir`; none there is the first build. Throws StateError when it cannot be read. */
export async function readState(dir: string): Promise<State> {
  let text: string;
  try {
    text = await readFile(join(dir, STATE_FILE), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return emptyState();
    throw new StateError(`previous state: ${(e as NodeJS.ErrnoException).code ?? "unreadable"}`);
  }
  return parseState(text);
}
