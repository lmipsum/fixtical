import { describe, expect, it } from "vitest";
import { defaultFetch } from "../src/http.ts";

describe("http", () => {
  it("defaults to the runtime's fetch", async () => {
    expect(await (await defaultFetch("data:text/plain,ok", {})).text()).toBe("ok");
  });
});
