/** The top bar's tone: night on every inner page, paper only on the home page, which tones the bar itself. */
import { describe, expect, it } from "vitest";
import { barTone } from "../../src/components/kit/bar-tone";

describe("barTone", () => {
  it("is night on every inner page", () => {
    for (const path of ["/startup", "/startup/su_1", "/startup/su_1/roles/role_1", "/startup/new", "/student", "/student/stu_1/preview", "/ocs", "/admin", "/admin/live", "/privacy", "/enter", "/claim/x", "/dev", "/no-such-page"]) {
      expect(barTone(path), path).toBe("night");
    }
  });
  it("keeps the paper bar on the home page", () => {
    expect(barTone("/")).toBe("page");
    expect(barTone("")).toBe("page");
  });
  it("reads the path only, whatever follows it", () => {
    expect(barTone("/startup/")).toBe("night");
    expect(barTone("/?from=mail")).toBe("page");
    expect(barTone("/#how")).toBe("page");
    expect(barTone("/startup?x=/")).toBe("night");
  });
  it("gives no other route the paper bar", () => {
    expect(barTone("/home-film")).toBe("night");
    expect(barTone("/home")).toBe("night");
  });
});
