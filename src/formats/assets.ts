import { readFileSync } from "node:fs";

/**
 * A file of the page's assets. They are read from beside the running code: the bundle copies
 * src/formats/assets/ to dist/assets/, so the same address works from the sources and the bundle.
 */
export function asset(name: string): string {
  return readFileSync(new URL(`./assets/${name}`, import.meta.url), "utf8");
}
