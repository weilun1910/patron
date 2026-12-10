// Takes the README screenshots from the running app (npm run dev) with headless Chrome, in real time, so panels
// that only draw once they are scrolled into view get drawn. It uses its own throwaway Chrome profile.
//
//   node scripts/shots.mjs            every shot in scripts/readme-shots.json
//   node scripts/shots.mjs home ocs   only those
//
// Each shot: { name, route, height?, wait?, scrollTo?, after?, clip? }
//   scrollTo  text of a heading to bring to the top of the window (under the top bar)
//   after     milliseconds to wait after scrolling, for a panel to finish playing
//   wait      milliseconds to wait after the page loads (default 2500)
// Sample data only: never point a shot at a real student's page or at /student, which lists them.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE ?? "http://localhost:3000";
const PORT = 9334;
const only = process.argv.slice(2);
const shots = JSON.parse(readFileSync(join(root, "scripts/readme-shots.json"), "utf8")).filter((s) => only.length === 0 || only.includes(s.name));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "patron-shots-"));
const chrome = spawn(
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--hide-scrollbars", "--no-first-run", "--autoplay-policy=no-user-gesture-required", "--window-size=1440,900", "about:blank"],
  { stdio: "ignore" },
);
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try {
      target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page");
    } catch {}
  }
  if (!target) throw new Error("Chrome did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let next = 0;
  const waiting = new Map();
  const events = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      waiting.get(msg.id)(msg);
      waiting.delete(msg.id);
    } else if (msg.method && events.has(msg.method)) {
      events.get(msg.method)();
      events.delete(msg.method);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      waiting.set(id, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  const once = (method) => new Promise((r) => events.set(method, r));
  await send("Page.enable");
  await send("Runtime.enable");
  // The first-visit notice is remembered in localStorage. Mark it as seen so it never covers a shot.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem(${JSON.stringify(process.env.SEEN_KEY ?? "patron.notice.student-project")}, "1"); } catch {}` });
  mkdirSync(join(root, "docs/screenshots"), { recursive: true });
  for (const shot of shots) {
    const height = shot.height ?? 900;
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height, deviceScaleFactor: 2, mobile: false });
    const loaded = once("Page.loadEventFired");
    await send("Page.navigate", { url: BASE + shot.route });
    await loaded;
    await sleep(shot.wait ?? 2500);
    if (shot.scrollTo) {
      const found = await send("Runtime.evaluate", {
        expression: `(() => { const want = ${JSON.stringify(shot.scrollTo)}; const el = [...document.querySelectorAll("h1, h2, h3")].find((h) => h.textContent.includes(want)); if (!el) return false; const y = el.getBoundingClientRect().top + window.scrollY - ${shot.offset ?? 96}; window.scrollTo({ top: y, behavior: "instant" }); return true; })()`,
        returnByValue: true,
      });
      if (!found.result.value) throw new Error(`${shot.name}: no heading with "${shot.scrollTo}"`);
      await sleep(shot.after ?? 4000);
    }
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(root, "docs/screenshots", `${shot.name}.png`), Buffer.from(data, "base64"));
    console.log(`docs/screenshots/${shot.name}.png`);
  }
  ws.close();
} finally {
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
