import { describe, expect, it } from "vitest";
import { SOURCES, sourceKeys } from "../../src/sources/index.ts";

describe("sources", () => {
  it("reads the API key of each source that needs one from its environment variable", () => {
    expect(sourceKeys({ FIXTICAL_MVLSZ_KEY: " key \n", OTHER: "x" })).toEqual({ mvlsz: "key" });
    expect(sourceKeys({})).toEqual({ mvlsz: undefined });
    expect(SOURCES.get("mvlsz")?.keyEnv).toBe("FIXTICAL_MVLSZ_KEY");
  });
});
