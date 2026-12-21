import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { gmailConfigured, sendGmail } from "../../src/server/gmail-send";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Gmail sender", () => {
  it("requires complete configuration", () => {
    expect(gmailConfigured({ PATRON_GMAIL_FROM: "patron.yale@gmail.com" })).toBe(false);
  });
  it("refreshes authorization and sends a MIME message", async () => {
    vi.stubEnv("PATRON_GMAIL_FROM", "patron.yale@gmail.com");
    vi.stubEnv("GMAIL_CLIENT_ID", "test-client");
    vi.stubEnv("GMAIL_CLIENT_SECRET", "test-secret");
    vi.stubEnv("GMAIL_REFRESH_TOKEN", "test-refresh");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: "test-access" }))
      .mockResolvedValueOnce(Response.json({ id: "test-message" }));
    vi.stubGlobal("fetch", fetchMock);
    await sendGmail("student@yale.edu", "Your Patron sign-in link", "A verification link");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const request = fetchMock.mock.calls[1][1];
    const raw = JSON.parse(request.body).raw;
    const mime = Buffer.from(raw, "base64url").toString();
    expect(mime).toContain("From: Patron <patron.yale@gmail.com>");
    expect(mime).toContain("To: student@yale.edu");
    expect(mime).toContain(Buffer.from("A verification link").toString("base64"));
  });
});
