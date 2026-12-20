import { readFileSync } from "node:fs";

/**
 * A file of the page's assets. They are read from beside the running code: the bundle copies
 * src/formats/assets/ to dist/assets/, so the same address works from the sources and the bundle.
 */
export function asset(name: string): string {
  return readFileSync(new URL(`./assets/${name}`, import.meta.url), "utf8");
}

/** An SVG asset as inline markup: its comments (the attribution) stay in the file. */
export function svgAsset(name: string): string {
  return asset(name)
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}
