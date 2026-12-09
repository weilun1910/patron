import { describe, expect, it, vi } from "vitest";

// Watch the comparison itself, to check that it always compares two fixed-length digests.
const compared = vi.hoisted(() => [] as Array<[number, number]>);
vi.mock("node:crypto", async (orig) => {
  const real = await orig<typeof import("node:crypto")>();
  return {
    ...real,
    timingSafeEqual: (a: NodeJS.ArrayBufferView, b: NodeJS.ArrayBufferView) => {
      compared.push([a.byteLength, b.byteLength]);
      return real.timingSafeEqual(a, b);
    },
  };
});

import {
  claimPath,
  hashOwnerKey,
  isSubjectId,
  newOwnerKey,
  ownerCheckOn,
  ownerCookieName,
  ownerKeyMatches,
  startupAccessFor,
  studentAccessFor,
  byWhoToChoose,
  isShownProfile,
} from "../../src/core/owner-keys";

describe("the switch", () => {
  it("is on only for PATRON_REQUIRE_OWNER=1", () => {
    expect(ownerCheckOn({})).toBe(false);
    expect(ownerCheckOn({ PATRON_REQUIRE_OWNER: "0" })).toBe(false);
    expect(ownerCheckOn({ PATRON_REQUIRE_OWNER: "true" })).toBe(false);
    expect(ownerCheckOn({ PATRON_REQUIRE_OWNER: "1" })).toBe(true);
  });
});

describe("keys", () => {
  it("are 32 random bytes in URL-safe base64, and never repeat", () => {
    const keys = new Set(Array.from({ length: 200 }, () => newOwnerKey()));
    expect(keys.size).toBe(200);
    for (const k of keys) expect(k).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("match only their own hash", () => {
    const key = newOwnerKey();
    const hash = hashOwnerKey(key);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(ownerKeyMatches(key, hash)).toBe(true);
    expect(ownerKeyMatches(newOwnerKey(), hash)).toBe(false);
    expect(ownerKeyMatches(key.slice(0, -1), hash)).toBe(false);
    expect(ownerKeyMatches(hash, hash)).toBe(false); // the stored hash is not itself a key
  });

  it("refuse a missing key, a missing or malformed hash, and an absurdly long key", () => {
    const key = newOwnerKey();
    expect(ownerKeyMatches(undefined, hashOwnerKey(key))).toBe(false);
    expect(ownerKeyMatches("", hashOwnerKey(key))).toBe(false);
    expect(ownerKeyMatches(key, undefined)).toBe(false);
    expect(ownerKeyMatches(key, "abc")).toBe(false);
    expect(ownerKeyMatches(key, hashOwnerKey(key).toUpperCase())).toBe(false);
    expect(ownerKeyMatches("x".repeat(5000), hashOwnerKey("x".repeat(5000)))).toBe(false);
  });

  it("are compared in constant time: always two 32-byte digests, whatever the length of the guess", () => {
    compared.length = 0;
    const hash = hashOwnerKey(newOwnerKey());
    ownerKeyMatches("a", hash);
    ownerKeyMatches(newOwnerKey(), hash);
    ownerKeyMatches("b".repeat(200), hash);
    expect(compared).toEqual([
      [32, 32],
      [32, 32],
      [32, 32],
    ]);
  });
});

describe("cookies and links", () => {
  it("name one cookie per profile or startup, and refuse anything that isn't an id", () => {
    expect(ownerCookieName("stu_abc123")).toBe("patron_owner_stu_abc123");
    expect(ownerCookieName("su_x7k2m9")).toBe("patron_owner_su_x7k2m9");
    expect(ownerCookieName("stu_brayden-sterling")).toBe("patron_owner_stu_brayden-sterling");
    for (const bad of ["", "stu_", "role_abc", "stu_a;b", "stu_a b", "../stu_a", "su_a=b"]) {
      expect(isSubjectId(bad), bad).toBe(false);
      expect(() => ownerCookieName(bad)).toThrow();
    }
  });

  it("put the key after the #, so it is never sent to the server", () => {
    expect(claimPath("stu_abc", "KEY")).toBe("/claim/stu_abc#KEY");
  });
});

describe("who may do what", () => {
  const base = { checkOn: true, exists: true, isSample: false, owns: false };

  it("with the check off, everything is editable, as before", () => {
    expect(studentAccessFor({ ...base, checkOn: false })).toBe("edit");
    expect(studentAccessFor({ ...base, checkOn: false, isSample: true })).toBe("edit");
    expect(startupAccessFor({ ...base, checkOn: false })).toBe("edit");
  });

  it("a student's own profile is theirs to edit; anyone else gets the anonymous preview", () => {
    expect(studentAccessFor({ ...base, owns: true })).toBe("edit");
    expect(studentAccessFor(base)).toBe("preview");
  });

  it("a real profile shown to everyone is read-only for everyone but its owner, and first to choose", () => {
    expect(studentAccessFor({ ...base, shown: true })).toBe("shown");
    expect(studentAccessFor({ ...base, shown: true, owns: true })).toBe("edit");
    expect(studentAccessFor({ ...base, shown: true, checkOn: false })).toBe("edit");
    expect(isShownProfile("stu_felix")).toBe(true);
    expect(isShownProfile("stu_c9l17kezew4y")).toBe(false);
    const list = [
      { id: "stu_s1", name: "Brayden", isSample: true },
      { id: "stu_mine", name: "Zed", isSample: false },
      { id: "stu_felix", name: "Felix", isSample: false },
      { id: "stu_s2", name: "Abe", isSample: true },
    ];
    expect(list.slice().sort(byWhoToChoose).map((s) => s.id)).toEqual(["stu_felix", "stu_mine", "stu_s2", "stu_s1"]);
  });

  it("sample students can be read by everyone and changed by nobody", () => {
    expect(studentAccessFor({ ...base, isSample: true })).toBe("view");
    expect(studentAccessFor({ ...base, isSample: true, owns: true })).toBe("view");
  });

  it("a startup is its owner's alone, and a sample startup opens the visitor's own copy", () => {
    expect(startupAccessFor({ ...base, owns: true })).toBe("edit");
    expect(startupAccessFor(base)).toBe("none");
    expect(startupAccessFor({ ...base, isSample: true })).toBe("copy");
    expect(startupAccessFor({ ...base, isCopy: true, owns: true })).toBe("edit");
    expect(startupAccessFor({ ...base, isCopy: true })).toBe("copy");
    expect(startupAccessFor({ ...base, checkOn: false, isSample: true })).toBe("edit");
  });

  it("nothing is open on something that doesn't exist", () => {
    expect(studentAccessFor({ ...base, exists: false, owns: true })).toBe("none");
    expect(startupAccessFor({ ...base, exists: false, isSample: true })).toBe("none");
  });
});
