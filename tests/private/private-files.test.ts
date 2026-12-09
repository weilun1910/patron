/** Files Patron never opens or names in a private repo. */
import { describe, expect, it } from "vitest";
import { privateSkip, privateSkipReason } from "../../src/ingest/private-files";

describe("privateSkip", () => {
  const secrets = [
    ".env", ".env.local", ".env.example", "config/.env.production", "certs/server.pem", "keys/app.key", "store.p12", "release.keystore",
    "id_rsa", "home/id_ed25519.pub", "credentials.json", "config/secrets.yml", ".npmrc", ".pypirc", ".netrc", ".git-credentials",
    ".htpasswd", "kubeconfig", "config/master.key", "infra/terraform.tfstate", "infra/prod.tfvars", "firebase-adminsdk-abc.json",
  ];
  for (const p of secrets) it(`never opens ${p}`, () => expect(privateSkip(p)).toBe("secret"));

  const data = ["data/users.csv", "out.tsv", "app.sqlite", "local.db", "events.parquet", "budget.xlsx", "server.log", "trace.har", "db/prod_dump.sql", "seed.sql"];
  for (const p of data) it(`skips the data file ${p}`, () => expect(privateSkip(p)).toBe("data"));

  it("skips notebooks", () => expect(privateSkip("analysis/explore.ipynb")).toBe("notebook"));

  it("skips JSON and SQL over 20 KB and keeps small ones", () => {
    expect(privateSkip("fixtures/big.json", 50_000)).toBe("data");
    expect(privateSkip("db/schema.sql", 30_000)).toBe("data");
    expect(privateSkip("package.json", 1_200)).toBeNull();
    expect(privateSkip("db/schema.sql", 4_000)).toBeNull();
  });

  it("leaves ordinary source files alone", () => {
    for (const p of ["src/server/router.ts", "README.md", "lib/tokenizer.py", "src/auth/session.go", "Package.swift"]) expect(privateSkip(p)).toBeNull();
  });

  it("gives a plain reason for each kind", () => {
    expect(privateSkipReason("secret")).toMatch(/keys or passwords/);
    expect(privateSkipReason("data")).toMatch(/data files/);
    expect(privateSkipReason("notebook")).toMatch(/notebooks/);
  });
});
