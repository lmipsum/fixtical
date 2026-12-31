import { LANGUAGE, type Language, PAGE } from "../texts.ts";
import { COLOR_RE } from "../values.ts";
import { asset } from "./assets.ts";
import { APPLE_ICON, COPY_ICON, GOOGLE_ICON } from "./icons.ts";

const SHELL = asset("page.html");
const STYLE = asset("page.css");
const SCRIPT = asset("page.js");

export interface FeedLink {
  slug: string;
  name: string;
  /** The calendar's colour (#rrggbb), for its buttons. */
  color?: string | null;
  /** The competitions it covers, the league first. */
  competitions?: readonly string[];
  /** Where its matches come from, and its category: they choose the page's section. */
  source?: string;
  category?: string;
}

/** The section a feed is listed under: its source, a futsal category apart when the source has its heading. */
export function sectionOf(feed: FeedLink, language: Language = LANGUAGE): string {
  const source = feed.source ?? "";
  const sections = PAGE[language].sections;
  const futsal = /futsal/.test(feed.category ?? "") ? sections[`${source}-futsal`] : undefined;
  return futsal ?? sections[source] ?? source;
}

/** The competitions of some matches, the one with the most matches first. */
export function competitionsOf(fixtures: readonly { competition: string }[]): string[] {
  const counts = new Map<string, number>();
  for (const f of fixtures)
    if (f.competition) counts.set(f.competition, (counts.get(f.competition) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/** Black or white, whichever reads better on `color`. */
export function textOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r ?? 0) + 0.7152 * lin(g ?? 0) + 0.0722 * lin(b ?? 0);
  return luminance > 0.179 ? "#000" : "#fff";
}

/** A page of the site as the switcher links it. */
type PageLink = { slug: string; title: string };

export interface PageOptions {
  /** Address the page is published at; without it the page links the files only. */
  siteUrl?: string;
  /** The site's pages, for the switcher; none or one: no switcher. */
  pages?: readonly PageLink[];
  /** The page shown, one of `pages`. */
  current?: string;
  /** The way from this page to the site's root, for relative links: "" or "../". */
  root?: string;
  /** The language of the page; Hungarian without one. */
  language?: Language;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Links that subscribe to a feed at once: calendar apps (webcal) and Google Calendar. */
export function subscribeLinks(feedUrl: string): { webcal: string; google: string } {
  const webcal = feedUrl.replace(/^https?:\/\//, "webcal://");
  return { webcal, google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` };
}

/** The colour of a section: its first calendar's that has a valid one. */
function sectionColor(feeds: readonly FeedLink[]): string | null {
  return feeds.map((f) => f.color).find((c): c is string => !!c && COLOR_RE.test(c)) ?? null;
}

/** What every part of a page needs: where the feeds are, the way to the site's root, the texts. */
interface PageContext {
  /** The site's address with a trailing slash; empty: the page links the files only. */
  base: string;
  root: string;
  language: Language;
  text: (typeof PAGE)[Language];
}

function covers(feed: FeedLink): string {
  if (!feed.competitions?.length) return "";
  return `\n      <p class="covers">${feed.competitions.map((c) => `<span>${escapeHtml(c)}</span>`).join("")}</p>`;
}

/** A feed of a page without a site address: a link to its file. */
function fileItem(feed: FeedLink, ctx: PageContext): string {
  const file = `<p class="buttons"><a href="${ctx.root}${escapeHtml(feed.slug)}.ics">${ctx.text.file}</a></p>`;
  return `    <li>\n      <h3>${escapeHtml(feed.name)}</h3>\n      ${file}${covers(feed)}\n    </li>`;
}

/** A feed with its subscribe buttons and its address to copy. */
function feedItem(feed: FeedLink, ctx: PageContext): string {
  if (!ctx.base) return fileItem(feed, ctx);
  const { text } = ctx;
  const url = `${ctx.base}${feed.slug}.ics`;
  const { webcal, google } = subscribeLinks(url);
  const link = (href: string, icon: string, name: string) =>
    `<a class="button" href="${escapeHtml(href)}" title="${name}">${icon}<span>${name}</span></a>`;
  const shown = escapeHtml(url.replace(/^https?:\/\//, ""));
  return [
    "    <li>",
    `      <h3>${escapeHtml(feed.name)}</h3>`,
    `      <p class="buttons">${link(webcal, APPLE_ICON, text.apple)}${link(google, GOOGLE_ICON, text.google)}</p>${covers(feed)}`,
    `      <p class="address"><button class="copy" type="button" data-copy="${escapeHtml(url)}" title="${text.copy}">` +
      `<span class="url"><bdi dir="ltr">${shown}</bdi></span>${COPY_ICON}<span class="done">${text.copied}</span></button></p>`,
    "    </li>",
  ].join("\n");
}

/** The feeds by section, sections in the order their first feed comes, feeds in the given order. */
function groupBySection(feeds: readonly FeedLink[], language: Language): Map<string, FeedLink[]> {
  const sections = new Map<string, FeedLink[]>();
  for (const f of feeds) {
    const title = sectionOf(f, language);
    sections.set(title, [...(sections.get(title) ?? []), f]);
  }
  return sections;
}

/** A section in its team's colour: folding when `fold`, then open when `open`. */
function sectionHtml(
  title: string,
  feeds: readonly FeedLink[],
  fold: boolean,
  open: boolean,
  ctx: PageContext,
): string {
  const color = sectionColor(feeds);
  const style = color ? ` style="--cal: ${color}; --on-cal: ${textOn(color)}"` : "";
  const items = `  <ul>\n${feeds.map((f) => feedItem(f, ctx)).join("\n")}\n  </ul>`;
  if (fold) {
    return `  <details class="sport" name="sports"${open ? " open" : ""}${style}>\n  <summary>${escapeHtml(title)}</summary>\n${items}\n  </details>`;
  }
  const heading = title ? `  <h2>${escapeHtml(title)}</h2>\n` : "";
  return `  <section class="sport"${style}>\n${heading}${items}\n  </section>`;
}

/** Several sections fold, one open at a time, the first; a single one stays open. */
function sectionsHtml(feeds: readonly FeedLink[], ctx: PageContext): string {
  const sections = groupBySection(feeds, ctx.language);
  const fold = sections.size > 1;
  return [...sections].map(([title, list], n) => sectionHtml(title, list, fold, n === 0, ctx)).join("\n");
}

/** A select that opens the chosen page, with links in its place without scripts; none for a single page. */
function switcherHtml(pages: readonly PageLink[], current: PageLink | undefined, ctx: PageContext): string {
  if (pages.length < 2) return "";
  const pageUrl = (p: PageLink) => `${ctx.root}${escapeHtml(p.slug)}/`;
  return [
    `  <p class="pages"><span class="picker"><select aria-label="${ctx.text.page}">`,
    ...pages.map(
      (p) =>
        `    <option value="${pageUrl(p)}"${p === current ? " selected" : ""}>${escapeHtml(p.title)}</option>`,
    ),
    "  </select></span></p>",
    `  <noscript><p class="pages">${pages.map((p) => `<a href="${pageUrl(p)}">${escapeHtml(p.title)}</a>`).join(" · ")}</p></noscript>`,
    "",
  ].join("\n");
}

/** The page shell with its slots filled in one pass, so a value is never read as a slot. */
function fillShell(slots: Record<string, string>): string {
  return SHELL.replace(/\{\{(\w+)\}\}/g, (slot, name: string) => slots[name] ?? slot);
}

/**
 * A page listing the feeds for subscribing: a section per sport in its team's colour, the first one open,
 * each feed with icon links that subscribe at once and its address to copy.
 */
export function indexHtml(feeds: readonly FeedLink[], options: PageOptions = {}): string {
  const site = options.siteUrl ?? "";
  const language = options.language ?? LANGUAGE;
  const ctx: PageContext = {
    base: site && !site.endsWith("/") ? `${site}/` : site,
    root: options.root ?? "",
    language,
    text: PAGE[language],
  };
  const pages = options.pages ?? [];
  const current = pages.find((p) => p.slug === options.current);
  const switcher = switcherHtml(pages, current, ctx);
  // The script only enhances: the copy buttons, which need a site address, and the switcher.
  const scripted = ctx.base || switcher;
  return fillShell({
    language,
    title: current ? `${ctx.text.title} – ${escapeHtml(current.title)}` : ctx.text.title,
    style: `  <style>\n${STYLE}  </style>\n`,
    heading: ctx.text.title,
    intro: ctx.text.intro,
    switcher,
    sections: sectionsHtml(feeds, ctx),
    script: scripted ? `  <script>\n${SCRIPT}  </script>\n` : "",
  });
}
