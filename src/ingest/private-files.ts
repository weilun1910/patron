/**
 * Files Patron never opens or names when it reads a private repo: keys and secrets, data, notebooks, and everything
 * the public reader already skips. The reason is shown to the student when they look at the file list (in plain words).
 */

export const PRIVATE_TREE_MAX = 120;

const SECRET_FILES: RegExp[] = [
  /(^|\/)\.env(\..*)?$/i, // .env, .env.local, .env.example (often holds real values)
  /\.(pem|key|p12|pfx|jks|keystore|ppk|crt|cer|der|asc|gpg)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /(^|\/)(credentials|secrets?)([._-][^/]*)?$/i,
  /(^|\/)\.(npmrc|pypirc|netrc|git-credentials|htpasswd|dockercfg|pgpass|s3cfg)$/i,
  /(^|\/)\.docker\/config\.json$/i,
  /(^|\/)kubeconfig[^/]*$/i,
  /(^|\/)config\/(master|credentials)\.key$/i,
  /\.tfstate(\.backup)?$/i,
  /\.tfvars(\.json)?$/i,
  /(^|\/)(service[-_]?account|firebase[-_]?adminsdk)[^/]*\.json$/i,
  /(^|\/)google-services\.json$/i,
  /(^|\/)GoogleService-Info\.plist$/i,
];

const DATA_FILES: RegExp[] = [
  /\.(sqlite3?|db|db3|mdb|accdb|dump|bak)$/i,
  /\.(csv|tsv|parquet|feather|avro|orc|xlsx?|xlsm|ods|numbers|jsonl|ndjson)$/i,
  /\.(log|har|pcap)$/i,
  /(^|\/)[^/]*(dump|backup|seed|export)[^/]*\.sql$/i,
];

const NOTEBOOK = /\.ipynb$/i;
const BIG_DATA_EXT = /\.(json|sql|xml|yaml|yml)$/i;
const BIG_DATA_BYTES = 20_000;

export type PrivateSkip = "secret" | "data" | "notebook";

/** Why a file in a private repo is never opened or named, or null when it's fine. */
export function privateSkip(path: string, size?: number): PrivateSkip | null {
  if (SECRET_FILES.some((re) => re.test(path))) return "secret";
  if (NOTEBOOK.test(path)) return "notebook";
  if (DATA_FILES.some((re) => re.test(path))) return "data";
  if (BIG_DATA_EXT.test(path) && (size ?? 0) > BIG_DATA_BYTES) return "data";
  return null;
}

/** The reason, in the student's words, for the file list. */
export function privateSkipReason(skip: PrivateSkip): string {
  if (skip === "secret") return "Patron never opens files that can hold keys or passwords.";
  if (skip === "notebook") return "Patron skips notebooks, because their saved output usually holds data.";
  return "Patron skips data files.";
}
