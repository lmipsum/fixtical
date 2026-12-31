import { appendFile } from "node:fs/promises";

export type Env = NodeJS.ProcessEnv;

/** An input of the action, as the runner passes it: trimmed, empty when not set. */
export function input(env: Env, name: string): string {
  return (env[`INPUT_${name.toUpperCase()}`] ?? "").trim();
}

export async function setOutput(env: Env, name: string, value: string): Promise<void> {
  if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

export async function addSummary(env: Env, markdown: string): Promise<void> {
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}

/** A workflow command (error, warning, notice) with its message and title encoded. */
export function command(name: string, message: string, title?: string): void {
  const encode = (s: string) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  const property = (s: string) => encode(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
  console.log(`::${name}${title ? ` title=${property(title)}` : ""}::${encode(message)}`);
}

/** Hides each value from the log. */
export function mask(...values: (string | undefined)[]): void {
  for (const v of values) if (v) console.log(`::add-mask::${v}`);
}
