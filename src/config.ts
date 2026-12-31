import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { SOURCES } from "./sources/index.ts";
import { LANGUAGE, LANGUAGES, type Language } from "./texts.ts";
import { COLOR_RE, isRecord, SLUG_RE } from "./values.ts";

export const CATEGORIES = ["men", "women", "futsal", "women-futsal", "youth"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface CalendarConfig {
  source: string;
  /** File name of the feed (`<slug>.ics`) and key of its state. */
  slug: string;
  color: string | null;
  teamUrl: string | null;
  /** The team's name as the source writes it, for sources without team pages or club numbers. */
  team: string | null;
  club: number | null;
  federation: number;
  category: Category;
  /** Regular expression on the competition name, narrowing the category. */
  competition: string | null;
  include: { league: boolean; cup: boolean };
  /** The page listing it (the slug of one of `pages`); null without pages. */
  page: string | null;
}

/** A page of the site listing some of the calendars. */
export interface PageConfig {
  /** Its address under the site: `<slug>/`. */
  slug: string;
  title: string;
  /** The page the site's main page shows. */
  isDefault: boolean;
  /** The language of the page and of its calendars' own texts. */
  language: Language;
}

export interface Config {
  /** The calendars switched on. */
  calendars: CalendarConfig[];
  /** The pages switched on that list a calendar, in the configured order; empty without pages. */
  pages: PageConfig[];
}

export class ConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`invalid configuration:\n  ${problems.join("\n  ")}`);
    this.name = "ConfigError";
    this.problems = problems;
  }
}

const CALENDAR_KEYS = new Set([
  "source",
  "slug",
  "color",
  "team_url",
  "team",
  "club",
  "federation",
  "category",
  "competition",
  "include",
  "page",
  "enabled",
]);
const PAGE_KEYS = new Set(["slug", "title", "default", "enabled", "language"]);

/** A true/false setting; `fallback` when it is not set. */
function flag(
  raw: Record<string, unknown>,
  key: string,
  where: string,
  problems: string[],
  fallback: boolean,
) {
  const value = raw[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") {
    problems.push(`${where}.${key}: expected true or false`);
    return fallback;
  }
  return value;
}

function defaultSlug(
  teamUrl: string | null,
  club: number | null,
  team: string | null,
  category: Category,
): string {
  if (teamUrl) return `team-${/(\d+)\.html$/.exec(teamUrl)?.[1] ?? "x"}`;
  if (club === null && team)
    return (
      team
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "team"
    );
  return category === "men" ? `club-${club}` : `club-${club}-${category}`;
}

/** Readers of a mapping's optional fields: null when not set, a problem added when of the wrong kind. */
function fieldReader(raw: Record<string, unknown>, where: string, problems: string[]) {
  return {
    str(key: string): string | null {
      const value = raw[key];
      if (value === undefined || value === null) return null;
      if (typeof value !== "string" || !value.trim()) {
        problems.push(`${where}.${key}: expected a non-empty string`);
        return null;
      }
      return value.trim();
    },
    int(key: string): number | null {
      const value = raw[key];
      if (value === undefined || value === null) return null;
      if (!Number.isInteger(value) || (value as number) < 0) {
        problems.push(`${where}.${key}: expected a non-negative integer`);
        return null;
      }
      return value as number;
    },
  };
}

/** The competitions a calendar includes: both without the setting. */
function includeOf(value: unknown, where: string, problems: string[]): CalendarConfig["include"] {
  if (value === undefined) return { league: true, cup: true };
  if (!Array.isArray(value) || value.length === 0 || !value.every((x) => x === "league" || x === "cup")) {
    problems.push(`${where}.include: a list of league and/or cup`);
    return { league: true, cup: true };
  }
  return { league: value.includes("league"), cup: value.includes("cup") };
}

/** Adds a problem when the `competition` setting is not a regular expression. */
function checkCompetition(competition: string | null, where: string, problems: string[]): void {
  if (!competition) return;
  try {
    new RegExp(competition, "iu");
  } catch {
    problems.push(`${where}.competition: not a valid regular expression`);
  }
}

/** A calendar's settings, and whether it is switched on. */
function calendar(
  raw: unknown,
  where: string,
  problems: string[],
): { cal: CalendarConfig; enabled: boolean } | null {
  if (!isRecord(raw)) {
    problems.push(`${where}: expected a mapping`);
    return null;
  }
  const before = problems.length;
  for (const key of Object.keys(raw)) {
    if (!CALENDAR_KEYS.has(key)) problems.push(`${where}: unknown key "${key}"`);
  }
  const { str, int } = fieldReader(raw, where, problems);

  const source = str("source") ?? "mlsz";
  if (!SOURCES.has(source)) problems.push(`${where}.source: one of ${[...SOURCES.keys()].join(", ")}`);
  const teamUrl = str("team_url");
  const club = int("club");
  const team = str("team");
  if (!teamUrl && club === null && !team) problems.push(`${where}: set team_url, club or team`);
  if (teamUrl && !/^https:\/\//.test(teamUrl)) problems.push(`${where}.team_url: expected an https link`);

  const categoryRaw = str("category") ?? "men";
  const category = (CATEGORIES as readonly string[]).includes(categoryRaw) ? (categoryRaw as Category) : null;
  if (!category) problems.push(`${where}.category: one of ${CATEGORIES.join(", ")}`);

  const competition = str("competition");
  checkCompetition(competition, where, problems);
  const color = str("color");
  if (color && !COLOR_RE.test(color)) problems.push(`${where}.color: expected #rrggbb`);
  const include = includeOf(raw.include, where, problems);

  const slug = str("slug") ?? defaultSlug(teamUrl, club, team, category ?? "men");
  if (!SLUG_RE.test(slug)) problems.push(`${where}.slug: lowercase letters, digits and dashes`);

  if (problems.length > before || !category) return null;
  const cal: CalendarConfig = {
    source,
    slug,
    color,
    teamUrl,
    team,
    club,
    federation: int("federation") ?? 0,
    category,
    competition,
    include,
    page: str("page"),
  };
  const enabled = flag(raw, "enabled", where, problems, true);
  // The source's own settings: e.g. water polo needs a club, volleyball a team.
  const own = SOURCES.get(source)?.validate(cal) ?? [];
  for (const problem of own) problems.push(`${where}.${problem}`);
  return own.length ? null : { cal, enabled };
}

/** A page's settings, and whether it is switched on. */
function page(
  raw: unknown,
  where: string,
  problems: string[],
): { page: PageConfig; enabled: boolean } | null {
  if (!isRecord(raw)) {
    problems.push(`${where}: expected a mapping`);
    return null;
  }
  const before = problems.length;
  for (const key of Object.keys(raw)) {
    if (!PAGE_KEYS.has(key)) problems.push(`${where}: unknown key "${key}"`);
  }
  const slug = typeof raw.slug === "string" ? raw.slug.trim() : "";
  if (!SLUG_RE.test(slug)) problems.push(`${where}.slug: lowercase letters, digits and dashes`);
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) problems.push(`${where}.title: expected a non-empty string`);
  const isDefault = flag(raw, "default", where, problems, false);
  const enabled = flag(raw, "enabled", where, problems, true);
  const language = raw.language ?? LANGUAGE;
  if (!(LANGUAGES as readonly unknown[]).includes(language))
    problems.push(`${where}.language: one of ${LANGUAGES.join(", ")}`);
  return problems.length > before
    ? null
    : { page: { slug, title, isDefault, language: language as Language }, enabled };
}

/**
 * The pages switched on that list a calendar switched on, the default one
 * marked (the configured default while it is shown, else the first page).
 * Adds the problems of the pages and of the calendars' `page` settings.
 */
function pagesOf(
  list: unknown,
  calendars: readonly { cal: CalendarConfig; enabled: boolean; where: string }[],
  problems: string[],
): PageConfig[] {
  if (list === undefined || list === null) {
    for (const { cal, where } of calendars)
      if (cal.page) problems.push(`${where}.page: no pages are configured`);
    return [];
  }
  if (!Array.isArray(list) || list.length === 0) {
    problems.push("pages: a list of at least one page");
    return [];
  }
  const pages: { page: PageConfig; enabled: boolean; where: string }[] = [];
  list.forEach((item, i) => {
    const where = `pages[${i}]`;
    const p = page(item, where, problems);
    if (p) pages.push({ ...p, where });
  });
  const slugs = new Set<string>();
  for (const { page: p } of pages) {
    if (slugs.has(p.slug)) problems.push(`pages: slug "${p.slug}" is used twice`);
    slugs.add(p.slug);
  }
  if (pages.filter((p) => p.page.isDefault).length > 1) problems.push("pages: more than one default");
  for (const { cal, where } of calendars) {
    if (!cal.page || !slugs.has(cal.page)) problems.push(`${where}.page: one of ${[...slugs].join(", ")}`);
  }
  for (const { page: p, where } of pages) {
    if (!calendars.some(({ cal }) => cal.page === p.slug)) problems.push(`${where}: no calendar names it`);
  }
  const shown = pages
    .filter(({ page: p, enabled }) => enabled && calendars.some((c) => c.enabled && c.cal.page === p.slug))
    .map(({ page: p }) => p);
  const main = shown.find((p) => p.isDefault) ?? shown[0];
  return shown.map((p) => ({ ...p, isDefault: p === main }));
}

/** The configuration from a YAML text; `name` is where it came from, for the messages. */
export function loadConfig(yamlText: string, name = "fixtical.yml"): Config {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = parseYaml(yamlText);
  } catch (e) {
    throw new ConfigError([`${name} is not valid YAML: ${e instanceof Error ? e.message : e}`]);
  }
  if (!isRecord(raw)) throw new ConfigError(["the configuration must be a mapping"]);

  const list = raw.calendars;
  const all: { cal: CalendarConfig; enabled: boolean; where: string }[] = [];
  if (!Array.isArray(list) || list.length === 0) {
    problems.push("calendars: at least one calendar");
  } else {
    list.forEach((item, i) => {
      const where = `calendars[${i}]`;
      const c = calendar(item, where, problems);
      if (c) all.push({ ...c, where });
    });
    const seen = new Set<string>();
    for (const { cal } of all) {
      if (seen.has(cal.slug)) problems.push(`calendars: slug "${cal.slug}" is used twice`);
      seen.add(cal.slug);
    }
  }
  const pages = pagesOf(raw.pages, all, problems);
  if (problems.length) throw new ConfigError(problems);
  // A calendar is built while it and its page are switched on.
  const onPage = (cal: CalendarConfig) => !cal.page || pages.some((p) => p.slug === cal.page);
  return { calendars: all.filter((c) => c.enabled && onPage(c.cal)).map((c) => c.cal), pages };
}

/**
 * The configuration from the file at `path`; null when it does not exist
 * (not configured). Throws ConfigError when it is invalid.
 */
export async function readConfig(path: string): Promise<Config | null> {
  let yaml: string;
  try {
    yaml = await readFile(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return null;
  }
  return loadConfig(yaml);
}
