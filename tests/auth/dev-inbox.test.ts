import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { localInboxEnabled } from "../../src/server/dev-inbox";

const local = {
  NODE_ENV: "development",
  PATRON_DEV_INBOX: "1",
  PATRON_APP_URL: "http://127.0.0.1:3100",
  DATABASE_URL: "postgres://patron:patron@127.0.0.1:5433/patron",
};

describe("local verification inbox", () => {
  it("requires explicit development opt-in and the matching loopback host", () => {
    expect(localInboxEnabled("127.0.0.1:3100", local)).toBe(true);
    expect(localInboxEnabled("localhost:3100", local)).toBe(false);
    expect(localInboxEnabled("127.0.0.1:3100", { ...local, PATRON_DEV_INBOX: "" })).toBe(false);
    expect(localInboxEnabled("127.0.0.1:3100", { ...local, NODE_ENV: "production" })).toBe(false);
    expect(localInboxEnabled("127.0.0.1:3100", { ...local, DATABASE_URL: "postgres://user@db.example.com/patron" })).toBe(false);
    expect(localInboxEnabled("example.com", { ...local, PATRON_APP_URL: "https://example.com" })).toBe(false);
  });
});
