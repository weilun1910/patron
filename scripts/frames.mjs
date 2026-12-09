#!/usr/bin/env node
// Captures an animation as a strip of frames, so a transition can be looked at one frame at a time.
// It opens a page in headless Chrome (its own throwaway profile), optionally clicks or hovers something,
// then takes a picture every few milliseconds.
//
//   node scripts/frames.mjs --url "/dev?play=three" --frames 12 --every 80
//   node scripts/frames.mjs --url /student/stu_x --click "See the 8 quotes" --frames 10
//   node scripts/frames.mjs --url /student/stu_x --hover "syllabot" --frames 8
//
// --click and --hover take the visible text of a button, link or heading (the first match wins).
// --before N waits N ms after the page loads (default 2500). --width and --height set the window.
// Frames land in tmp/frames/<name>/NN.png (tmp is ignored by git). --name defaults to "shot".
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1] ?? ""]] : acc), []),
);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.env.BASE ?? "http://localhost:3000";
const url = base + (args.url ?? "/");
const frames = Number(args.frames ?? 10);
const every = Number(args.every ?? 80);
const before = Number(args.before ?? 2500);
const width = Number(args.width ?? 1280);
const height = Number(args.height ?? 800);
const out = join(root, "tmp", "frames", args.name ?? "shot");
const port = 9300 + Math.floor(Math.random() * 500);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "patron-frames-"));
const chrome = spawn(
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, `--window-size=${width},${height}`, "about:blank"],
  { stdio: "ignore" },
);

let ws;
let id = 0;
const waiting = new Map();
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const n = ++id;
    waiting.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;

// The first button, link, heading or card whose text contains the words. Returns its centre, or null.
const find = (text) => `(() => {
  const want = ${JSON.stringify(text)}.toLowerCase();
  const all = [...document.querySelectorAll('button, a, [role="button"], [role="switch"], h1, h2, h3, p, span')];
  const el = all.find((e) => e.textContent.trim().toLowerCase().includes(want) && e.getClientRects().length);
  if (!el) return null;
  el.scrollIntoView({ block: "center" });
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`;

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = list.find((t) => t.type === "page");
    } catch {}
  }
  if (!target) throw new Error("Chrome did not start");
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    const w = waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    if (msg.error) w.reject(new Error(msg.error.message));
    else w.resolve(msg.result);
  };

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url });
  await sleep(before);

  const act = args.click ?? args.hover;
  if (act) {
    const at = await evaluate(find(act));
    if (!at) throw new Error(`Nothing on the page says "${act}"`);
    await sleep(350); // let the scroll settle
    const now = await evaluate(find(act));
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: now.x, y: now.y });
    if (args.click) {
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: now.x, y: now.y, button: "left", clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: now.x, y: now.y, button: "left", clickCount: 1 });
    }
  }

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const start = Date.now();
  for (let i = 0; i < frames; i++) {
    const due = start + i * every;
    if (Date.now() < due) await sleep(due - Date.now());
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(out, `${String(i).padStart(2, "0")}-${Date.now() - start}ms.png`), Buffer.from(data, "base64"));
  }
  console.log(out);
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
