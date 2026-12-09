/**
 * The secret scan and the link redaction for private repos. Runs on every piece of text from a private repo before a
 * model sees it: README, commit messages, file names and file contents. The patterns follow gitleaks' public rules,
 * written here instead of adding a dependency. Values become "[secret removed]"; the name of a setting is kept so the
 * code still reads ("API_KEY=[secret removed]").
 */

export const SECRET_MARK = "[secret removed]";
export const LINK_MARK = "[link removed]";

/** Whole-match secrets: anything matching is replaced outright. Order matters (sk-ant- before sk-). */
const WHOLE: RegExp[] = [
  // PEM private key blocks, including OpenSSH and PGP ones.
  /-----BEGIN[ A-Z0-9]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END[ A-Z0-9]*PRIVATE KEY(?: BLOCK)?-----/g,
  // AWS access key ids.
  /\b(?:AKIA|ASIA|ABIA|ACCA|AGPA|AIDA|AROA|ANPA|ANVA|APKA)[A-Z0-9]{16}\b/g,
  // GitHub tokens.
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,255}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{22,255}\b/g,
  // Google API keys.
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  // Slack tokens and incoming webhooks.
  /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g,
  /https:\/\/hooks\.slack\.com\/(?:services|workflows)\/[A-Za-z0-9/_-]+/g,
  // Stripe secret and restricted keys, live and test.
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}\b/g,
  // Anthropic, then OpenAI (sk-, sk-proj-, sk-svcacct-, sk-admin-).
  /\bsk-ant-[A-Za-z0-9_-]{20,}/g,
  /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g,
  // JSON web tokens: three base64url parts, the first two starting with {" (eyJ).
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  // Twilio API keys and SendGrid keys.
  /\bSK[0-9a-fA-F]{32}\b/g,
  /\bSG\.[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{30,64}\b/g,
  // npm and PyPI tokens.
  /\bnpm_[A-Za-z0-9]{36}\b/g,
  /\bpypi-AgEIcHlwaS5vcmc[A-Za-z0-9_-]{50,}/g,
];

/** A URL with a user and password in it: the credentials go, the scheme stays. */
const URL_CREDS = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s:@/'"]+:[^\s@/'"]+@/gi;

const SECRET_NAME = String.raw`[A-Za-z0-9_.-]*(?:api[_-]?key|secret|token|passw(?:or)?d|passwd|pwd|private[_-]?key|access[_-]?key|client[_-]?secret|auth[_-]?key|credentials?)[A-Za-z0-9_.-]*`;
/** name = "value", name: 'value', "name": "value", name => `value`. */
const ASSIGN_QUOTED = new RegExp(String.raw`(\b${SECRET_NAME}["']?\s*(?::|=|=>|:=)\s*)(["'\`])([^"'\`\s]{8,})\2`, "gi");
/** Env-file style: API_KEY=value at the start of a line, unquoted. */
const ASSIGN_ENV = new RegExp(String.raw`^(\s*(?:export\s+)?[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PWD|CREDENTIALS?)[A-Z0-9_]*\s*=\s*)([^\s"'#]{8,})`, "gm");

/** A value that looks like a secret rather than a word: has a digit, mixed case, or is long. */
function looksSecret(v: string): boolean {
  if (v.includes(SECRET_MARK) || /^\$\{?[A-Za-z_]/.test(v) || /^process\.env/.test(v)) return false;
  if (/^[a-z]+(?:[-_ ][a-z]+)*$/.test(v) && v.length < 24) return false; // "required", "session-id"
  return /\d/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v)) || v.length >= 20;
}

export function redactSecrets(input: string): { text: string; count: number } {
  let count = 0;
  let text = input;
  for (const re of WHOLE) {
    text = text.replace(re, () => {
      count++;
      return SECRET_MARK;
    });
  }
  text = text.replace(URL_CREDS, (_m, scheme: string) => {
    count++;
    return `${scheme}${SECRET_MARK}@`;
  });
  text = text.replace(ASSIGN_QUOTED, (m, lead: string, q: string, v: string) => {
    if (!looksSecret(v)) return m;
    count++;
    return `${lead}${q}${SECRET_MARK}${q}`;
  });
  text = text.replace(ASSIGN_ENV, (m, lead: string, v: string) => {
    if (!looksSecret(v)) return m;
    count++;
    return `${lead}${SECRET_MARK}`;
  });
  return { text, count };
}

const URL_RE = /\b(?:https?|wss?|ftp|s3|gs|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqps?):\/\/[^\s<>"'`)\]]+/gi;
const IPV4 = /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?::\d{2,5})?\b/g;
const LOCALHOST = /\blocalhost(?::\d{2,5})?\b/gi;
/** Host-like names: two or more labels ending in a common or internal top-level name. */
const HOST = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:internal|local|lan|corp|intranet|home|com|net|org|io|ai|co|edu|gov|dev|app|cloud|tech|xyz|us|uk)(?::\d{2,5})?\b/gi;
/** Two-label names that are usually code, not hosts (`this.app`, `req.app`, `socket.io` stays a library name). */
const CODE_LIKE = /^(?:this|self|req|res|ctx|app|window|document|module|exports|process|config|options|opts|props|state|router|server|client|api|db|ui|el|obj|e|x|it)\.(?:app|dev|io|co|us|home|local|net|cloud|tech)$/i;

/** Every URL, IP address and host-like name becomes "[link removed]". */
export function redactLinks(input: string): { text: string; count: number } {
  let count = 0;
  const mark = () => {
    count++;
    return LINK_MARK;
  };
  let text = input.replace(URL_RE, mark).replace(IPV4, mark).replace(LOCALHOST, mark);
  text = text.replace(HOST, (m) => {
    if (CODE_LIKE.test(m.replace(/:\d+$/, ""))) return m;
    return mark();
  });
  return { text, count };
}
