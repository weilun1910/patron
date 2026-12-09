/** The secret scan and link redaction for private repos. Every secret here is built at runtime, never a literal. */
import { describe, expect, it } from "vitest";
import { LINK_MARK, SECRET_MARK, redactLinks, redactSecrets } from "../../src/ingest/secrets";

const r = (n: number, c = "x") => c.repeat(n);
const mixed = (n: number) => Array.from({ length: n }, (_, i) => "aB3dE5gH7k"[i % 10]).join("");

describe("redactSecrets", () => {
  const cases: Array<[string, string]> = [
    ["PEM private key", ["-----BEGIN RSA PRIVATE ", "KEY-----\n", mixed(64), "\n-----END RSA PRIVATE ", "KEY-----"].join("")],
    ["OpenSSH private key", ["-----BEGIN OPENSSH PRIVATE ", "KEY-----\n", mixed(40), "\n-----END OPENSSH PRIVATE ", "KEY-----"].join("")],
    ["AWS key id", "AKIA" + r(16, "X")],
    ["AWS session key id", "ASIA" + r(16, "Q")],
    ["GitHub classic token", "ghp_" + mixed(36)],
    ["GitHub app token", "ghs_" + mixed(36)],
    ["GitHub fine-grained token", "github_pat_" + mixed(40)],
    ["Google key", "AIza" + mixed(35)],
    ["Slack token", "xoxb-" + "1234567890-" + mixed(20)],
    ["Slack webhook", "https://hooks.slack.com/services/" + "T000/B000/" + mixed(24)],
    ["Stripe live key", "sk_" + "live_" + mixed(24)],
    ["Stripe test key", "rk_" + "test_" + mixed(24)],
    ["OpenAI key", "sk-" + "proj-" + mixed(40)],
    ["Anthropic key", "sk-" + "ant-" + "api03-" + mixed(40)],
    ["JWT", "eyJ" + mixed(20) + ".eyJ" + mixed(30) + "." + mixed(30)],
    ["Twilio key", "SK" + r(32, "a")],
    ["SendGrid key", "SG." + mixed(22) + "." + mixed(43)],
  ];
  for (const [name, secret] of cases) {
    it(`removes a ${name}`, () => {
      const out = redactSecrets(`const value = ${secret}; // used below`);
      expect(out.text).not.toContain(secret);
      expect(out.text).toContain(SECRET_MARK);
      expect(out.count).toBeGreaterThan(0);
    });
  }

  it("keeps the scheme and host of a URL with a password, and drops the password", () => {
    const pw = "pw" + mixed(10);
    const out = redactSecrets(`postgres://admin:${pw}@db.example.test:5432/app`);
    expect(out.text).not.toContain(pw);
    expect(out.text).toContain(`postgres://${SECRET_MARK}@`);
  });

  it("removes quoted and env-style assignments to secret-looking names", () => {
    const v1 = "Hx" + mixed(14);
    const v2 = "9" + mixed(20);
    const out = redactSecrets(`const apiKey = "${v1}";\nAPI_TOKEN=${v2}\n"client_secret": '${v1}'`);
    expect(out.text).not.toContain(v1);
    expect(out.text).not.toContain(v2);
    expect(out.text).toContain(`apiKey = "${SECRET_MARK}"`);
    expect(out.text).toContain(`API_TOKEN=${SECRET_MARK}`);
  });

  it("leaves ordinary code that mentions tokens, keys and passwords alone", () => {
    const code = [
      "const token = await getToken(user);",
      "function hashPassword(password: string) { return bcrypt.hash(password, 10); }",
      'const sessionKey = "session";',
      'const auth = { mode: "required" };',
      "const apiKey = process.env.API_KEY;",
      'export const SECRET_LABEL = "Show the secret";',
      "API_KEY=${API_KEY}",
      "if (key in cache) return cache[key];",
    ].join("\n");
    const out = redactSecrets(code);
    expect(out.text).toBe(code);
    expect(out.count).toBe(0);
  });
});

describe("redactLinks", () => {
  it("removes URLs, IP addresses, localhost and host-like names", () => {
    const text = "Deploys to https://api.example.com/v1 and wss://feed.example.org.\nCalls 10.0.12.7:8080 and localhost:5432.\nThe queue is jobs.acme.internal, docs at acme.io.";
    const out = redactLinks(text);
    for (const s of ["https://", "api.example.com", "10.0.12.7", "localhost", "jobs.acme.internal", "acme.io", "feed.example.org"]) expect(out.text).not.toContain(s);
    expect(out.text).toContain(LINK_MARK);
  });

  it("leaves member access and file names alone", () => {
    const code = "this.app.use(router);\nreq.app.locals = {};\nimport x from './utils.ts';\nconsole.log(user.name);\nsee README.md and package.json";
    expect(redactLinks(code).text).toBe(code);
  });
});
