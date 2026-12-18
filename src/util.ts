/** Text in lowercase without accents, for comparing names. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Waits `ms` milliseconds: the default of every injectable sleep. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A slug: a file or page name, or a producer of annotations; lowercase letters, digits and dashes. */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A colour setting: #rrggbb. */
export const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
