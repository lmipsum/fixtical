import type { Language } from "../texts.ts";
import { competitionsOf, type FeedLink, indexHtml } from "./html.ts";

/** A calendar as the pages list it: published ones only. */
export interface PageFeed extends FeedLink {
  /** The page listing it; null without pages. */
  page: string | null;
  fixtures: readonly { competition: string }[];
  ics: string | null;
}

/** A page of the site, as configured. */
export interface SitePage {
  slug: string;
  title: string;
  isDefault: boolean;
  language: Language;
}

export interface SiteOptions {
  /** Address the site is published at; without it the pages link the files only. */
  siteUrl?: string;
  pages?: readonly SitePage[];
}

/**
 * The site's index pages by path. With pages each gets `<page>/index.html` and the main
 * page shows the default one; without pages the main page lists every calendar.
 */
export function sitePages(
  calendars: readonly PageFeed[],
  options: SiteOptions = {},
): { path: string; html: string }[] {
  const feeds = calendars
    .filter((c) => c.ics)
    .map((c) => ({ ...c, competitions: competitionsOf(c.fixtures) }));
  const pages = options.pages ?? [];
  const site = { siteUrl: options.siteUrl };
  const pageHtml = (page: SitePage, root: string) =>
    indexHtml(
      feeds.filter((f) => f.page === page.slug),
      { ...site, pages, current: page.slug, root, language: page.language },
    );
  const main = pages.find((p) => p.isDefault);
  return [
    { path: "index.html", html: main ? pageHtml(main, "") : indexHtml(feeds, site) },
    ...pages.map((p) => ({ path: `${p.slug}/index.html`, html: pageHtml(p, "../") })),
  ];
}
