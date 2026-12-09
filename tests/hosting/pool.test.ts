import { describe, expect, it } from "vitest";
import { poolOptions } from "../../src/db/client";

describe("database pool", () => {
  it("keeps today's settings on a laptop", () => {
    expect(poolOptions({})).toEqual({ max: 10, idle_timeout: 30 });
  });

  it("keeps fewer connections and closes idle ones sooner on Vercel", () => {
    expect(poolOptions({ VERCEL: "1" })).toEqual({ max: 5, idle_timeout: 5 });
  });
});
