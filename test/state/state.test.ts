import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { emptyState, parseState, readState, StateError } from "../../src/state/state.ts";

describe("state", () => {
  it("starts afresh without a state", () => {
    expect(parseState(null)).toEqual(emptyState());
    expect(parseState("")).toEqual(emptyState());
  });

  it("refuses a state it cannot read rather than drop the last fixtures", () => {
    expect(() => parseState("{")).toThrow(new StateError("previous state: not JSON"));
    expect(() => parseState('{"schema":2,"calendars":{}}')).toThrow(StateError);
    expect(() => parseState("null")).toThrow(StateError);
  });

  it("keeps only the readable calendars", () => {
    const state = parseState(
      '{"schema":1,"calendars":{"a":{"resolved":null,"fixtures":[],"updatedAt":null},"b":3}}',
    );
    expect(Object.keys(state.calendars)).toEqual(["a"]);
  });

  it("starts afresh without a state file", async () => {
    expect(await readState(await mkdtemp(join(tmpdir(), "fixtical-")))).toEqual(emptyState());
  });

  it("refuses a state file it cannot read", async () => {
    const dir = await mkdtemp(join(tmpdir(), "fixtical-"));
    await writeFile(join(dir, "state.json"), "{");
    await expect(readState(dir)).rejects.toThrow(StateError);
    const unreadable = await mkdtemp(join(tmpdir(), "fixtical-"));
    await mkdir(join(unreadable, "state.json"));
    await expect(readState(unreadable)).rejects.toThrow(new StateError("previous state: EISDIR"));
  });

  it("keeps the producers' annotation files", () => {
    const text = JSON.stringify({ schema: 1, calendars: {}, places: {}, notes: { a: "{}", b: 1 } });
    expect(parseState(text).notes).toEqual({ a: "{}" });
    expect(parseState(JSON.stringify({ schema: 1, calendars: {} }))).not.toHaveProperty("notes");
  });

  it("keeps when the sources were read and the digest of what was published", () => {
    const text = JSON.stringify({
      schema: 1,
      calendars: {},
      fetchedAt: "2026-11-05T06:17:00Z",
      digest: "ab",
    });
    expect(parseState(text)).toMatchObject({ fetchedAt: "2026-11-05T06:17:00Z", digest: "ab" });
    expect(parseState(JSON.stringify({ schema: 1, calendars: {}, digest: 1 }))).not.toHaveProperty("digest");
  });
});
